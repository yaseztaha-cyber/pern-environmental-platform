// Copy to secrets.h (never commit secrets.h) and fill in real values.
#pragma once

// Wi-Fi network the ESP32 joins.
#define WIFI_SSID "REPLACE_ME"
#define WIFI_PASS "REPLACE_ME"

// Backend base URL. Deployed environments MUST use https://
// Local dev only: "http://192.168.1.50:3100" and set PERN_ALLOW_INSECURE_HTTP=1
#define PERN_API_BASE "https://pern-backend.example.com"

// Device key issued once by:
//   node pern-backend/scripts/register-esp32.js
#define PERN_DEVICE_KEY "pern_REPLACE_ME"

// PEM root CA for the backend certificate chain (required for HTTPS).
#define PERN_ROOT_CA \
  "-----BEGIN CERTIFICATE-----\n" \
  "REPLACE_WITH_ROOT_CA_PEM\n" \
  "-----END CERTIFICATE-----\n"
