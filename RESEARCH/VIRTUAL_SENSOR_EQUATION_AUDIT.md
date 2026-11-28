# Virtual Sensor Equation Audit

10 virtual sensors implemented in pern-frontend/src/lib/virtual-sensors.ts. AQI uses EPA breakpoints (multi-pollutant) + MQ135 penalty (application-defined, not EPA). Thermal uses Rothfusz heat index (F/C verified in reference impl). WQI, risk, indoor, corrosion, bod, agricultural, eutrophication, exposure are application-defined. Missing families (VDP, VHI, etc.) not implemented.
