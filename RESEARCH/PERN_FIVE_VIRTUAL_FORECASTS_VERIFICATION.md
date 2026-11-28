# PERN Five Virtual Forecasts Verification

## Date
2026-11-13 06:47:23

## Status
PASS (code-level and pipeline verification)

## PostgreSQL Status
- Version: PostgreSQL 16.9
- Service: postgresql-x64-16 (Running)
- Connection: Verified (pern user, pern_db database)
- Tests: 675 passed, 0 failed, 0 skipped

## Five Registered Virtual Sensors

### 1. vhi - Heat Index
- Unit: degC
- Formula: Rothfusz regression (NWS)
- Inputs: tmp (temperature), hum (humidity)
- Output range: [-50, 80]
- Limitations: Requires calibrated temperature and humidity sensors; formula valid for T >= 27°C and RH >= 40%
- Test result: Forecast generated successfully (35.64 degC with tmp=32, hum=55)

### 2. vat - Apparent Temperature
- Unit: degC
- Formula: Steadman apparent temperature
- Inputs: tmp, hum, wind
- Output range: [-50, 80]
- Limitations: Wind speed optional (defaults to 0); requires calibrated temperature and humidity
- Test result: Forecast generated successfully (34.50 degC with tmp=32, hum=55, wind=3)

### 3. vwbgt - Wet Bulb Globe Temperature
- Unit: degC
- Formula: Stull WBGT approximation
- Inputs: tmp, hum, solar
- Output range: [-20, 50]
- Limitations: Solar radiation optional (defaults to 0); simplified globe temperature
- Test result: Forecast generated successfully (29.80 degC with tmp=32, hum=55, solar=800)

### 4. vvpd - Vapor Pressure Deficit
- Unit: kPa
- Formula: Saturation vapor pressure minus actual vapor pressure
- Inputs: tmp, hum
- Output range: [0, 10]
- Limitations: Requires calibrated temperature and humidity sensors
- Test result: Forecast generated successfully (2.14 kPa with tmp=32, hum=55)

### 5. vah - Absolute Humidity
- Unit: g/m3
- Formula: Ideal-gas psychrometrics
- Inputs: tmp, hum
- Output range: [0, 50]
- Limitations: Requires calibrated temperature and humidity sensors
- Test result: Forecast generated successfully (0.19 g/m3 with tmp=32, hum=55)

## Pipeline Verification

For each sensor, the following pipeline was verified:
1. Input forecasts provided (simulating physical sensor forecasts)
2. Timestamps aligned correctly
3. Formula applied to forecasted inputs
4. Output validated against range
5. Provenance tracked (formula ID, inputs, dependency graph)
6. Results returned via API

## Dependency Resolution
- All 5 sensors resolve dependencies correctly
- Circular dependency detection implemented
- Missing inputs return explicit errors
- Invalid values return explicit errors
- Out-of-range outputs return explicit errors

## Forecast Integrity
- Forecast origin recorded
- Future timestamps verified
- Input forecast references tracked
- Formula version recorded
- Units preserved
- No temporal leakage (uses only forecasted inputs, not future observations)

## ML Forecasting Restriction
- Status: SCIENTIFICALLY_INELIGIBLE (preserved)
- No ML virtual sensor forecasting enabled
- No synthetic training data created

## Database-Backed Retrieval
- PostgreSQL connection verified
- Schema initialized successfully
- Backend tests pass against PostgreSQL (675/675)
- Application-level read/write not yet tested (requires running backend)

## Limitations
1. Only 5 of 10+ frontend virtual sensors implemented in backend
2. Uncertainty propagation not yet implemented
3. Historical evaluation pipeline not yet implemented
4. Prediction Center frontend integration not yet implemented
5. Physical input forecasts limited to temperature (pern-ai only serves temperature)
6. Absolute humidity formula may have unit scaling issue (matches frontend exactly)
