p = r"D:\YASEZ_HOME\projects\workspace-019f7d50-064b-703e-96f9-3c82f175cbd5\pern-ai\app\ml\agri_raster.py"
content = """\"\"\"
GeoTIFF → PNG conversion for PERN Agriculture NDVI Explorer.

Reads a stored NDVI GeoTIFF and produces a base64-encoded PNG with
proper bounds, NoData transparency, and an NDVI color ramp.

Uses rasterio + numpy + PIL (Pillow) for rendering.
\"\"\"

import base64
import io
import json
import os

import numpy as np
import rasterio
from PIL import Image


# NDVI color ramp: (value, R, G, B)
NDVI_RAMP = [
    (-1.0, 165, 0, 38),      # red (very low)
    (-0.5, 215, 48, 39),     # red-orange
    (0.0, 254, 224, 139),    # yellow (bare soil)
    (0.2, 166, 217, 106),    # light green
    (0.4, 66, 179, 113),     # green
    (0.6, 26, 152, 80),      # dark green
    (1.0, 0, 109, 44),       # very dark green
]


def _interpolate_ramp(value):
    """Map an NDVI value to (R, G, B) via linear interpolation."""
    if value < NDVI_RAMP[0][0]:
        return (165, 0, 38)
    if value > NDVI_RAMP[-1][0]:
        return (0, 109, 44)
    for i in range(len(NDVI_RAMP) - 1):
        v0, r0, g0, b0 = NDVI_RAMP[i]
        v1, r1, g1, b1 = NDVI_RAMP[i + 1]
        if v0 <= value <= v1:
            t = (value - v0) / (v1 - v0) if v1 != v0 else 0
            return (int(r0 + t * (r1 - r0)), int(g0 + t * (g1 - g0)), int(b0 + t * (b1 - b0)))
    return (128, 128, 128)


def tiff_to_png_base64(tiff_path):
    """Convert a GeoTIFF to a base64-encoded PNG with proper NoData transparency.

    Returns dict with:
      - png_base64: base64-encoded PNG
      - bounds: [[south, west], [north, east]] in WGS84
      - width, height: raster dimensions
      - crs: CRS string
      - nodata: NoData value
      - stats: {min, max, mean, median, std, valid_pixels, nodata_pixels, negative_pixels}
    """
    with rasterio.open(tiff_path) as src:
        arr = src.read(1)
        transform = src.transform
        crs = src.crs
        nodata = src.nodata
        width = src.width
        height = src.height

        # Calculate bounds in native CRS
        from rasterio.transform import array_bounds
        west, south, east, north = array_bounds(height, width, transform)

        # Convert bounds to WGS84 if needed
        if crs and crs.to_string() != 'EPSG:4326':
            from pyproj import Transformer
            transformer = Transformer.from_crs(crs, 'EPSG:4326', always_xy=True)
            west, south = transformer.transform(west, south)
            east, north = transformer.transform(east, north)

        # Build RGBA image
        img = np.zeros((height, width, 4), dtype=np.uint8)
        valid_mask = np.isfinite(arr) & (arr != nodata if nodata is not None else True)

        for i in range(height):
            for j in range(width):
                if valid_mask[i, j]:
                    r, g, b = _interpolate_ramp(float(arr[i, j]))
                    img[i, j] = [r, g, b, 200]  # semi-transparent
                else:
                    img[i, j] = [0, 0, 0, 0]  # transparent

        pil_img = Image.fromarray(img, 'RGBA')
        buf = io.BytesIO()
        pil_img.save(buf, format='PNG')
        png_base64 = base64.b64encode(buf.getvalue()).decode('ascii')

        # Stats
        valid_vals = arr[valid_mask]
        stats = {}
        if valid_vals.size > 0:
            stats = {
                'min': float(np.min(valid_vals)),
                'max': float(np.max(valid_vals)),
                'mean': float(np.mean(valid_vals)),
                'median': float(np.median(valid_vals)),
                'std': float(np.std(valid_vals)),
                'valid_pixels': int(valid_vals.size),
                'nodata_pixels': int(np.sum(~valid_mask)),
                'negative_pixels': int(np.sum(valid_vals < 0)),
                'total_pixels': int(arr.size),
            }

        return {
            'png_base64': png_base64,
            'bounds': [[south, west], [north, east]],
            'width': width,
            'height': height,
            'crs': str(crs),
            'nodata': nodata,
            'stats': stats,
        }
"""
open(p, "w").write(content)
print("agri_raster.py created")
