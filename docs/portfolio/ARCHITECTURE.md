# PERN — Architecture

## 1. System Context

PERN is a full-stack environmental monitoring and prediction platform. The following diagram shows the major components and their relationships.

```mermaid
graph TB
    subgraph "Field Devices"
        ESP32[ESP32 Firmware]
        ARDUINO[Arduino Uno]
        EDGE[Edge Agent]
    end

    subgraph "External Sources"
        WAQI[WAQI API]
        OPENAQ[OpenAQ API]
        SC[Sensor.Community]
        FIRMS[NASA FIRMS]
        CAMS[CAMS/Sentinel-5P]
        POWER[NASA POWER]
        OM[Open-Meteo]
    end

    subgraph "PERN Backend (Node.js/Express)"
        API[REST API]
        MQTT[MQTT Gateway]
        WS[WebSocket Server]
        INGEST[Ingestion Pipeline]
        TRUST[Trust Engine]
        COMP[Compliance Engine]
        WIND[Wind Engine]
        SAT[Satellite Engine]
        GI[Global Ingestion]
        AUTO[Automation Engine]
        ALERT[Alert Engine]
        AI[AI Service]
    end

    subgraph "PERN AI (Python/FastAPI)"
        CONF[Confidence Model]
        FORECAST[Forecast Engine]
        BENCH[Benchmark]
    end

    subgraph "Data Stores"
        PG[(PostgreSQL 15)]
        REDIS[(Redis 7)]
        MQTTB[MQTT Broker]
    end

    subgraph "Clients"
        FE[React Frontend]
        MOB[Mobile App]
        LAND[Landing Page]
    end

    ESP32 -->|MQTT| MQTTB
    ARDUINO -->|Serial/MQTT| MQTTB
    EDGE -->|MQTT/HTTP| MQTTB
    EDGE -->|HTTP POST| API

    MQTTB --> MQTT
    MQTT --> INGEST
    INGEST --> PG
    INGEST --> WS
    INGEST --> AUTO
    INGEST --> ALERT

    WAQI --> GI
    OPENAQ --> GI
    SC --> GI
    FIRMS --> GI
    CAMS --> SAT
    POWER --> GI
    OM --> WIND
    GI --> PG
    SAT --> PG

    TRUST --> CONF
    WIND --> PG
    COMP --> PG

    FE -->|REST/WS| API
    FE -->|MQTT WS| MQTTB
    MOB -.->|REST| API
    LAND -.->|link| FE

    API --> PG
    API --> REDIS
    API --> AI
    AI --> CONF
    AI --> FORECAST

    style ESP32 fill:#f9f,stroke:#333
    style ARDUINO fill:#f9f,stroke:#333
    style EDGE fill:#f9f,stroke:#333
    style WAQI fill:#ff9,stroke:#333
    style OPENAQ fill:#ff9,stroke:#333
    style SC fill:#ff9,stroke:#333
    style FIRMS fill:#ff9,stroke:#333
    style CAMS fill:#ff9,stroke:#333
    style POWER fill:#ff9,stroke:#333
    style OM fill:#ff9,stroke:#333
```

---

## 2. Component Architecture

```mermaid
graph LR
    subgraph "Frontend (React/Vite)"
        PAGES[44 Pages]
        COMPS[34 Components]
        LIBS[53 Lib Modules]
        CTX[Contexts]
        I18N[i18n EN/AR]
    end

    subgraph "Backend (Express)"
        ROUTES[31 Route Modules]
        SVCS[32 Services]
        MODELS[11 Models]
        MW[17 Middleware]
        LIB[7 Lib Modules]
        PROTO[7 Protocol Adapters]
    end

    subgraph "AI (FastAPI)"
        FASTAPI[FastAPI App]
        ML[ML Models]
        ARTIFACTS[Joblib Artifacts]
    end

    PAGES --> COMPS
    PAGES --> LIBS
    LIBS --> CTX
    CTX --> API_CLIENT[API Client]
    API_CLIENT --> ROUTES

    ROUTES --> SVCS
    SVCS --> MODELS
    MODELS --> PG[(PostgreSQL)]
    SVCS --> PROTO
    SVCS --> FASTAPI

    FASTAPI --> ML
    ML --> ARTIFACTS
```

---

## 3. Environmental Data Ingestion & Provenance Flow

```mermaid
flowchart TD
    A[Device/Source Data] --> B{Transport}
    B -->|MQTT| C[MQTT Handler]
    B -->|HTTP| D[REST Route]
    B -->|WS| E[WS Handler]
    B -->|Adapter| F[Protocol Manager]

    C --> G[ingestReading]
    D --> G
    E --> G
    F --> G

    G --> H[sanitizeSensors]
    H --> I[resolveIngestProvenance]
    I --> J[sanitizeTimestamp]
    J --> K[db.saveSensorReading]
    K --> L[PostgreSQL]

    G --> M[invalidateCache]
    G --> N[MQTT Republish]
    G --> O[WS Broadcast]
    G --> P[Automation Engine]
    G --> Q[Alert Engine]
    G --> R[Anomaly Detector]

    style H fill:#e1f5fe
    style I fill:#e1f5fe
    style J fill:#e1f5fe
```

Provenance resolution precedence:
1. Explicit valid declaration in ingest payload wins
2. Known simulator device IDs (ESP32-Cairo-001, NodeMCU-Delta-02) → simulated
3. MQTT device defaults → measured
4. Everything else → unknown

---

## 4. Virtual Sensor & Forecasting Data Flow

```mermaid
flowchart TD
    A[GPS Coordinates] --> B[Satellite Engine]
    B --> C{Real Data Available?}
    C -->|Yes| D[CAMS/Open-Meteo AQ API]
    C -->|No| E[Simulated Fallback]
    D --> F[Virtual Sensor Creation]
    E --> F
    F --> G[Virtual Sensor Record]
    G --> H[MQTT Bridge]
    H --> I[Dashboard/Analytics]

    J[Historical Data] --> K[Feature ETL]
    K --> L[Feature Vectors Table]
    L --> M[LightGBM Training]
    M --> N[Model Artifact]
    N --> O[Forecast Engine]
    O --> P[POST /v1/forecast]
    P --> Q[Prediction + Interval]

    style E fill:#ffcdd2
    style D fill:#c8e6c9
```

---

## 5. Deployment Architecture

```mermaid
graph TB
    subgraph "Docker Compose"
        FE[Frontend :80]
        BE[Backend :3000/:8080/:8081]
        EDGE[Edge Agent]
        AI[pern-ai :8000]
        PG[(PostgreSQL :5432)]
        MQTT[MQTT Broker :1883/:9001]
        LOGTO[Logto :3001/:3002]
        REDIS[Redis :6379]
    end

    subgraph "Kubernetes (planned)"
        KFE[Frontend Deployment 3 replicas]
        KBE[Backend Deployment 1 replica]
        KAI[AI Deployment 1 replica]
        KHPA[HPA 2-10 replicas]
        KIN[Ingress nginx]
        KNP[NetworkPolicy]
        KPDB[PDB minAvailable 1]
    end

    FE --> BE
    BE --> PG
    BE --> MQTT
    BE --> AI
    BE --> REDIS
    EDGE --> BE
    EDGE --> MQTT

    style EDGE fill:#fff9c4
    style KFE fill:#e3f2fd
    style KBE fill:#e3f2fd
    style KAI fill:#e3f2fd
```

---

## 6. Authentication & Tenant Isolation

```mermaid
sequenceDiagram
    participant U as User
    participant FE as Frontend
    participant BE as Backend
    participant DB as PostgreSQL

    U->>FE: Login credentials
    FE->>BE: POST /api/auth/login
    BE->>DB: Verify user (bcrypt)
    BE->>BE: Issue JWT (access + refresh)
    BE->>FE: JWT tokens + user info
    FE->>FE: Store in sessionStorage

    FE->>BE: API request + Bearer token
    BE->>BE: authenticateToken middleware
    BE->>BE: resolveTenant (JWT org claim)
    BE->>BE: requireOrgMembership check
    BE->>DB: Query (org-scoped)
    BE->>FE: Response

    Note over BE: Demo mode: explicit opt-in, loopback-only, never production
    Note over BE: RBAC: admin/supervisor/researcher/operator/viewer
```

---

## 7. Trust Score Computation

```mermaid
flowchart LR
    A[Reading] --> B{Source Type}
    B --> C[Trust Hierarchy]
    C --> D[Base Trust]
    C --> E[Freshness from Timestamp]
    C --> F[Spatial Consistency]
    C --> G[Historical Accuracy]
    C --> H[Calibration Status]

    D --> I[Weighted Score]
    E --> I
    F --> I
    G --> I
    H --> I

    I --> J{AI Available?}
    J -->|Yes| K[AI Confidence Score]
    J -->|No| L[Heuristic Fallback]
    K --> M[Final Score]
    L --> M

    style E fill:#e1f5fe
    style F fill:#e1f5fe
    style G fill:#e1f5fe
    style H fill:#e1f5fe
```

---

## 8. Data Model (Key Tables)

```mermaid
erDiagram
    sensor_readings {
        int id PK
        string device_id
        timestamp timestamp
        jsonb sensors
        string provenance
        string source
        boolean timestamp_corrected
    }
    devices {
        string id PK
        string name
        string type
        string status
        timestamp last_seen
        float location_lat
        float location_lng
        float confidence_score
    }
    external_readings {
        int id PK
        string source_type
        string source_id
        float latitude
        float longitude
        timestamp timestamp
        jsonb parameters
        jsonb raw_response
        float data_quality
        string provenance
    }
    ehi_history {
        int id PK
        string device_id
        timestamp timestamp
        float ehi
        string provenance
    }
    users {
        int id PK
        string email
        string name
        string role
        int organization_id
        string password_hash
        boolean email_verified
        boolean two_factor_enabled
    }
    organizations {
        int id PK
        string name
        string country
        string compliance_framework
    }
    team_members {
        int org_id FK
        int user_id FK
        string role
    }

    devices ||--o{ sensor_readings : "has"
    devices ||--o{ ehi_history : "has"
    organizations ||--o{ team_members : "has"
    users ||--o{ team_members : "belongs to"
```

---

*See `docs/portfolio/` for the complete documentation package.*
