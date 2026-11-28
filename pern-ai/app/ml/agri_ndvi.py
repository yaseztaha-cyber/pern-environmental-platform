"""
Sentinel-2 NDVI processing for PERN Agriculture Intelligence.

Radiometric model (must not be mixed):
  STAC raster extension:   physical_value = DN * raster:scale + raster:offset
  Product metadata:        reflectance   = (DN + BOA_ADD_OFFSET) / QUANTIFICATION_VALUE

For Sentinel-2 L2A baseline 04.00+ both are equivalent, e.g.
  raster:scale = 0.0001, raster:offset = -0.1
  BOA_ADD_OFFSET = -1000, QUANTIFICATION_VALUE = 10000
  DN*0.0001 - 0.1  ==  (DN - 1000)/10000

SCL quality policy (baseline 05.11+):
  0  no data              -> excluded
  1  saturated/defective  -> excluded
  2  dark features / cast shadow -> excluded
  3  cloud shadow         -> excluded
  4  vegetation           -> population A (vegetation) and B (clear land)
  5  not vegetated        -> population B (clear land) only
  6  water                -> reported separately, excluded from NDVI populations
  7  unclassified         -> reported separately, excluded from NDVI populations
  8  cloud medium prob    -> excluded
  9  cloud high prob      -> excluded
  10 thin cirrus          -> excluded
  11 snow/ice             -> excluded

All processing uses rasterio + numpy + shapely + pyproj.
"""

import json
import os
import tempfile
import urllib.request
from typing import Any, Dict, Optional, Tuple

import numpy as np
import rasterio
from rasterio.mask import mask as rio_mask
from shapely.geometry import shape, mapping
from shapely.ops import transform as shapely_transform
import pyproj


# ---------------------------------------------------------------- SCL classes
SCL_VEGETATION = {4}
SCL_NON_VEGETATED = {5}
SCL_WATER = {6}
SCL_UNCLASSIFIED = {7}
SCL_EXCLUDE = {0, 1, 2, 3, 8, 9, 10, 11}

# SCL denominator categories reported separately
SCL_REPORT_GROUPS = {
    "vegetation": SCL_VEGETATION,
    "bare_soil": SCL_NON_VEGETATED,
    "water": SCL_WATER,
    "unclassified": SCL_UNCLASSIFIED,
    "cloud_shadow_invalid": SCL_EXCLUDE,
}


# ---------------------------------------------------------------- I/O helpers
def _download_asset(url: str, token: Optional[str] = None, max_bytes: int = 200 * 1024 * 1024) -> str:
    """Download a COG asset to a temp file. Returns local path."""
    headers = {"User-Agent": "PERN-Agriculture/1.0"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".tif")
    tmp.close()
    downloaded = 0
    with urllib.request.urlopen(req, timeout=180) as resp, open(tmp.name, "wb") as f:
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            downloaded += len(chunk)
            if downloaded > max_bytes:
                raise ValueError(f"Asset too large: {downloaded} bytes (max {max_bytes})")
            f.write(chunk)
    return tmp.name


def _load_raster(path: str) -> Tuple[np.ndarray, Any]:
    """Load band 1 as float64 with nodata mapped to NaN."""
    with rasterio.open(path) as src:
        arr = src.read(1).astype(np.float64)
        nodata = src.nodata
        transform = src.transform
        crs = src.crs
        res = src.res
    if nodata is not None:
        arr = np.where(arr == nodata, np.nan, arr)
    return arr, {"transform": transform, "crs": crs, "res": res, "nodata": nodata}


def _resample_nearest(arr: np.ndarray, target_shape: Tuple[int, int]) -> np.ndarray:
    """Nearest-neighbour resample (correct for categorical SCL)."""
    src_h, src_w = arr.shape
    tgt_h, tgt_w = target_shape
    row_idx = (np.arange(tgt_h) * src_h / tgt_h).astype(int).clip(0, src_h - 1)
    col_idx = (np.arange(tgt_w) * src_w / tgt_w).astype(int).clip(0, src_w - 1)
    return arr[row_idx[:, None], col_idx[None, :]]


# ---------------------------------------------------------------- pure engine
def _ndvi_stats(ndvi: np.ndarray, mask: np.ndarray, total: int) -> Optional[Dict[str, Any]]:
    """NDVI statistics for one population. Returns None if <4 samples."""
    if total <= 0:
        return None
    vals = ndvi[mask & np.isfinite(ndvi)]
    n = int(vals.size)
    if n < 4:
        return None
    return {
        "mean": float(np.mean(vals)),
        "median": float(np.median(vals)),
        "std": float(np.std(vals)),
        "min": float(np.min(vals)),
        "max": float(np.max(vals)),
        "p10": float(np.percentile(vals, 10)),
        "p90": float(np.percentile(vals, 90)),
        "pixel_count": n,
        "population_fraction": n / total,
        "denominator": total,
        "valid_pixels": n,
        "valid_fraction": n / total,
    }


def compute_ndvi_array(
    b04: np.ndarray,
    b08: np.ndarray,
    scl: Optional[np.ndarray] = None,
    b04_scale: float = 0.0001,
    b04_offset: float = -0.1,
    b08_scale: float = 0.0001,
    b08_offset: float = -0.1,
    dn_nodata: Optional[float] = 0.0,
) -> Dict[str, Any]:
    """Pure NDVI computation on aligned DN arrays (no I/O).

    Applies the per-band STAC raster transform `DN * scale + offset`,
    masks DN nodata, applies the SCL quality policy, and returns
    vegetation-only and clear-land statistics plus category counts.
    """
    b04 = np.asarray(b04, dtype=np.float64).copy()
    b08 = np.asarray(b08, dtype=np.float64).copy()
    if b04.shape != b08.shape:
        b08 = _resample_nearest(b08, b04.shape)

    total = int(b04.size)

    # DN nodata (Sentinel-2 L2A nodata = 0) must be removed BEFORE scaling.
    if dn_nodata is not None:
        nodata_mask = (b04 == dn_nodata) | (b08 == dn_nodata)
        b04[nodata_mask] = np.nan
        b08[nodata_mask] = np.nan
    else:
        nodata_mask = np.zeros_like(b04, dtype=bool)

    # Per-band radiometric transform: physical = DN * scale + offset
    b04 = b04 * b04_scale + b04_offset
    b08 = b08 * b08_scale + b08_offset

    # SCL categories
    if scl is not None:
        scl = np.asarray(scl)
        if scl.shape != b04.shape:
            scl = _resample_nearest(scl, b04.shape)
        is_veg = np.isin(scl, list(SCL_VEGETATION))
        is_bare = np.isin(scl, list(SCL_NON_VEGETATED))
        is_water = np.isin(scl, list(SCL_WATER))
        is_unclassified = np.isin(scl, list(SCL_UNCLASSIFIED))
        is_excluded = np.isin(scl, list(SCL_EXCLUDE))
    else:
        is_veg = np.ones_like(b04, dtype=bool)
        is_bare = np.zeros_like(b04, dtype=bool)
        is_water = np.zeros_like(b04, dtype=bool)
        is_unclassified = np.zeros_like(b04, dtype=bool)
        is_excluded = np.zeros_like(b04, dtype=bool)

    finite = np.isfinite(b04) & np.isfinite(b08)

    mask_veg = finite & is_veg
    mask_clear = finite & (is_veg | is_bare)
    mask_water = finite & is_water
    mask_unclass = finite & is_unclassified

    # denominator guard
    denom = b08 + b04
    calc = finite & (np.abs(denom) > 1e-10)
    ndvi = np.full_like(b04, np.nan)
    ndvi[calc] = (b08[calc] - b04[calc]) / denom[calc]

    stats_veg = _ndvi_stats(ndvi, mask_veg & calc, total)
    stats_clear = _ndvi_stats(ndvi, mask_clear & calc, total)

    category_counts = {
        "total_pixels": total,
        "vegetation_pixels": int(np.sum(mask_veg)),
        "bare_soil_pixels": int(np.sum(finite & is_bare)),
        "water_pixels": int(np.sum(mask_water)),
        "unclassified_pixels": int(np.sum(mask_unclass)),
        "excluded_pixels": int(np.sum(finite & is_excluded)),
        "nodata_pixels": int(np.sum(nodata_mask | ~finite)),
    }

    def frac(n):
        return (n / total) if total else 0.0

    coverage = {f"{k}_fraction": frac(v) for k, v in category_counts.items() if k != "total_pixels"}

    if stats_veg is None and stats_clear is None:
        return {
            "status": "INSUFFICIENT_DATA",
            "error": "Fewer than 4 valid NDVI pixels in vegetation/clear-land populations",
            "stats": None,
            "stats_vegetation": stats_veg,
            "stats_clear_land": stats_clear,
            "categories": category_counts,
            "coverage": coverage,
        }

    return {
        "status": "COMPLETED",
        # `stats` retained for backward compatibility = vegetation-only
        "stats": stats_veg,
        "stats_vegetation": stats_veg,
        "stats_clear_land": stats_clear,
        "categories": category_counts,
        "coverage": coverage,
    }


# ---------------------------------------------------------------- pipeline
def process_ndvi(
    b04_url: str,
    b08_url: str,
    scl_url: Optional[str],
    field_geojson: Dict[str, Any],
    token: Optional[str] = None,
    b04_scale: float = 0.0001,
    b04_offset: float = -0.1,
    b08_scale: float = 0.0001,
    b08_offset: float = -0.1,
) -> Dict[str, Any]:
    """Download, clip and process a field acquisition. Same math as compute_ndvi_array."""
    result: Dict[str, Any] = {
        "status": "FAILED",
        "error": None,
        "stats": None,
        "radiometry": {
            "b04_scale": b04_scale,
            "b04_offset": b04_offset,
            "b08_scale": b08_scale,
            "b08_offset": b08_offset,
            "formula": "physical = DN * raster:scale + raster:offset (equivalent: (DN + BOA_ADD_OFFSET) / QUANTIFICATION_VALUE)",
        },
        "scl_policy": {
            "vegetation": sorted(SCL_VEGETATION),
            "bare_soil": sorted(SCL_NON_VEGETATED),
            "water": sorted(SCL_WATER),
            "unclassified": sorted(SCL_UNCLASSIFIED),
            "excluded": sorted(SCL_EXCLUDE),
        },
    }

    b04_path = b08_path = scl_path = None
    try:
        b04_path = _download_asset(b04_url, token)
        b08_path = _download_asset(b08_url, token)
        if scl_url:
            scl_path = _download_asset(scl_url, token)

        b04, b04_meta = _load_raster(b04_path)
        b08, b08_meta = _load_raster(b08_path)
        if b04.shape != b08.shape:
            b08 = _resample_nearest(b08, b04.shape)

        scl = None
        if scl_path:
            try:
                scl, _ = _load_raster(scl_path)
                if scl.shape != b04.shape:
                    scl = _resample_nearest(scl, b04.shape)
            except Exception:
                scl = None

        # Clip to field polygon in raster CRS
        crs = b04_meta["crs"]
        field_shape = shape(field_geojson)
        proj = pyproj.Transformer.from_crs("EPSG:4326", crs.to_string(), always_xy=True)
        field_proj = shapely_transform(proj.transform, field_shape)
        geom = [mapping(field_proj)]

        with rasterio.open(b04_path) as src:
            b04_clip, clip_transform = rio_mask(src, geom, crop=True, filled=False)
            clip_res = src.res
        with rasterio.open(b08_path) as src:
            b08_clip, _ = rio_mask(src, geom, crop=True, filled=False)
        scl_clip = None
        if scl_path:
            with rasterio.open(scl_path) as src:
                scl_clip, _ = rio_mask(src, geom, crop=True, filled=False, all_touched=False)

        b04_data = np.ma.filled(b04_clip[0], np.nan).astype(np.float64)
        b08_data = np.ma.filled(b08_clip[0], np.nan).astype(np.float64)
        scl_data = None
        if scl_clip is not None:
            scl_data = np.ma.filled(scl_clip[0], -1).astype(int)

        engine = compute_ndvi_array(
            b04_data,
            b08_data,
            scl_data,
            b04_scale=b04_scale,
            b04_offset=b04_offset,
            b08_scale=b08_scale,
            b08_offset=b08_offset,
            dn_nodata=0.0,
        )

        result.update(engine)
        result["processing"] = {
            "crs": str(crs),
            "resolution_m": list(clip_res),
            "clip_window": [int(clip_transform.c), int(clip_transform.f)],
            "scl_available": scl_data is not None,
            "resampling": "nearest-neighbour (SCL 20m -> 10m)",
        }
        return result

    except Exception as e:
        result["error"] = str(e)
        result["status"] = "FAILED"
        return result
    finally:
        for p in (b04_path, b08_path, scl_path):
            if p and os.path.exists(p):
                try:
                    os.unlink(p)
                except Exception:
                    pass


def compute_ndvi_from_urls(
    b04_url: str,
    b08_url: str,
    scl_url: Optional[str],
    field_geojson: Dict[str, Any],
    token: Optional[str] = None,
    b04_scale: float = 0.0001,
    b04_offset: float = -0.1,
    b08_scale: float = 0.0001,
    b08_offset: float = -0.1,
) -> Dict[str, Any]:
    """Public entry point for NDVI processing."""
    return process_ndvi(
        b04_url, b08_url, scl_url, field_geojson, token,
        b04_scale, b04_offset, b08_scale, b08_offset,
    )
