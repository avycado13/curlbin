# curlbin

A minimal curl-friendly pastebin.

Usage

Start the server:

```bash
pnpm install
pnpm start
```

Create a paste (raw body):

```bash
curl -X POST --data-binary @- http://localhost:3000/pastes <<'EOF'
Hello world
EOF
```

Response (JSON):

{
  "id": "abc123",
  "url": "<http://localhost:3000/pastes/abc123>"
}

Fetch a paste (raw):

```bash
curl http://localhost:3000/pastes/abc123
```

Notes

- Pastes are stored on disk in the `data/` directory.
- Intended for local use or behind a reverse proxy. No authentication.
