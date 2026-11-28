# PERN — Technology Stack

## Overview

PERN uses a carefully chosen technology stack that balances modern development practices with proven reliability. This document explains each technology, its role, and its engineering rationale.

---

## 1. Frontend Stack

### React 19.2.7
- **Where**: `pern-frontend/src/` — all UI components and pages
- **Responsibility**: Component-based UI, state management, routing
- **Why**: Mature ecosystem, large community, excellent TypeScript support, concurrent features for performance
- **Verified**: tsc 0 errors, 166 tests passing, vite build success

### TypeScript 6.0.2
- **Where**: All frontend source files (`.ts`, `.tsx`)
- **Responsibility**: Static type checking, IDE support, refactoring safety
- **Why**: Catches errors at compile time, improves maintainability, enables confident refactoring
- **Verified**: `tsc --noEmit` passes with 0 errors

### Vite 8.1.1
- **Where**: Build tool and dev server
- **Responsibility**: Fast HMR, optimized production builds, ES module support
- **Why**: Significantly faster than Webpack for development; native ESM support
- **Configuration**: `vite.config.ts` with proxy to `/api`, path aliases

### Tailwind CSS 3.4.17
- **Where**: All styling via utility classes
- **Responsibility**: Rapid UI development, consistent design system, responsive layouts
- **Why**: Utility-first approach reduces CSS bundle size, enables rapid prototyping
- **Configuration**: `tailwind.config.js` with custom theme

### Recharts 3.9.2
- **Where**: Data visualization (charts, graphs)
- **Responsibility**: Time-series charts, bar charts, pie charts, area charts
- **Why**: React-native, declarative API, good performance for real-time data
- **Usage**: Dashboard, Analytics, History, Reports pages

### Leaflet 1.9.4 + react-leaflet 5.0.0
- **Where**: Interactive maps
- **Responsibility**: Sensor location maps, plume visualization, global sensor map
- **Why**: Open-source, lightweight, excellent plugin ecosystem (marker clusters)
- **Usage**: RealSensorMap, GlobalSensorsV3, MapsWeatherHub, PlumeMap

### Framer Motion 12.42.2
- **Where**: Animations and transitions
- **Responsibility**: Page transitions, component animations, gesture handling
- **Why**: Declarative animation API, good performance, spring physics
- **Usage**: Throughout the UI for smooth transitions

### React Router 7.18.1
- **Where**: Client-side routing
- **Responsibility**: Lazy-loaded pages, route guards, navigation
- **Why**: Standard routing solution for React, supports code splitting
- **Configuration**: `App.tsx` with lazy imports and RequireAuth guard

### Additional Frontend Libraries
- **clsx 2.1.1**: Conditional class names
- **tailwind-merge 3.6.0**: Tailwind class merging
- **file-saver 2.0.5**: Client-side file downloads
- **jspdf 4.2.1**: PDF generation
- **xlsx 0.18.5**: Excel spreadsheet export
- **mqtt 5.15.2**: MQTT WebSocket client
- **react-markdown 10.1.0**: Markdown rendering
- **remark-gfm 4.0.1**: GitHub-flavored markdown
- **mermaid 11.16.0**: Diagram rendering
- **lucide-react 1.25.0**: Icon library
- **@tanstack/react-query 5.56.0**: Data fetching (mobile only)

---

## 2. Backend Stack

### Node.js 26
- **Where**: Runtime for all backend code
- **Responsibility**: JavaScript execution, async I/O, event loop
- **Why**: Non-blocking I/O ideal for real-time data processing; large ecosystem
- **Compatibility**: Express 5 requires Node 18+; all dependencies compatible

### Express 5.2.1
- **Where**: HTTP server and routing
- **Responsibility**: REST API, middleware pipeline, request handling
- **Why**: Mature, flexible, extensive middleware ecosystem
- **Configuration**: `server.js` with helmet, cors, compression, pino-http

### PostgreSQL 15
- **Where**: Primary data store
- **Responsibility**: All persistent data (readings, devices, users, orgs, etc.)
- **Why**: ACID compliance, JSONB support, robust querying, proven reliability
- **Features used**: JSONB (sensor readings), parameterized queries, indexes, ALTER (migrations)

### Mosquitto 2 (MQTT Broker)
- **Where**: Message broker for IoT devices
- **Responsibility**: Device-to-backend communication, real-time data streaming
- **Why**: Lightweight, standard IoT protocol, WebSocket support for browsers
- **Configuration**: `mosquitto.conf` — anonymous access, persistence, ports 1883/9001

### ws 8.18.3
- **Where**: WebSocket server (port 8081)
- **Responsibility**: Real-time actuator updates, sensor broadcasting
- **Why**: Lightweight, performant, standard WebSocket implementation
- **Features**: JWT auth on upgrade, broadcast functions

### Zod 4.4.3
- **Where**: Schema validation across routes
- **Responsibility**: Request body validation, type coercion
- **Why**: TypeScript-first, excellent error messages, runtime validation
- **Usage**: ~24/184 routes (sensors, readings, devices, etc.)

### Helmet 8.3.0
- **Where**: Security headers
- **Responsibility**: CSP, HSTS, X-Frame-Options, and other security headers
- **Why**: Battle-tested security middleware, easy configuration
- **Configuration**: Restrictive CSP, 2-year HSTS, preload

### Pino 10.3.1 + pino-http 11.0.0
- **Where**: Structured logging
- **Responsibility**: Request/response logging, error logging, audit trails
- **Why**: High-performance JSON logging, low overhead
- **Features**: Redaction of auth headers, custom log levels, request IDs

### bcrypt 6.0.0
- **Where**: Password hashing
- **Responsibility**: Secure password storage (cost factor 12)
- **Why**: Industry standard, adaptive cost factor
- **Usage**: User registration, login, password reset

### jsonwebtoken 9.0.3
- **Where**: JWT token issuance and verification
- **Responsibility**: Access tokens (15min) + refresh tokens (30 days)
- **Why**: Standard JWT implementation, wide ecosystem support
- **Features**: Token rotation, expiry, payload (sub, role, org_id)

### jose 6.2.3
- **Where**: Logto OIDC verification
- **Responsibility**: JWKS-based JWT verification for Logto tokens
- **Why**: Modern, standards-compliant, supports remote JWKS
- **Usage**: Legacy fallback when Logto is configured

### speakeasy 2.0.0
- **Where**: TOTP 2FA
- **Responsibility**: Time-based one-time password generation and verification
- **Why**: Standard TOTP (RFC 6238) implementation
- **Usage**: 2FA setup, verification, disable (requires TOTP)

### mqtt 5.15.2
- **Where**: MQTT client (backend + edge + frontend)
- **Responsibility**: Broker connection, publish/subscribe, QoS
- **Why**: Standard MQTT client, supports WebSocket transport
- **Features**: Jittered reconnect, auto-reconnect, topic subscription

### node-cron 3.0.3
- **Where**: Scheduled jobs
- **Responsibility**: Ingestion scheduling, retention cleanup, escalation checks
- **Why**: Simple cron expression support, reliable scheduling
- **Usage**: Global ingestion (per-source frequency), data retention (hourly), alert escalation (60s)

### ioredis 6.0.0
- **Where**: Redis client
- **Responsibility**: API caching, rate limiting, session storage
- **Why**: Robust Redis client with cluster support, auto-reconnect
- **Usage**: API cache (Redis + in-memory), rate limiter buckets

### pdfkit 0.19.1
- **Where**: PDF report generation
- **Responsibility**: Server-side PDF creation
- **Why**: Pure Node.js, no native dependencies, flexible layout
- **Usage**: Compliance reports, daily summaries, risk assessments

### nodemailer 9.0.3
- **Where**: Email delivery
- **Responsibility**: SMTP email (verification, password reset, notifications)
- **Why**: Standard email library, supports multiple transports
- **Usage**: Email verification, password reset, notification dispatch

### swagger-jsdoc 6.3.0 + swagger-ui-express 5.0.1
- **Where**: API documentation
- **Responsibility**: OpenAPI spec generation and Swagger UI
- **Why**: Auto-generated docs from JSDoc comments
- **Usage**: `/api-docs` endpoint

---

## 3. AI Stack

### FastAPI 0.115+
- **Where**: `pern-ai/app/main.py` — REST API for ML services
- **Responsibility**: HTTP endpoints for confidence, forecast, benchmark
- **Why**: Modern Python web framework, auto-generated OpenAPI docs, async support
- **Features**: Pydantic validation, dependency injection, CORS

### LightGBM 4.5+
- **Where**: `pern-ai/app/ml/` — quantile regression models
- **Responsibility**: Gradient boosting for confidence scoring and forecasting
- **Why**: Fast training, good performance on tabular data, quantile regression support
- **Features**: 0.05/0.5/0.95 quantiles, feature importance, early stopping

### scikit-learn 1.5+
- **Where**: `pern-ai/app/ml/` — ML utilities
- **Responsibility**: Data splitting, metrics, preprocessing
- **Why**: Standard ML toolkit, well-documented, stable
- **Features**: Temporal-block CV, leave-locations-out, metrics computation

### NumPy 2.1+ + pandas 2.2+
- **Where**: Data manipulation and numerical computing
- **Responsibility**: Array operations, DataFrame handling, feature engineering
- **Why**: Foundation of Python data science ecosystem
- **Features**: Efficient array operations, time-series handling

### uvicorn 0.32+
- **Where**: ASGI server for FastAPI
- **Responsibility**: HTTP server, async request handling
- **Why**: High-performance ASGI server, production-ready
- **Configuration**: `uvicorn[standard]` for WebSocket support

### joblib
- **Where**: Model serialization
- **Responsibility**: Save/load trained models
- **Why**: Efficient serialization of scikit-learn/LightGBM models
- **Artifacts**: artifact.joblib, forecast_artifact.joblib, air_artifact.joblib

### pydantic 2.9+
- **Where**: Data validation in FastAPI
- **Responsibility**: Request/response schema validation
- **Why**: Runtime validation, auto-generated OpenAPI schemas
- **Features**: Type hints, validators, serialization

---

## 4. IoT & Edge Stack

### Arduino C++ (ESP32, Arduino Uno)
- **Where**: `arduino/` — 5 firmware sketches
- **Responsibility**: Sensor reading, MQTT publishing, heartbeat
- **Why**: Direct hardware access, low power, real-time
- **Features**: NTP timestamps, meta.units, calibrated:false flag, honest comments

### better-sqlite3 11.7.0
- **Where**: `pern-edge/agent.js` — edge buffer
- **Responsibility**: Local SQLite storage for offline buffering
- **Why**: Synchronous API, WAL mode, fast, no native compilation issues
- **Features**: 500-row batches, graceful shutdown with final flush

### serialport (Node.js)
- **Where**: `arduino/bridge.js` — serial-to-MQTT bridge
- **Responsibility**: USB serial communication with Arduino
- **Why**: Cross-platform serial port access
- **Features**: Auto-detect Arduino ports, bidirectional bridge

---

## 5. Infrastructure Stack

### Docker Compose
- **Where**: `docker-compose.yml` — 8 services
- **Responsibility**: Multi-container orchestration
- **Why**: Single-command deployment, reproducible environments
- **Services**: frontend, backend, pern-edge, pern-ai, postgres, mqtt-broker, logto, redis

### Docker (Multi-stage builds)
- **Where**: `Dockerfile.backend`, `Dockerfile.frontend`
- **Responsibility**: Optimized production images
- **Why**: Small images, security (non-root), reproducible builds
- **Features**: Multi-stage (deps + production), healthchecks, resource limits

### Kubernetes
- **Where**: `k8s/` — 9 manifests
- **Responsibility**: Production deployment, scaling, networking
- **Why**: Enterprise-grade orchestration, auto-scaling, self-healing
- **Features**: HPA, PDB, NetworkPolicy, Ingress, ConfigMap, Secret

### Nginx
- **Where**: Frontend container, Ingress controller
- **Responsibility**: Reverse proxy, static file serving, SSL termination
- **Why**: High-performance, battle-tested, standard
- **Configuration**: `pern-frontend/nginx.conf`

### Prometheus
- **Where**: `monitoring/prometheus.yml`
- **Responsibility**: Metrics scraping and monitoring
- **Why**: Standard monitoring solution, pull-based
- **Limitations**: Frontend target has no /metrics; exporter jobs removed

### Mosquitto
- **Where**: MQTT broker
- **Responsibility**: Device message routing, WebSocket support
- **Why**: Lightweight, standard, supports WebSocket for browsers
- **Configuration**: Anonymous access (dev), persistence enabled

---

## 6. Testing Stack

### Vitest 4.1.10 (backend) / 2.1.8 (frontend)
- **Where**: `vitest.config.cjs` (backend), `vitest.config.ts` (frontend)
- **Responsibility**: Unit and integration testing
- **Why**: Fast, Vite-native, good TypeScript support
- **Features**: CJS/ESM support, jsdom environment, coverage

### Playwright 1.62.1
- **Where**: `pern-frontend/e2e/`
- **Responsibility**: End-to-end browser testing
- **Why**: Cross-browser, reliable, auto-wait
- **Features**: Headless Chrome, offline/gated tests

### pytest 8.3+
- **Where**: `pern-ai/tests/`
- **Responsibility**: Python test suite
- **Why**: Standard Python testing, fixtures, parametrize
- **Features**: 70 tests, offline-safe (synthetic frames, mocked urlopen)

### Supertest 7.2.2
- **Where**: Backend HTTP API tests
- **Responsibility**: HTTP endpoint testing
- **Why**: Express integration testing, no server needed
- **Features**: Request/response assertions, auth testing

### @testing-library/react 16.3.2
- **Where**: Frontend component tests
- **Responsibility**: Component rendering and interaction testing
- **Why**: User-centric testing, encourages accessible components
- **Features**: Render, fireEvent, waitFor, userEvent

### jsdom 30.0.1
- **Where**: Frontend test environment
- **Responsibility**: DOM simulation in Node.js
- **Why**: Fast, no browser needed
- **Features**: Full DOM API, CSS parsing

---

## 7. Technology Choices & Rationale

### Why Node.js + Express for Backend?
- Non-blocking I/O ideal for real-time sensor data processing
- Single language (JavaScript/TypeScript) across frontend and backend
- Large ecosystem for IoT (MQTT, WebSocket, serial port)
- Mature, well-documented, extensive middleware

### Why React + Vite for Frontend?
- Component-based architecture for complex dashboards
- Vite provides instant HMR for rapid development
- TypeScript for type safety across the stack
- Large ecosystem for data visualization (Recharts, Leaflet)

### Why PostgreSQL?
- ACID compliance for critical environmental data
- JSONB for flexible sensor readings storage
- Robust querying for time-series data
- Proven reliability for production systems

### Why MQTT for IoT?
- Lightweight protocol designed for constrained devices
- Publish/subscribe model ideal for sensor data
- WebSocket support for browser clients
- QoS levels for reliable delivery

### Why Python/FastAPI for AI?
- Rich ML ecosystem (scikit-learn, LightGBM, NumPy, pandas)
- FastAPI provides modern async API with auto-docs
- Easy integration with Node.js backend via HTTP
- Separate service allows independent scaling

### Why Docker Compose + Kubernetes?
- Compose for development and small deployments
- Kubernetes for production scaling and reliability
- Multi-stage builds for optimized images
- Health checks and resource limits for stability

---

## 8. Configuration & Compatibility

### Node.js Version
- Backend requires Node 18+ (Express 5)
- Current: Node 26 (development environment)
- Docker: node:20-alpine (production)

### Python Version
- pern-ai requires Python 3.12+
- Current: Python 3.14 (development environment)
- Docker: python:3.12-slim (production)

### Browser Compatibility
- Modern browsers (Chrome, Firefox, Safari, Edge)
- ES2020+ features required
- WebSocket support required
- No IE11 support

### Database Compatibility
- PostgreSQL 15+ (JSONB, ALTER, etc.)
- Redis 7+ (for caching and rate limiting)

---

*See `docs/portfolio/` for the complete documentation package.*
