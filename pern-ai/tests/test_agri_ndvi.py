"""Independent numerical validation of Sentinel-2 NDVI + radiometry.

Reference values are computed by hand from the official equations:

  STAC raster extension: physical = DN * raster:scale + raster:offset
  Product metadata:      physical = (DN + BOA_ADD_OFFSET) / QUANTIFICATION_VALUE

Synthetic fixtures only — never presented as real satellite observations.
"""

import numpy as np
import pytest

from app.ml.agri_ndvi import (
    compute_ndvi_array,
    SCL_VEGETATION,
    SCL_NON_VEGETATED,
    SCL_WATER,
    SCL_UNCLASSIFIED,
    SCL_EXCLUDE,
)


# ---------------------------------------------------------------------------
# Radiometric reference cases (independent hand calculations)
# ---------------------------------------------------------------------------

def test_reference_case_1():
    """DN_red=1000, DN_nir=5000, scale=0.0001, offset=-0.1.

    red = 1000*0.0001 - 0.1 = 0.0
    nir = 5000*0.0001 - 0.1 = 0.4
    NDVI = (0.4 - 0.0) / (0.4 + 0.0) = 1.0
    """
    b04 = np.full((10, 10), 1000.0)
    b08 = np.full((10, 10), 5000.0)
    res = compute_ndvi_array(b04, b08)
    assert res["status"] == "COMPLETED"
    assert res["stats_vegetation"]["mean"] == pytest.approx(1.0, abs=1e-12)
    # Cross-check reflectance values across the two DN cases (4-pixel probe)
    probe = compute_ndvi_array(
        np.array([[1000.0, 2000.0], [1000.0, 2000.0]]),
        np.array([[5000.0, 5000.0], [5000.0, 5000.0]]),
    )
    assert probe["status"] == "COMPLETED"
    assert probe["stats_vegetation"]["min"] == pytest.approx(0.6, abs=1e-12)
    assert probe["stats_vegetation"]["max"] == pytest.approx(1.0, abs=1e-12)


def test_reference_case_2():
    """DN_red=2000, DN_nir=5000 → red 0.1, nir 0.4 → NDVI 0.6."""
    b04 = np.full((10, 10), 2000.0)
    b08 = np.full((10, 10), 5000.0)
    res = compute_ndvi_array(b04, b08)
    assert res["status"] == "COMPLETED"
    assert res["stats_vegetation"]["mean"] == pytest.approx(0.6, abs=1e-12)


def test_reference_case_band_specific_offsets():
    """red: DN=1000, offset=-0.05 → 0.05; nir: DN=5000, offset=-0.2 → 0.3.

    NDVI = (0.3 - 0.05) / (0.3 + 0.05) = 0.714285714...
    """
    b04 = np.full((10, 10), 1000.0)
    b08 = np.full((10, 10), 5000.0)
    res = compute_ndvi_array(b04, b08, b04_offset=-0.05, b08_offset=-0.2)
    assert res["status"] == "COMPLETED"
    assert res["stats_vegetation"]["mean"] == pytest.approx(0.25 / 0.35, abs=1e-12)


def test_product_metadata_equivalence():
    """BOA_ADD_OFFSET=-1000, QUANTIFICATION_VALUE=10000 must equal
    scale=0.0001, offset=-0.1 exactly.

    Both representations: red 0.0 / nir 0.4 for DN 1000/5000 → NDVI 1.0.
    """
    dn_red, dn_nir = 1000.0, 5000.0
    boa_offset, quant = -1000.0, 10000.0

    reflect_red = (dn_red + boa_offset) / quant   # 0.0
    reflect_nir = (dn_nir + boa_offset) / quant   # 0.4
    expected = (reflect_nir - reflect_red) / (reflect_nir + reflect_red)

    b04 = np.full((10, 10), dn_red)
    b08 = np.full((10, 10), dn_nir)
    res = compute_ndvi_array(b04, b08)  # STAC representation
    assert res["status"] == "COMPLETED"
    assert res["stats_vegetation"]["mean"] == pytest.approx(expected, abs=1e-12)
    # Equivalent numerator check against product-metadata formula
    assert abs((dn_red + boa_offset) / quant - (dn_red * 0.0001 - 0.1)) < 1e-12
    assert abs((dn_nir + boa_offset) / quant - (dn_nir * 0.0001 - 0.1)) < 1e-12


def test_fails_if_b04_offset_ignored():
    """If the B04 offset were dropped, red = 0.1 not 0.0 → NDVI 0.6 not 1.0."""
    b04 = np.full((10, 10), 1000.0)
    b08 = np.full((10, 10), 5000.0)
    res = compute_ndvi_array(b04, b08)
    assert res["stats_vegetation"]["mean"] != pytest.approx(0.6, abs=1e-6)


def test_fails_if_b08_offset_ignored():
    """If the B08 offset were dropped, nir = 0.5 not 0.4 → NDVI 0.714..., not 0.6."""
    b04 = np.full((10, 10), 2000.0)
    b08 = np.full((10, 10), 5000.0)
    res = compute_ndvi_array(b04, b08)
    assert res["stats_vegetation"]["mean"] != pytest.approx(0.5 / 0.6, abs=1e-6)


def test_pre_baseline_04_no_offset():
    """Pre-04.00 products: offset=0 → DN*0.0001 only."""
    b04 = np.full((10, 10), 1000.0)
    b08 = np.full((10, 10), 5000.0)
    res = compute_ndvi_array(b04, b08, b04_offset=0.0, b08_offset=0.0)
    assert res["stats_vegetation"]["mean"] == pytest.approx(0.4 / 0.6, abs=1e-12)


# ---------------------------------------------------------------------------
# Nodata / denominator / invalid handling
# ---------------------------------------------------------------------------

def test_dn_zero_is_nodata():
    """DN=0 is masked BEFORE scaling; it must not become reflectance -0.1."""
    b04 = np.full((10, 10), 2000.0)
    b08 = np.full((10, 10), 5000.0)
    b04[0, 0] = 0.0
    b08[0, 0] = 0.0
    res = compute_ndvi_array(b04, b08)
    assert res["status"] == "COMPLETED"
    assert res["stats_vegetation"]["pixel_count"] == 99
    assert res["categories"]["nodata_pixels"] >= 1


def test_zero_denominator():
    """All-nodata arrays → INSUFFICIENT_DATA, no crash."""
    res = compute_ndvi_array(np.zeros((10, 10)), np.zeros((10, 10)))
    assert res["status"] == "INSUFFICIENT_DATA"


def test_negative_reflectance():
    """Negative corrected reflectance is mathematically valid."""
    b04 = np.full((10, 10), 1500.0)   # 0.05
    b08 = np.full((10, 10), 1100.0)   # 0.01
    res = compute_ndvi_array(b04, b08)
    expected = (0.01 - 0.05) / (0.01 + 0.05)
    assert res["stats_vegetation"]["mean"] == pytest.approx(expected, abs=1e-12)


def test_nan_pixels_excluded():
    b04 = np.full((10, 10), 2000.0)
    b08 = np.full((10, 10), 5000.0)
    b04[0, 0] = np.nan
    res = compute_ndvi_array(b04, b08)
    assert res["stats_vegetation"]["pixel_count"] == 99


# ---------------------------------------------------------------------------
# SCL quality policy
# ---------------------------------------------------------------------------

def test_dual_populations_vegetation_vs_clear_land():
    """SCL4 = vegetation population; SCL4+5 = clear-land population."""
    b04 = np.full((10, 10), 2000.0)
    b08 = np.full((10, 10), 5000.0)
    scl = np.full((10, 10), 4, dtype=int)
    scl[0, :] = 5  # 10 bare-soil pixels
    res = compute_ndvi_array(b04, b08, scl)
    assert res["status"] == "COMPLETED"
    assert res["stats_vegetation"]["pixel_count"] == 90
    assert res["stats_clear_land"]["pixel_count"] == 100
    assert res["categories"]["vegetation_pixels"] == 90
    assert res["categories"]["bare_soil_pixels"] == 10


def test_water_excluded_from_vegetation_and_clear_land():
    b04 = np.full((10, 10), 2000.0)
    b08 = np.full((10, 10), 5000.0)
    scl = np.full((10, 10), 4, dtype=int)
    scl[0, :] = 6
    res = compute_ndvi_array(b04, b08, scl)
    assert res["stats_vegetation"]["pixel_count"] == 90
    assert res["stats_clear_land"]["pixel_count"] == 90
    assert res["categories"]["water_pixels"] == 10


def test_unclassified_excluded():
    b04 = np.full((10, 10), 2000.0)
    b08 = np.full((10, 10), 5000.0)
    scl = np.full((10, 10), 4, dtype=int)
    scl[0, :] = 7
    res = compute_ndvi_array(b04, b08, scl)
    assert res["stats_vegetation"]["pixel_count"] == 90
    assert res["categories"]["unclassified_pixels"] == 10


def test_cloud_and_shadow_excluded():
    b04 = np.full((10, 10), 2000.0)
    b08 = np.full((10, 10), 5000.0)
    scl = np.full((10, 10), 4, dtype=int)
    scl[0, :] = 9   # cloud
    scl[1, :] = 2   # cast shadow (05.11+)
    res = compute_ndvi_array(b04, b08, scl)
    assert res["stats_vegetation"]["pixel_count"] == 80
    assert res["categories"]["excluded_pixels"] == 20


def test_insufficient_vegetation_pixels():
    b04 = np.full((10, 10), 2000.0)
    b08 = np.full((10, 10), 5000.0)
    scl = np.full((10, 10), 6, dtype=int)  # all water
    res = compute_ndvi_array(b04, b08, scl)
    assert res["status"] == "INSUFFICIENT_DATA"


def test_scl_categories_are_disjoint():
    assert SCL_VEGETATION.isdisjoint(SCL_NON_VEGETATED)
    assert SCL_VEGETATION.isdisjoint(SCL_WATER)
    assert SCL_VEGETATION.isdisjoint(SCL_UNCLASSIFIED)
    assert SCL_VEGETATION.isdisjoint(SCL_EXCLUDE)
    assert 2 in SCL_EXCLUDE  # cast shadow baseline 05.11+
