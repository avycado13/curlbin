import express from 'express';
import fs from 'fs';
import path from 'path';
import { nanoid } from 'nanoid';
import morgan from 'morgan';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const METADATA_FILE = path.join(DATA_DIR, 'index.json');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// Utility functions for metadata management
function readMetadata() {
    try {
        if (!fs.existsSync(METADATA_FILE)) return {};
        return JSON.parse(fs.readFileSync(METADATA_FILE, 'utf8'));
    } catch (err) {
        console.error('Error reading metadata:', err);
        return {};
    }
}

function writeMetadata(metadata) {
    const tempFile = `${METADATA_FILE}.tmp`;
    try {
        fs.writeFileSync(tempFile, JSON.stringify(metadata, null, 2));
        fs.renameSync(tempFile, METADATA_FILE);
    } catch (err) {
        console.error('Error writing metadata:', err);
        throw err;
    }
}

function addPasteMetadata(id, creationTimestamp, expiryTimestamp, contentSize, contentType) {
    const metadata = readMetadata();
    metadata[id] = {
        id,
        created: creationTimestamp,
        expires: expiryTimestamp,
        size: contentSize,
        type: contentType
    };
    writeMetadata(metadata);
}

function getPasteMetadata(id) {
    const metadata = readMetadata();
    return metadata[id];
}

function isPasteExpired(metadata) {
    return metadata.expires && metadata.expires < Date.now();
}

function removeExpiredPastes() {
    const metadata = readMetadata();
    const expiredIds = [];

    for (const [id, pasteMd] of Object.entries(metadata)) {
        if (isPasteExpired(pasteMd)) {
            expiredIds.push(id);
            const filePath = path.join(DATA_DIR, id);
            try {
                if (fs.existsSync(filePath)) {
                    fs.unlinkSync(filePath);
                }
            } catch (err) {
                console.error(`Error removing expired paste ${id}:`, err);
            }
        }
    }

    if (expiredIds.length > 0) {
        expiredIds.forEach(id => delete metadata[id]);
        writeMetadata(metadata);
        console.log(`Cleaned up ${expiredIds.length} expired pastes`);
    }
}

// Setup background cleanup (disabled during tests)
const CLEANUP_INTERVAL = process.env.CLEANUP_INTERVAL || 300000; // 5 minutes default
if (process.env.NODE_ENV !== 'test') {
    setInterval(removeExpiredPastes, CLEANUP_INTERVAL);
}

const app = express();
app.use(morgan('tiny'));

// We want to accept raw bodies for curl usage. Use express.raw for all content types.
app.use('/pastes', express.raw({ type: '*/*', limit: '5mb' }));

app.post('/pastes', (req, res) => {
    const id = nanoid(8);
    const filePath = path.join(DATA_DIR, id);
    const content = req.body || Buffer.from('');
    const contentSize = content.length;
    const contentType = req.get('Content-Type') || 'text/plain; charset=utf-8';

    // Check X-Expire-After header for TTL
    const expireAfter = req.get('X-Expire-After');
    let expiryTimestamp = null;
    if (expireAfter && !isNaN(parseInt(expireAfter))) {
        const ttlSeconds = parseInt(expireAfter);
        expiryTimestamp = Date.now() + (ttlSeconds * 1000);
    }

    fs.writeFile(filePath, content, (err) => {
        if (err) return res.status(500).json({ error: 'failed to store paste' });

        try {
            addPasteMetadata(id, Date.now(), expiryTimestamp, contentSize, contentType);
        } catch (metadataErr) {
            console.error('Failed to store metadata:', metadataErr);
            // Continue anyway - paste is stored, just metadata failed
        }

        const host = req.get('host') || 'localhost:3000';
        res.status(201).json({ id, url: `http://${host}/pastes/${id}` });
    });
});

app.get('/pastes/:id', (req, res) => {
    const id = req.params.id;
    const pasteMetadata = getPasteMetadata(id);

    // First check if paste metadata exists
    if (!pasteMetadata) {
        return res.status(404).send('Not found');
    }

    // Check if paste has expired
    if (isPasteExpired(pasteMetadata)) {
        // Clean up expired paste
        const filePath = path.join(DATA_DIR, id);
        try {
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
            // Remove from metadata
            const metadata = readMetadata();
            delete metadata[id];
            writeMetadata(metadata);
        } catch (err) {
            console.error(`Error cleaning up expired paste ${id}:`, err);
        }
        return res.status(404).send('Not found');
    }

    const filePath = path.join(DATA_DIR, id);
    if (!fs.existsSync(filePath)) return res.status(404).send('Not found');

    // Set Content-Type from metadata
    res.set('Content-Type', pasteMetadata.type || 'text/plain; charset=utf-8');
    fs.createReadStream(filePath).pipe(res);
});

if (process.env.NODE_ENV !== 'test') {
    const port = process.env.PORT || 3000;
    app.listen(port, () => console.log(`curlbin listening on ${port}`));
}

export default app;
