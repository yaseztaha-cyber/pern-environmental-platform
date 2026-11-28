# PERN Edge Computing Agent

Lightweight Node.js agent that bridges local MQTT sensors to the PERN backend with offline buffering.

## Features

- Subscribes to `sensor/#` on a local MQTT broker
- Buffers readings in SQLite (survives network outages)
- Flushes buffered data to the backend via `POST /api/v3/ingest`
- Health check endpoint on port 9090
- Graceful shutdown with final flush

## Quick Start

```bash
npm install
npm start
```

## Configuration (env vars)

| Variable | Default | Description |
|---|---|---|
| `MQTT_BROKER` | `mqtt://localhost:1883` | MQTT broker URL |
| `BACKEND_URL` | `http://localhost:3000` | PERN backend URL |
| `FLUSH_INTERVAL_MS` | `30000` | How often to flush buffered data |
| `DEVICE_ID` | `edge-agent-01` | Unique agent identifier |
| `HEALTH_PORT` | `9090` | Health check port |
| `DB_PATH` | `./edge-buffer.db` | SQLite database path |

## Docker

```bash
docker build -t pern-edge .
docker run -e MQTT_BROKER=mqtt://broker:1883 -e BACKEND_URL=http://backend:3000 pern-edge
```

## Health Check

```bash
curl http://localhost:9090/health
```

Returns JSON with connection status, buffered message count, and uptime.
