/*
 * PERN ESP32 field prototype — final telemetry uploader
 * ------------------------------------------------------
 * Reads the HW-828 sensor suite and POSTs canonical telemetry to the PERN
 * backend ingestion endpoint:
 *
 *     POST {PERN_API_BASE}/api/readings
 *     Header: X-Api-Key: <device key issued by register-esp32.js>
 *     Header: X-Device-Id: <device id>
 *
 * Canonical payload:
 * {
 *   "device_id": "pern-esp32-01",
 *   "seq": 123,
 *   "boot_id": 987654321,
 *   "timestamp": 1763400000000,   // UTC epoch ms (NTP); omitted if clock unsynced
 *   "sensors": {
 *     "tmp": 27.41,               // DHT22 temperature (C), only when valid
 *     "hum": 54.20,               // DHT22 humidity (%RH), only when valid
 *     "ph": 7.02,                 // calibrated pH only when calibration enabled + valid
 *     "ph_raw": 2048,             // raw ADC
 *     "ph_adc_voltage_v": 1.650,  // ADC voltage
 *     "ph_board_output_voltage_v": 2.750,
 *     "tds_raw": 2100,            // raw ADC (no ppm conversion)
 *     "tds_voltage_v": 1.700,     // ADC voltage
 *     "mq135_raw": 1800,          // raw ADC (no gas ppm)
 *     "mq135_voltage_v": 1.450,   // ADC voltage
 *     "dust_raw": 900,            // raw ADC (no PM2.5 calibration)
 *     "dust_voltage_v": 0.720,    // ADC voltage
 *     "dht22_ok": 1,              // quality flag
 *     "ph_calibrated": 0          // quality flag
 *   },
 *   "source": "esp32-http",
 *   "provenance": "measured"
 * }
 *
 * Scientific honesty rules:
 *  - pH is uploaded as calibrated `ph` ONLY when PH_CALIBRATION_ENABLED is
 *    true and the result is finite. Otherwise only raw evidence is sent.
 *  - TDS is uploaded as raw ADC + voltage only (no unverified ppm formula).
 *  - MQ135 is uploaded as raw ADC + voltage only (no validated gas ppm).
 *  - Dust is uploaded as raw ADC + voltage only (no PM2.5 until LED-control
 *    GPIO is verified).
 *  - Missing DHT22 values are omitted (never coerced to 0).
 *  - Missing / null readings stay absent, never sent as 0.
 */

#include <Arduino.h>
#include <DHT.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include <time.h>
#include <math.h>

#include "pern_secrets.h"

// ---------------------------------------------------------------------------
// Hardware pin assignments (HW-828 — preserved from original firmware)
// ---------------------------------------------------------------------------
static constexpr uint8_t DHT_PIN   = 4;   // DHT22 temperature + humidity
static constexpr uint8_t PH_PIN    = 35;  // pH interface analog input
static constexpr uint8_t TDS_PIN   = 34;  // TDS interface analog input
static constexpr uint8_t MQ135_PIN = 32;  // MQ135 analog output
static constexpr uint8_t DUST_PIN  = 39;  // GP2Y1010AU0F dust analog output

static constexpr uint8_t  ADC_BITS          = 12;
static constexpr uint8_t  ANALOG_SAMPLES    = 15;
static constexpr const char* FIRMWARE_VERSION = "pern-esp32-http-1.1.0";
static constexpr uint32_t SAMPLE_INTERVAL_MS = 5000;
static constexpr uint32_t WIFI_CONNECT_TIMEOUT_MS = 15000;
static constexpr uint32_t WIFI_RETRY_MS       = 10000;
static constexpr uint32_t HTTP_TIMEOUT_MS     = 8000;
static constexpr uint8_t  MAX_QUEUE         = 5;

static constexpr float PH_DIVIDER_RATIO   = 0.60f;
static constexpr bool  PH_CALIBRATION_ENABLED = false;
static constexpr float PH_VOLTAGE_AT_PH4  = 0.0f;
static constexpr float PH_VOLTAGE_AT_PH7  = 0.0f;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
struct AnalogReading {
  uint16_t raw;
  float adcVoltage;
};

struct QueuedReading {
  uint64_t timestampMs;
  String payload;
  bool valid;
};

// ---------------------------------------------------------------------------
// Globals
// ---------------------------------------------------------------------------
static DHT dht(DHT_PIN, DHT22);
static Preferences prefs;
static bool prefsReady = false;

static uint32_t sequence   = 0;
static uint32_t bootId     = 0;
static uint32_t lastSampleTime = 0;
static uint32_t lastWifiAttempt = 0;
static bool wifiConnected  = false;
static bool timeSynced     = false;

static QueuedReading queue[MAX_QUEUE];
static uint8_t queueHead = 0;
static uint8_t queueCount = 0;
static uint32_t droppedCount = 0;

// ---------------------------------------------------------------------------
// Sensor sampling
// ---------------------------------------------------------------------------
// Median filter: collects ANALOG_SAMPLES readings, sorts, returns the median.
// More robust to single-sample ADC spikes than a plain average.
static AnalogReading readAnalog(uint8_t pin) {
  uint16_t rawBuf[ANALOG_SAMPLES];
  uint16_t mvBuf[ANALOG_SAMPLES];
  for (uint8_t i = 0; i < ANALOG_SAMPLES; i++) {
    rawBuf[i] = analogRead(pin);
    mvBuf[i] = (uint16_t)analogReadMilliVolts(pin);
    delay(2);
  }
  // Insertion sort (small N)
  for (uint8_t i = 1; i < ANALOG_SAMPLES; i++) {
    uint16_t kr = rawBuf[i], km = mvBuf[i];
    int8_t j = i - 1;
    while (j >= 0 && rawBuf[j] > kr) {
      rawBuf[j + 1] = rawBuf[j];
      mvBuf[j + 1] = mvBuf[j];
      j--;
    }
    rawBuf[j + 1] = kr;
    mvBuf[j + 1] = km;
  }
  AnalogReading r;
  r.raw = rawBuf[ANALOG_SAMPLES / 2];
  r.adcVoltage = (float)mvBuf[ANALOG_SAMPLES / 2] / 1000.0f;
  return r;
}

static String jsonFloat(float value, uint8_t decimals) {
  if (!isfinite(value)) return "null";
  return String(value, decimals);
}

static float calculatePH(float boardVoltage) {
  if (!PH_CALIBRATION_ENABLED) return NAN;
  if (!isfinite(PH_VOLTAGE_AT_PH4) || !isfinite(PH_VOLTAGE_AT_PH7)) return NAN;
  if (fabsf(PH_VOLTAGE_AT_PH4 - PH_VOLTAGE_AT_PH7) < 0.01f) return NAN;
  return 7.0f + (boardVoltage - PH_VOLTAGE_AT_PH7) * (4.0f - 7.0f) /
                 (PH_VOLTAGE_AT_PH4 - PH_VOLTAGE_AT_PH7);
}

// Build the canonical PERN payload as a raw JSON string (no ArduinoJson).
static String createPayload() {
  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();
  bool dhtOk = isfinite(temperature) && isfinite(humidity);

  AnalogReading ph     = readAnalog(PH_PIN);
  AnalogReading tds    = readAnalog(TDS_PIN);
  AnalogReading mq135  = readAnalog(MQ135_PIN);
  AnalogReading dust   = readAnalog(DUST_PIN);

  float phBoardVoltage = ph.adcVoltage / PH_DIVIDER_RATIO;
  float phValue = calculatePH(phBoardVoltage);

  String payload;
  payload.reserve(768);
  payload = "{";
  payload += "\"device_id\":\"";
  payload += DEVICE_ID;
  payload += "\",\"seq\":";
  payload += String(sequence);
  payload += ",\"boot_id\":";
  payload += String(bootId);
  if (timeSynced) {
    payload += ",\"timestamp\":";
    payload += String(static_cast<uint64_t>(time(nullptr)) * 1000ULL);
  }
  payload += ",\"sensors\":{";

  bool first = true;
  auto addNumber = [&](const char* key, float value, uint8_t decimals) {
    if (!isfinite(value)) return;
    if (!first) payload += ",";
    first = false;
    payload += "\"";
    payload += key;
    payload += "\":";
    payload += jsonFloat(value, decimals);
  };
  auto addRaw = [&](const char* key, uint16_t value) {
    if (!first) payload += ",";
    first = false;
    payload += "\"";
    payload += key;
    payload += "\":";
    payload += String(value);
  };
  auto addFlag = [&](const char* key, bool value) {
    if (!first) payload += ",";
    first = false;
    payload += "\"";
    payload += key;
    payload += "\":";
    payload += value ? "1" : "0";
  };

  // Calibrated measurements — only when genuinely available.
  if (dhtOk) {
    addNumber("tmp", temperature, 2);
    addNumber("hum", humidity, 2);
  }
  if (PH_CALIBRATION_ENABLED && isfinite(phValue)) {
    addNumber("ph", phValue, 2);
  }

  // Raw analog evidence — never converted into validated concentrations.
  addRaw("ph_raw", ph.raw);
  addNumber("ph_adc_voltage_v", ph.adcVoltage, 3);
  addNumber("ph_board_output_voltage_v", phBoardVoltage, 3);
  addRaw("tds_raw", tds.raw);
  addNumber("tds_voltage_v", tds.adcVoltage, 3);
  addRaw("mq135_raw", mq135.raw);
  addNumber("mq135_voltage_v", mq135.adcVoltage, 3);
  addRaw("dust_raw", dust.raw);
  addNumber("dust_voltage_v", dust.adcVoltage, 3);

  // Quality / calibration state flags.
  addFlag("dht22_ok", dhtOk);
  addFlag("ph_calibrated", PH_CALIBRATION_ENABLED);

  payload += "}";
  payload += ",\"source\":\"esp32-http\"";
  payload += ",\"provenance\":\"measured\"";
  payload += ",\"fw_version\":\"";
  payload += FIRMWARE_VERSION;
  payload += "\"";
  // Device health (best-effort; meaningful only when Wi-Fi is up)
  if (WiFi.status() == WL_CONNECTED) {
    payload += ",\"device_health\":{\"rssi\":" + String(WiFi.RSSI()) +
               ",\"free_heap\":" + String(ESP.getFreeHeap()) +
               ",\"uptime_s\":" + String(millis() / 1000) +
               ",\"ip\":\"" + WiFi.localIP().toString() + "\"}";
  }
  payload += "}";

  return payload;
}

// ---------------------------------------------------------------------------
// Wi-Fi
// ---------------------------------------------------------------------------
static void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) {
    if (!wifiConnected) {
      wifiConnected = true;
      Serial.println("[wifi] connected");
      Serial.print("[wifi] IP: ");
      Serial.println(WiFi.localIP());
    }
    return;
  }
  if (millis() - lastWifiAttempt < WIFI_RETRY_MS) return;
  lastWifiAttempt = millis();
  wifiConnected = false;

  Serial.print("[wifi] connecting to ");
  Serial.println(WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  uint32_t start = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - start < WIFI_CONNECT_TIMEOUT_MS) {
    delay(100);
  }
}

// ---------------------------------------------------------------------------
// Time (NTP)
// ---------------------------------------------------------------------------
static void ensureTime() {
  if (timeSynced) return;
  if (time(nullptr) > 1700000000L) {
    timeSynced = true;
    Serial.println("[time] synced");
    return;
  }
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
}

// ---------------------------------------------------------------------------
// Offline queue (bounded RAM)
// ---------------------------------------------------------------------------
static void enqueue(const String& payload, uint64_t tsMs) {
  if (queueCount >= MAX_QUEUE) {
    droppedCount++;
    queueHead = (queueHead + 1) % MAX_QUEUE;
    queueCount--;
  }
  uint8_t slot = (queueHead + queueCount) % MAX_QUEUE;
  queue[slot].timestampMs = tsMs;
  queue[slot].payload = payload;
  queue[slot].valid = true;
  queueCount++;
}

// ---------------------------------------------------------------------------
// HTTP upload
// ---------------------------------------------------------------------------
static int uploadOne(WiFiClientSecure& client, HTTPClient& http, const String& payload) {
  String url = String(PERN_API_BASE) + "/api/readings";
#if PERN_ALLOW_INSECURE_HTTP
  // Local development only — plain HTTP, no cert validation.
  WiFiClient clientInsecure;
  HTTPClient httpInsecure;
  if (!httpInsecure.begin(clientInsecure, url)) {
    Serial.println("[http] begin failed");
    return -1;
  }
  httpInsecure.setTimeout(HTTP_TIMEOUT_MS);
  httpInsecure.addHeader("Content-Type", "application/json");
  httpInsecure.addHeader("X-Api-Key", PERN_DEVICE_KEY);
  httpInsecure.addHeader("X-Device-Id", DEVICE_ID);
  int code = httpInsecure.POST(payload);
  Serial.printf("[http] %s -> %d\n", url.c_str(), code);
  if (code > 0) Serial.println(httpInsecure.getString());
  httpInsecure.end();
  return code;
#else
  client.setCACert(PERN_ROOT_CA);
  if (!http.begin(client, url)) {
    Serial.println("[http] begin failed");
    return -1;
  }
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Api-Key", PERN_DEVICE_KEY);
  http.addHeader("X-Device-Id", DEVICE_ID);
  int code = http.POST(payload);
  Serial.printf("[http] %s -> %d\n", url.c_str(), code);
  if (code > 0) Serial.println(http.getString());
  http.end();
  return code;
#endif
}

// Flush queued readings while connectivity exists.
static void flushQueue() {
  if (queueCount == 0 || WiFi.status() != WL_CONNECTED) return;
  Serial.print("[queue] flushing ");
  Serial.print(queueCount);
  Serial.println(" queued reading(s)");

  WiFiClientSecure client;
#if !PERN_ALLOW_INSECURE_HTTP
  client.setCACert(PERN_ROOT_CA);
#endif
  HTTPClient http;

  uint8_t processed = 0;
  while (queueCount > 0 && processed < MAX_QUEUE) {
    QueuedReading& r = queue[queueHead];
    if (!r.valid) { queueHead = (queueHead + 1) % MAX_QUEUE; queueCount--; continue; }

    int code = uploadOne(client, http, r.payload);
    processed++;

    if (code == 200) {
      Serial.println("[queue] delivered");
      r.valid = false;
      queueHead = (queueHead + 1) % MAX_QUEUE;
      queueCount--;
    } else if (code == 401) {
      Serial.println("[queue] auth failure — dropping");
      Serial.println("[queue] check PERN_DEVICE_KEY and device registration");
      r.valid = false;
      queueHead = (queueHead + 1) % MAX_QUEUE;
      queueCount--;
    } else if (code == 400) {
      Serial.println("[queue] validation failure — dropping");
      r.valid = false;
      queueHead = (queueHead + 1) % MAX_QUEUE;
      queueCount--;
    } else {
      Serial.println("[queue] transient failure — keeping in queue");
      break;
    }
  }
  http.end();
  client.stop();
}

// ---------------------------------------------------------------------------
// setup / loop
// ---------------------------------------------------------------------------
void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("[pern-esp32] boot");

  analogReadResolution(ADC_BITS);
  analogSetPinAttenuation(PH_PIN, ADC_11db);
  analogSetPinAttenuation(TDS_PIN, ADC_11db);
  analogSetPinAttenuation(MQ135_PIN, ADC_11db);
  analogSetPinAttenuation(DUST_PIN, ADC_11db);

  dht.begin();

  // Persist sequence across reboots using ESP32 NVS (Preferences).
  if (prefs.begin("pern-esp32", false)) {
    prefsReady = true;
    sequence = prefs.getULong("seq", 0);
    bootId = prefs.getULong("boot", 0);
    if (bootId == 0) {
      bootId = (uint32_t)esp_random();
      prefs.putULong("boot", bootId);
    }
    Serial.printf("[prefs] seq=%lu boot=%lu\n", sequence, bootId);
  } else {
    Serial.println("[prefs] open failed — sequence resets on reboot");
  }

  ensureWifi();
  ensureTime();
  lastSampleTime = millis() - SAMPLE_INTERVAL_MS;
}

void loop() {
  ensureWifi();
  ensureTime();

  uint32_t now = millis();
  if (now - lastSampleTime >= SAMPLE_INTERVAL_MS) {
    lastSampleTime = now;

    String payload = createPayload();
    Serial.println(payload);

    // Increment and persist sequence.
    sequence++;
    if (prefsReady) prefs.putULong("seq", sequence);

    if (WiFi.status() == WL_CONNECTED && timeSynced) {
      int code = -1;
      WiFiClientSecure client;
#if !PERN_ALLOW_INSECURE_HTTP
      client.setCACert(PERN_ROOT_CA);
#endif
      HTTPClient http;
      code = uploadOne(client, http, payload);

      if (code == 200) {
        flushQueue();
      } else if (code >= 0) {
        // Non-200 response — queue for later retry if transient.
        enqueue(payload, timeSynced ? static_cast<uint64_t>(time(nullptr)) * 1000ULL : 0);
      }
    } else {
      uint64_t tsMs = timeSynced ? static_cast<uint64_t>(time(nullptr)) * 1000ULL : 0;
      enqueue(payload, tsMs);
      Serial.printf("[http] queued (queue=%u dropped=%u)\n", queueCount, droppedCount);
    }

    // Opportunistic queue flush whenever connectivity exists.
    if (WiFi.status() == WL_CONNECTED) {
      flushQueue();
    }
  }

  delay(20);
}
