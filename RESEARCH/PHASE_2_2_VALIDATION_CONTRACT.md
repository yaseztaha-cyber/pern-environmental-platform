# Validation Contract

Node POST /v1/validate {sensor_id,raw,converted,ts_valid,stale,calib_status,provenance,ts_future,duplicate} -> {status,flags,version,...}. Timeout 3s, 2 retries, returns pending_validation on failure.
