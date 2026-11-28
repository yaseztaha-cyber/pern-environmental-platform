"""PERN scientific validation engine (Phase 2.1).

Independent reference implementations for EPA AQI, NWS heat index,
sensor data-quality, and provenance governance.
"""
from __future__ import annotations
import math
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

CALC_VERSION = "epa-aqi-2024.1"
HEAT_VERSION = "nws-hi-1.0"
DQ_VERSION = "pern-dq-1.0"

# Provenance categories (enforced)
PROVENANCE = {"measured", "external_observation", "derived", "forecast", "simulated", "unknown"}
VALID_Q = {"valid", "suspect", "invalid", "stale", "missing", "uncalibrated",
           "calibration_expired", "calibration_failed", "insufficient_evidence", "simulated"}

# Sensor-specific physical/engineering ranges (source: device-profiles + PERN registry)
SENSOR_RULES = {
    "tmp": {"unit": "C", "phys": (-40.0, 85.0), "eng": (-20.0, 60.0)},
    "hum": {"unit": "%", "phys": (0.0, 100.0), "eng": (0.0, 100.0)},
    "ph": {"unit": "pH", "phys": (0.0, 14.0), "eng": (0.0, 14.0)},
    "tds": {"unit": "ppm", "phys": (0.0, 5000.0), "eng": (0.0, 2000.0)},
    "mq": {"unit": "index", "phys": (0.0, 10.0), "eng": (0.0, 5.0)},
    "mq135": {"unit": "index", "phys": (0.0, 10.0), "eng": (0.0, 5.0)},
    "co2": {"unit": "ppm", "phys": (0.0, 10000.0), "eng": (300.0, 5000.0)},
    "voc": {"unit": "ppb", "phys": (0.0, 10000.0), "eng": (0.0, 2000.0)},
    "dO": {"unit": "mg/L", "phys": (0.0, 20.0), "eng": (0.0, 14.0)},
    "wT": {"unit": "C", "phys": (-5.0, 60.0), "eng": (0.0, 50.0)},
    "nh3": {"unit": "ppm", "phys": (0.0, 500.0), "eng": (0.0, 100.0)},
    "sm": {"unit": "%", "phys": (0.0, 100.0), "eng": (0.0, 100.0)},
    "pm25": {"unit": "ug/m3", "phys": (0.0, 1000.0), "eng": (0.0, 500.0)},
    "dust_volt": {"unit": "V", "phys": (0.0, 5.0), "eng": (0.0, 5.0)},
}

# EPA AQI breakpoints: (conc_low, conc_high, aqi_low, aqi_high)
# Units/averaging per pollutant
AQI_META = {
    "pm25": {"unit": "ug/m3", "avg": "24h", "trunc": 0.1},
    "pm10": {"unit": "ug/m3", "avg": "24h", "trunc": 1.0},
    "o3":   {"unit": "ppm",   "avg": "8h",  "trunc": 0.001},
    "no2":  {"unit": "ppb",   "avg": "1h",  "trunc": 1.0},
    "so2":  {"unit": "ppb",   "avg": "1h",  "trunc": 1.0},
    "co":   {"unit": "ppm",   "avg": "8h",  "trunc": 0.1},
}

AQI_BP = {
    "pm25": [(0.0, 12.0, 0, 50), (12.1, 35.4, 51, 100), (35.5, 55.4, 101, 150),
             (55.5, 150.4, 151, 200), (150.5, 250.4, 201, 300), (250.5, 350.4, 301, 400),
             (350.5, 500.4, 401, 500)],
    "pm10": [(0, 54, 0, 50), (55, 154, 51, 100), (155, 254, 101, 150),
             (255, 354, 151, 200), (355, 424, 201, 300), (425, 504, 301, 400),
             (505, 604, 401, 500)],
    "o3": [(0.000, 0.054, 0, 50), (0.055, 0.070, 51, 100), (0.071, 0.085, 101, 150),
           (0.086, 0.105, 151, 200), (0.106, 0.200, 201, 300)],
    "no2": [(0, 53, 0, 50), (54, 100, 51, 100), (101, 360, 101, 150),
            (361, 649, 151, 200), (650, 1249, 201, 300), (1250, 1649, 301, 400),
            (1650, 2049, 401, 500)],
    "so2": [(0, 35, 0, 50), (36, 75, 51, 100), (76, 185, 101, 150),
            (186, 304, 151, 200), (305, 604, 201, 300), (605, 804, 301, 400),
            (805, 1004, 401, 500)],
    "co": [(0.0, 4.4, 0, 50), (4.5, 9.4, 51, 100), (9.5, 12.4, 101, 150),
           (12.5, 15.4, 151, 200), (15.5, 30.4, 201, 300), (30.5, 40.4, 301, 400),
           (40.5, 50.4, 401, 500)],
}


def _trunc(value, step):
    return math.floor(value / step) * step


def _sub_index(pol, conc):
    bps = AQI_BP.get(pol)
    if bps is None:
        return None, "unknown_pollutant"
    meta = AQI_META[pol]
    # unit check
    # conc already in required unit (caller must convert)
    t = _trunc(conc, meta["trunc"])
    for (clo, chi, ilo, ihi) in bps:
        if clo <= t <= chi:
            if chi == clo:
                return float(ilo), "ok"
            si = (ihi - ilo) / (chi - clo) * (t - clo) + ilo
            return round(si), "ok"
    # gap / out of range
    if t < bps[0][0]:
        return None, "below_range"
    if t > bps[-1][1]:
        return None, "above_range"
    return None, "gap"


def epa_aqi(pollutants: Dict[str, Any]) -> Dict[str, Any]:
    """Structured multi-pollutant EPA AQI.

    pollutants: {pol: number | {"concentration":.., "unit":.., "averaging_period":..}}
    """
    subindices = {}
    excluded = {}
    for pol, raw in (pollutants or {}).items():
        if pol not in AQI_META:
            excluded[pol] = "unknown_pollutant"
            continue
        meta = AQI_META[pol]
        # parse
        if isinstance(raw, dict):
            conc = raw.get("concentration")
            unit = raw.get("unit", meta["unit"])
            avg = raw.get("averaging_period", meta["avg"])
            prov = raw.get("provenance", "unknown")
        else:
            conc = raw
            unit = meta["unit"]
            avg = meta["avg"]
            prov = "unknown"
        # validate unit
        if unit != meta["unit"]:
            excluded[pol] = f"incompatible_unit:{unit}!={meta['unit']}"
            continue
        if avg != meta["avg"]:
            excluded[pol] = f"invalid_averaging_period:{avg}!={meta['avg']}"
            continue
        if conc is None:
            excluded[pol] = "missing"
            continue
        try:
            c = float(conc)
        except (TypeError, ValueError):
            excluded[pol] = "non_numeric"
            continue
        if not math.isfinite(c) or c < 0:
            excluded[pol] = "invalid_value"
            continue
        si, reason = _sub_index(pol, c)
        if si is None:
            excluded[pol] = reason
            continue
        subindices[pol] = {"sub_index": si, "concentration": c, "unit": unit,
                           "averaging_period": avg, "provenance": prov}
    if not subindices:
        return {"overall_aqi": None, "dominant_pollutant": None, "subindices": {},
                "excluded": excluded, "version": CALC_VERSION, "quality_flags": ["no_valid_pollutant"]}
    dominant = max(subindices.items(), key=lambda kv: kv[1]["sub_index"])
    flags = []
    if len(subindices) < len(pollutants or {}):
        flags.append("partial_pollutants")
    return {"overall_aqi": dominant[1]["sub_index"], "dominant_pollutant": dominant[0],
            "subindices": subindices, "excluded": excluded, "version": CALC_VERSION,
            "quality_flags": flags}


# ---------- NWS Heat Index ----------

def nws_heat_index(temp_c: float, rh: float) -> Dict[str, Any]:
    """Complete NWS heat index procedure."""
    flags = []
    # validate
    if not isinstance(temp_c, (int, float)) or not isinstance(rh, (int, float)):
        return {"value_c": None, "quality_flags": ["invalid_input_type"], "version": HEAT_VERSION}
    if not math.isfinite(temp_c) or not math.isfinite(rh):
        return {"value_c": None, "quality_flags": ["non_finite"], "version": HEAT_VERSION}
    if rh < 0 or rh > 100:
        return {"value_c": None, "quality_flags": ["rh_out_of_range"], "version": HEAT_VERSION}
    if temp_c < -50 or temp_c > 60:
        return {"value_c": None, "quality_flags": ["temp_out_of_range"], "version": HEAT_VERSION}

    tf = temp_c * 9.0 / 5.0 + 32.0
    if tf < 80:
        # not in regression applicability; return temperature
        flags.append("below_applicability_threshold")
        hi_f = tf
    else:
        # preliminary
        prelim = 0.5 * (tf + 61.0 + (tf - 68.0) * 1.2 + rh * 0.094)
        if prelim < 80:
            hi_f = prelim
            flags.append("preliminary_used")
        else:
            hi_f = (-42.379 + 2.04901523 * tf + 10.14333127 * rh
                    - 0.22475541 * tf * rh - 0.00683783 * tf * tf
                    - 0.05481717 * rh * rh + 0.00122874 * tf * tf * rh
                    + 0.00085282 * tf * rh * rh - 0.00000199 * tf * tf * rh * rh)
            # adjustments
            if rh < 13 and 80 < tf < 112:
                adj = ((13 - rh) / 4.0) * math.sqrt((17 - abs(tf - 95.0)) / 17.0)
                hi_f -= adj
                flags.append("low_humidity_adjustment")
            if rh > 85 and 80 < tf < 87:
                adj = ((rh - 85) / 10.0) * ((87 - tf) / 5.0)
                hi_f += adj
                flags.append("high_humidity_adjustment")
    hi_c = (hi_f - 32.0) * 5.0 / 9.0
    return {"value_c": round(hi_c, 2), "value_f": round(hi_f, 2), "quality_flags": flags,
            "version": HEAT_VERSION}


# ---------- Data Quality ----------

def validate_observation(sensor_id: str, raw: Any, converted: Any, ts_valid: bool,
                        stale: bool, calib_status: str, provenance: str,
                        ts_future: bool = False, duplicate: bool = False) -> Dict[str, Any]:
    flags = []
    rule = SENSOR_RULES.get(sensor_id, {})
    status = "valid"

    # missing
    if raw is None:
        status = "missing"
        flags.append("missing_raw")
    else:
        try:
            rv = float(raw)
        except (TypeError, ValueError):
            status = "invalid"
            flags.append("non_numeric_raw")
            rv = None
        if rv is not None:
            if not math.isfinite(rv):
                status = "invalid"
                flags.append("non_finite_raw")
            else:
                phys = rule.get("phys")
                eng = rule.get("eng")
                if phys and (rv < phys[0] or rv > phys[1]):
                    status = "invalid"
                    flags.append("physical_range_violation")
                elif eng and (rv < eng[0] or rv > eng[1]):
                    status = "suspect"
                    flags.append("engineering_range_violation")

    # converted check
    if converted is not None:
        try:
            cv = float(converted)
        except (TypeError, ValueError):
            flags.append("converted_non_numeric")
            status = "invalid"
            cv = None
        if cv is not None and not math.isfinite(cv):
            flags.append("converted_non_finite")
            status = "invalid"
    else:
        if status == "valid":
            flags.append("no_converted_value")

    # timestamp
    if not ts_valid:
        status = "invalid"
        flags.append("invalid_timestamp")
    if ts_future:
        status = "invalid"
        flags.append("future_timestamp")
    if stale:
        if status == "valid":
            status = "stale"
        flags.append("stale_observation")
    if duplicate:
        flags.append("duplicate_observation")
        if status == "valid":
            status = "suspect"

    # calibration
    if calib_status == "calibrated":
        pass
    elif calib_status == "expired":
        if status == "valid":
            status = "calibration_expired"
        flags.append("calibration_expired")
    elif calib_status == "failed":
        status = "calibration_failed"
        flags.append("calibration_failed")
    elif calib_status == "uncalibrated":
        if status == "valid":
            status = "uncalibrated"
        flags.append("uncalibrated")
    elif calib_status == "simulated":
        status = "simulated"
        flags.append("simulated")
    elif calib_status not in ("calibrated",):
        if status == "valid":
            status = "insufficient_evidence"
        flags.append("unknown_calibration_state")

    # provenance
    if provenance not in PROVENANCE:
        flags.append("invalid_provenance")
        if status == "valid":
            status = "suspect"

    return {
        "sensor_id": sensor_id,
        "raw": raw,
        "converted": converted,
        "status": status,
        "flags": flags,
        "calibration_status": calib_status,
        "provenance": provenance,
        "version": DQ_VERSION,
    }


def enforce_provenance(record: Dict[str, Any]) -> Dict[str, Any]:
    """Ensure a derived/forecast/simulated record carries lineage."""
    p = record.get("provenance", "unknown")
    if p not in PROVENANCE:
        raise ValueError(f"invalid provenance: {p}")
    if p in ("derived", "forecast", "simulated"):
        for k in ("formula_id", "formula_version", "input_ids", "calculation_timestamp"):
            if k not in record:
                raise ValueError(f"missing lineage field: {k}")
    return record

# Backward-compatible aliases (legacy tests)
def epa_aqi_multi(concs):
    return epa_aqi(concs).get("overall_aqi")

def rothfusz_heat_index(t, r):
    return nws_heat_index(t, r).get("value_c")

def data_quality_status(raw, converted, ts_valid, stale, calib):
    return validate_observation("tmp", raw, converted, ts_valid, stale, calib, "measured").get("status")
