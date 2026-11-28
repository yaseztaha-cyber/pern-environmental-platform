import pytest
from app.validation.sensor_validation import (epa_aqi, nws_heat_index, validate_observation,
    enforce_provenance)

def test_aqi_pm25_good():
    assert epa_aqi({"pm25": 12.0})["overall_aqi"] == 50

def test_aqi_none_when_empty():
    assert epa_aqi({})["overall_aqi"] is None

def test_aqi_max_pollutant():
    r = epa_aqi({"pm25": 35.4, "no2": 10})
    assert r["overall_aqi"] == 100
    assert r["dominant_pollutant"] == "pm25"

def test_heat_index_known():
    r = nws_heat_index(32.0, 70.0)
    assert 38 <= r["value_c"] <= 46

def test_data_quality_missing():
    assert validate_observation("tmp", None, None, True, False, "calibrated", "measured")["status"] == "missing"

def test_data_quality_invalid_nan():
    assert validate_observation("tmp", float("nan"), 1.0, True, False, "calibrated", "measured")["status"] == "invalid"

def test_data_quality_uncalibrated():
    assert validate_observation("tmp", 5.0, 5.0, True, False, "uncalibrated", "measured")["status"] == "uncalibrated"

def test_data_quality_valid():
    assert validate_observation("tmp", 5.0, 5.0, True, False, "calibrated", "measured")["status"] == "valid"

def test_epa_aqi_structured_unit_reject():
    r = epa_aqi({"pm25": {"concentration": 12.0, "unit": "ppm", "averaging_period": "24h"}})
    assert r["overall_aqi"] is None
    assert "pm25" in r["excluded"]

def test_epa_aqi_avg_period_reject():
    r = epa_aqi({"pm25": {"concentration": 12.0, "unit": "ug/m3", "averaging_period": "1h"}})
    assert r["overall_aqi"] is None

def test_epa_aqi_dominant():
    r = epa_aqi({"pm25": 35.4, "no2": 10})
    assert r["dominant_pollutant"] == "pm25"
    assert "pm25" in r["subindices"]

def test_epa_aqi_gap():
    r = epa_aqi({"pm25": 12.05})
    assert r["overall_aqi"] == 50

def test_nws_heat_below_applicability():
    r = nws_heat_index(20.0, 50.0)
    assert "below_applicability_threshold" in r["quality_flags"]
    assert r["value_c"] is not None

def test_nws_heat_adjustment_low():
    r = nws_heat_index(35.0, 10.0)
    assert "low_humidity_adjustment" in r["quality_flags"]

def test_nws_heat_invalid_rh():
    r = nws_heat_index(30.0, 150.0)
    assert r["value_c"] is None

def test_dq_converted_invalid():
    r = validate_observation("tmp", 5.0, "abc", True, False, "calibrated", "measured")
    assert "converted_non_numeric" in r["flags"]

def test_dq_future_ts():
    r = validate_observation("tmp", 5.0, 5.0, True, False, "calibrated", "measured", ts_future=True)
    assert r["status"] == "invalid"

def test_dq_provenance_enforce():
    rec = {"provenance": "derived", "formula_id": "f", "formula_version": "1",
           "input_ids": [1], "calculation_timestamp": "t"}
    assert enforce_provenance(rec)["provenance"] == "derived"
    with pytest.raises(ValueError):
        enforce_provenance({"provenance": "derived"})
