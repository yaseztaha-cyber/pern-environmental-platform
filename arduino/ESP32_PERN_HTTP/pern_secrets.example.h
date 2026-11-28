// Copy to pern_secrets.h (never commit pern_secrets.h) and fill in real values.
// The .ino includes "pern_secrets.h".
#pragma once

// Wi-Fi network the ESP32 joins.
#define WIFI_SSID "REPLACE_ME"
#define WIFI_PASS "REPLACE_ME"

// Backend base URL.
// Deployed environments MUST use https://
// Local dev only: "http://192.168.1.50:3100" (use your computer's LAN IP,
// never localhost or 127.0.0.1) and set PERN_ALLOW_INSECURE_HTTP=1 below.
#define PERN_API_BASE "https://pern-backend.example.com"

// Device key issued once by:
//   node pern-backend/scripts/register-esp32.js
#define PERN_DEVICE_KEY "pern_REPLACE_ME"

// Device id registered in the PERN device registry (must match the key).
#define DEVICE_ID "pern-esp32-01"

// Set to 1 only for a local HTTP dev backend on a trusted LAN.
// Deployed environments must keep this at 0 so the server certificate is validated.
#ifndef PERN_ALLOW_INSECURE_HTTP
#define PERN_ALLOW_INSECURE_HTTP 0
#endif

// PEM root CA for the backend certificate chain (required for HTTPS).
// Do not use setInsecure().
#define PERN_ROOT_CA \
  "-----BEGIN CERTIFICATE-----\n" \
  "REPLACE_WITH_ROOT_CA_PEM\n" \
  "-----END CERTIFICATE-----\n"
