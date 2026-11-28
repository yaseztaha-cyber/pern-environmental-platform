# Phase 2.2 Architecture Map

Ingestion: HTTP POST /api/sensors -> server.js ingestReading -> sanitizeSensors -> resolveIngestProvenance -> sanitizeTimestamp -> sciVal.validateObservation (Python /v1/validate) -> db.saveSensorReading (quality_status, quality_flags, validation_version). MQTT/WS also call ingestReading. Python service on port 8000.
