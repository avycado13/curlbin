import request from 'supertest';
import fs from 'fs';
import path from 'path';
import app from '../src/server.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const METADATA_FILE = path.join(DATA_DIR, 'index.json');

beforeAll(() => {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
});

afterAll(() => {
    // clean data directory
    if (fs.existsSync(DATA_DIR)) {
        const files = fs.readdirSync(DATA_DIR);
        for (const f of files) fs.unlinkSync(path.join(DATA_DIR, f));
    }
});

test('create and fetch paste', async () => {
    const text = 'hello from test';
    const createRes = await request(app)
        .post('/pastes')
        .set('Content-Type', 'text/plain')
        .send(text)
        .expect(201);

    expect(createRes.body).toHaveProperty('id');
    const id = createRes.body.id;

    const fetchRes = await request(app).get(`/pastes/${id}`).expect(200);
    expect(fetchRes.text).toBe(text);
    expect(fetchRes.headers['content-type']).toBe('text/plain; charset=utf-8');
});

test('404 for missing paste', async () => {
    await request(app).get('/pastes/nope123').expect(404);
});

test('stores and retrieves metadata correctly', async () => {
    const text = 'test metadata';
    const createRes = await request(app)
        .post('/pastes')
        .set('Content-Type', 'text/html')
        .send(text)
        .expect(201);

    const id = createRes.body.id;
    const metadata = JSON.parse(fs.readFileSync(METADATA_FILE, 'utf8'));

    expect(metadata).toHaveProperty(id);
    expect(metadata[id]).toHaveProperty('created');
    expect(metadata[id]).toHaveProperty('size');
    expect(metadata[id]).toHaveProperty('type');
    expect(metadata[id].size).toBe(text.length);
    expect(metadata[id].type).toBe('text/html');
});

test('TTL functionality - create paste with expiry', async () => {
    const text = 'this will expire';
    const createRes = await request(app)
        .post('/pastes')
        .set('Content-Type', 'text/plain')
        .set('X-Expire-After', '1') // 1 second TTL
        .send(text)
        .expect(201);

    const id = createRes.body.id;
    const metadataBefore = JSON.parse(fs.readFileSync(METADATA_FILE, 'utf8'));
    expect(metadataBefore[id]).toHaveProperty('expires');

    // Immediately fetch - should work
    const fetchRes = await request(app).get(`/pastes/${id}`).expect(200);
    expect(fetchRes.text).toBe(text);

    // Wait for expiry
    await new Promise(resolve => setTimeout(resolve, 1100));

    // Now it should 404
    await request(app).get(`/pastes/${id}`).expect(404);
});

test('content type handling - JSON', async () => {
    const jsonData = '{"key": "value"}';
    const createRes = await request(app)
        .post('/pastes')
        .set('Content-Type', 'application/json')
        .send(jsonData)
        .expect(201);

    const id = createRes.body.id;

    const fetchRes = await request(app).get(`/pastes/${id}`).expect(200);
    expect(fetchRes.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(fetchRes.text).toBe(jsonData);
});

test('content type handling - binary data', async () => {
    const binaryData = Buffer.from([1, 2, 3, 4, 5]);
    const createRes = await request(app)
        .post('/pastes')
        .set('Content-Type', 'application/octet-stream')
        .send(binaryData)
        .expect(201);

    const id = createRes.body.id;

    const fetchRes = await request(app).get(`/pastes/${id}`).expect(200);
    expect(fetchRes.headers['content-type']).toBe('application/octet-stream');
    expect(fetchRes.body).toEqual(binaryData);
});

test('default content type when not specified', async () => {
    const text = 'no content type specified';
    const createRes = await request(app)
        .post('/pastes')
        .set('Content-Type', 'text/plain')
        .send(text)
        .expect(201);

    const id = createRes.body.id;

    const fetchRes = await request(app).get(`/pastes/${id}`).expect(200);
    expect(fetchRes.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(fetchRes.text).toBe(text);
});
