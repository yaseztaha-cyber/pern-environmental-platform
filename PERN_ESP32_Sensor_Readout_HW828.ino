#include <Arduino.h>
#include <DHT.h>
#include <math.h>

#define DHT_PIN 4
#define DHT_TYPE DHT22

static const uint8_t PH_PIN = 35;
static const uint8_t TDS_PIN = 34;
static const uint8_t MQ135_PIN = 32;
static const uint8_t DUST_PIN = 39;

static const uint8_t ADC_BITS = 12;
static const uint8_t ANALOG_SAMPLES = 20;
static const uint32_t SAMPLE_INTERVAL_MS = 5000;
static const char DEVICE_ID[] = "pern-esp32-01";

static const float PH_DIVIDER_RATIO = 0.60f;
static const bool PH_CALIBRATION_ENABLED = false;
static const float PH_VOLTAGE_AT_PH4 = 0.0f;
static const float PH_VOLTAGE_AT_PH7 = 0.0f;

struct AnalogReading {
  uint16_t raw;
  float adcVoltage;
};

DHT dht(DHT_PIN, DHT_TYPE);
uint32_t lastSampleTime = 0;

AnalogReading readAnalog(uint8_t pin) {
  uint32_t rawTotal = 0;
  uint32_t milliVoltTotal = 0;

  for (uint8_t i = 0; i < ANALOG_SAMPLES; i++) {
    rawTotal += analogRead(pin);
    milliVoltTotal += analogReadMilliVolts(pin);
    delay(2);
  }

  AnalogReading result;
  result.raw = static_cast<uint16_t>(rawTotal / ANALOG_SAMPLES);
  result.adcVoltage = static_cast<float>(milliVoltTotal) / ANALOG_SAMPLES / 1000.0f;
  return result;
}

String jsonFloat(float value, uint8_t decimals) {
  if (!isfinite(value)) {
    return "null";
  }
  return String(value, decimals);
}

float calculatePH(float boardVoltage) {
  if (!PH_CALIBRATION_ENABLED) {
    return NAN;
  }

  if (!isfinite(PH_VOLTAGE_AT_PH4) || !isfinite(PH_VOLTAGE_AT_PH7)) {
    return NAN;
  }

  if (fabsf(PH_VOLTAGE_AT_PH4 - PH_VOLTAGE_AT_PH7) < 0.01f) {
    return NAN;
  }

  return 7.0f + (boardVoltage - PH_VOLTAGE_AT_PH7) * (4.0f - 7.0f) /
                    (PH_VOLTAGE_AT_PH4 - PH_VOLTAGE_AT_PH7);
}

String createPayload() {
  float temperature = dht.readTemperature();
  float humidity = dht.readHumidity();

  AnalogReading ph = readAnalog(PH_PIN);
  AnalogReading tds = readAnalog(TDS_PIN);
  AnalogReading mq135 = readAnalog(MQ135_PIN);
  AnalogReading dust = readAnalog(DUST_PIN);

  float phBoardVoltage = ph.adcVoltage / PH_DIVIDER_RATIO;
  float phValue = calculatePH(phBoardVoltage);

  String payload;
  payload.reserve(650);
  payload = "{";
  payload += "\"device_id\":\"";
  payload += DEVICE_ID;
  payload += "\",\"uptime_ms\":";
  payload += String(millis());
  payload += ",\"temperature_c\":";
  payload += jsonFloat(temperature, 2);
  payload += ",\"humidity_rh\":";
  payload += jsonFloat(humidity, 2);
  payload += ",\"ph_raw\":";
  payload += String(ph.raw);
  payload += ",\"ph_adc_voltage_v\":";
  payload += jsonFloat(ph.adcVoltage, 3);
  payload += ",\"ph_board_output_voltage_v\":";
  payload += jsonFloat(phBoardVoltage, 3);
  payload += ",\"ph_value\":";
  payload += jsonFloat(phValue, 2);
  payload += ",\"tds_raw\":";
  payload += String(tds.raw);
  payload += ",\"tds_voltage_v\":";
  payload += jsonFloat(tds.adcVoltage, 3);
  payload += ",\"mq135_raw\":";
  payload += String(mq135.raw);
  payload += ",\"mq135_voltage_v\":";
  payload += jsonFloat(mq135.adcVoltage, 3);
  payload += ",\"dust_raw\":";
  payload += String(dust.raw);
  payload += ",\"dust_voltage_v\":";
  payload += jsonFloat(dust.adcVoltage, 3);
  payload += ",\"status\":{\"dht22\":";
  payload += (isfinite(temperature) && isfinite(humidity)) ? "true" : "false";
  payload += ",\"ph_calibrated\":";
  payload += PH_CALIBRATION_ENABLED ? "true" : "false";
  payload += "}}";

  return payload;
}

void setup() {
  Serial.begin(115200);
  delay(500);

  analogReadResolution(ADC_BITS);
  analogSetPinAttenuation(PH_PIN, ADC_11db);
  analogSetPinAttenuation(TDS_PIN, ADC_11db);
  analogSetPinAttenuation(MQ135_PIN, ADC_11db);
  analogSetPinAttenuation(DUST_PIN, ADC_11db);

  dht.begin();
  lastSampleTime = millis() - SAMPLE_INTERVAL_MS;
}

void loop() {
  uint32_t now = millis();
  if (now - lastSampleTime >= SAMPLE_INTERVAL_MS) {
    lastSampleTime = now;
    Serial.println(createPayload());
  }
}
