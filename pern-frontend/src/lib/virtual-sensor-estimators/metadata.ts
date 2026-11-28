import type { EstimatedSensor } from './types';
import { estimateDewPoint, estimateHeatIndex, estimateVPD, estimateWBGT, estimateAbsoluteHumidity, estimateApparentTemperature, estimateFrostPoint, estimateCloudBase } from './tier1';
import { estimateNO2, estimateEPD, estimateCO2, estimateAQI, estimatePM25 } from './tier2';
import { estimateUVIndex, estimateSolarRadiation, estimateET, estimatePPFD } from './tier3';
import { estimateDO, estimatepH, estimateNH3, estimateTurbidity } from './tier4';

export const ALL_ESTIMATORS: Array<(r: Record<string, number>) => EstimatedSensor | null> = [
  // Tier 1 — Temp + Humidity
  estimateDewPoint, estimateHeatIndex, estimateVPD, estimateWBGT,
  estimateAbsoluteHumidity, estimateApparentTemperature, estimateFrostPoint, estimateCloudBase,
  // Tier 2 — + MQ-135
  estimateNO2, estimateEPD, estimateCO2, estimateAQI, estimatePM25,
  // Tier 3 — + Light
  estimateUVIndex, estimateSolarRadiation, estimateET, estimatePPFD,
  // Tier 4 — Water sensors
  estimateDO, estimatepH, estimateNH3, estimateTurbidity,
];

export interface EstimatorMeta {
  id: string;
  name: string;
  unit: string;
  tier: 1 | 2 | 3 | 4;
  category: 'air' | 'water' | 'thermal' | 'agricultural' | 'environmental';
  description: string;
  typicalRange: [number, number];
  requiredInputs: string[];
  citation: string;
  rSquared: number;
}

export const ESTIMATOR_METADATA: EstimatorMeta[] = [
  // NOTE on `rSquared`: these values are PROJECT-DEFINED ILLUSTRATIVE
  // ANCHORS introduced for internal scoring (see status.ts
  // PUBLISHED_R2_ANCHORS). They are NOT PERN-local validation metrics and
  // are not traced to a published peer measurement of these formulas.
  // The dashboard must display them as "illustrative anchor", never as an
  // empirical validation score.
  { id: 'vdp', name: 'Dew Point', unit: '°C', tier: 1, category: 'thermal',
    description: 'Temperature at which air becomes saturated (Magnus formula)', typicalRange: [-40, 50],
    requiredInputs: ['tmp', 'hum'], citation: 'Alduchov & Eskridge (1996)', rSquared: 0.97 },
  { id: 'vhi', name: 'Heat Index', unit: '°C', tier: 1, category: 'thermal',
    description: 'Apparent temperature from Rothfusz regression', typicalRange: [20, 60],
    requiredInputs: ['tmp', 'hum'], citation: 'NOAA NWS Rothfusz (1990)', rSquared: 0.95 },
  { id: 'vvpd', name: 'Vapor Pressure Deficit', unit: 'kPa', tier: 1, category: 'agricultural',
    description: 'Drying power of air (FAO Penman-Monteith)', typicalRange: [0, 6],
    requiredInputs: ['tmp', 'hum'], citation: 'FAO 56 (Allen et al. 1998)', rSquared: 0.93 },
  { id: 'vwbgt', name: 'WBGT (shade, est.)', unit: '°C', tier: 1, category: 'thermal',
    description: 'Shade/indoor simplified WBGT (sWBGT — BOM approximation); NO globe term — sun-exposed ISO 7243 WBGT is not supported', typicalRange: [-5, 40],
    requiredInputs: ['tmp', 'hum'], citation: 'BOM simplified WBGT (sWBGT); NOT Stull 2011 (wet-bulb only)', rSquared: 0.92 },
  { id: 'vah', name: 'Absolute Humidity', unit: 'g/m³', tier: 1, category: 'thermal',
    description: 'Vapor density from ideal-gas psychrometrics', typicalRange: [0, 120],
    requiredInputs: ['tmp', 'hum'], citation: 'Vaisala; ASHRAE Fundamentals', rSquared: 0.96 },
  { id: 'vat', name: 'Apparent Temp', unit: '°C', tier: 1, category: 'thermal',
    description: 'Feels-like temperature (Steadman 1994, wind=0)', typicalRange: [-20, 60],
    requiredInputs: ['tmp', 'hum'], citation: 'Steadman (1994); BOM', rSquared: 0.94 },
  { id: 'vfp', name: 'Frost Point', unit: '°C', tier: 1, category: 'thermal',
    description: 'Ice-surface saturation temperature (Magnus inversion)', typicalRange: [-80, 50],
    requiredInputs: ['tmp', 'hum'], citation: 'Alduchov & Eskridge (1996)', rSquared: 0.95 },
  { id: 'vcb', name: 'Cloud Base', unit: 'm', tier: 1, category: 'environmental',
    description: 'Convective cloud ceiling from dew-point depression (ICAO lapse)', typicalRange: [0, 6000],
    requiredInputs: ['tmp', 'hum'], citation: 'Alduchov (1996); ICAO 7488', rSquared: 0.91 },
  { id: 'vno2', name: 'NO₂', unit: 'ppb', tier: 2, category: 'air',
    description: 'Nitrogen dioxide from MQ135 with temp/hum compensation', typicalRange: [5, 200],
    requiredInputs: ['mq', 'tmp', 'hum'], citation: 'MQ135 Datasheet; EPA AQS', rSquared: 0.65 },
  { id: 'vepd', name: 'Pollution Density (proxy)', unit: '', tier: 2, category: 'environmental',
    description: 'Project-defined composite pollution proxy from gas, temp & humidity — no standard, no unit, no reference', typicalRange: [0, 5],
    requiredInputs: ['mq', 'tmp', 'hum'], citation: 'project-defined formula — experimental proxy', rSquared: 0.76 },
  { id: 'vco2', name: 'CO₂', unit: 'ppm', tier: 2, category: 'air',
    description: 'Carbon dioxide proxy from MQ135 (only when no real CO₂ sensor)', typicalRange: [380, 5000],
    requiredInputs: ['mq', 'tmp', 'hum'], citation: 'MQ135 CO₂ correlation; ASHRAE 62.1', rSquared: 0.68 },
  { id: 'vaqi', name: 'AQI (est.)', unit: '', tier: 2, category: 'air',
    description: 'Air quality index estimate from gas sensor proxy', typicalRange: [0, 500],
    requiredInputs: ['mq', 'tmp', 'hum'], citation: 'MQ135 PM correlation; EPA AQI', rSquared: 0.62 },
  { id: 'vpm25', name: 'PM2.5 (est.)', unit: 'µg/m³', tier: 2, category: 'air',
    description: 'Particulate matter proxy from MQ135 (when no real PM sensor)', typicalRange: [0, 200],
    requiredInputs: ['mq', 'hum', 'tmp'], citation: 'MQ135 PM correlation; EPA AQS', rSquared: 0.58 },
  { id: 'vuv', name: 'UV Index (est.)', unit: '', tier: 3, category: 'environmental',
    description: 'Application-defined linear proxy from light intensity (lux × 0.005) — not a validated standard', typicalRange: [0, 15],
    requiredInputs: ['light', 'tmp'], citation: 'project-defined linear proxy (lux*0.005); category bands per WHO UV Index scale', rSquared: 0.74 },
  { id: 'vsolar', name: 'Solar Radiation', unit: 'W/m²', tier: 3, category: 'environmental',
    description: 'Solar irradiance from luminous efficacy conversion', typicalRange: [0, 1200],
    requiredInputs: ['light', 'tmp'], citation: 'CIE 085:1989', rSquared: 0.88 },
  { id: 'vet', name: 'Evapotranspiration', unit: 'mm/day', tier: 3, category: 'agricultural',
    description: 'Reference evapotranspiration via Hargreaves (FAO 56) with an application-defined Ra-from-lux proxy', typicalRange: [0, 10],
    requiredInputs: ['light', 'tmp', 'hum'], citation: 'basis: application-defined/experimental (FAO-56-inspired)', rSquared: 0.85 },
  { id: 'vppfd', name: 'PPFD', unit: 'µmol/m²/s', tier: 3, category: 'agricultural',
    description: 'Photosynthetic photon flux density from light', typicalRange: [0, 2600],
    requiredInputs: ['light', 'tmp'], citation: 'CIE 085:1989; Inada (1976)', rSquared: 0.80 },
  { id: 'vdo', name: 'Dissolved Oxygen', unit: 'mg/L', tier: 4, category: 'water',
    description: 'DO saturation from an empirical temperature polynomial (APHA 4500-O style) — only when no real DO sensor', typicalRange: [1, 14],
    requiredInputs: ['wT', 'ph', 'tds'], citation: 'APHA 4500-O; Standard Methods', rSquared: 0.89 },
  { id: 'vph', name: 'pH', unit: '', tier: 4, category: 'water',
    description: 'DISABLED (2026-10-27 audit): pH is not identifiable from DO/temperature/TDS — estimate returns null until a defensible calibrated model exists', typicalRange: [5, 9.5],
    requiredInputs: ['dO', 'wT', 'tds'], citation: 'Stumm & Morgan (1996) cited for domain reality — no calibrated mapping exists', rSquared: 0.72 },
  { id: 'vnh3', name: 'NH₃ Fraction (of TAN)', unit: '%', tier: 4, category: 'water',
    description: 'Un-ionized ammonia fraction of TAN via Emerson (1975) equilibrium — absolute NH₃ concentration requires a measured TAN', typicalRange: [0, 5],
    requiredInputs: ['ph', 'wT'], citation: 'Emerson et al. (1975)', rSquared: 0.82 },
  { id: 'vtb', name: 'Turbidity', unit: 'NTU', tier: 4, category: 'water',
    description: 'Turbidity from TDS-DO-pH correlation (USGS method)', typicalRange: [0, 100],
    requiredInputs: ['tds', 'dO', 'ph', 'wT'], citation: 'USGS TWRI Book 9', rSquared: 0.70 },
];

export const TIER_REQUIREMENTS: Record<number, { label: string; inputs: string[]; description: string }> = {
  1: { label: 'Temp + Humidity', inputs: ['tmp', 'hum'], description: 'Requires temperature & humidity only' },
  2: { label: '+ MQ-135 Gas', inputs: ['mq'], description: 'Add an MQ-135 gas sensor for air quality estimates' },
  3: { label: '+ Light Sensor', inputs: ['light'], description: 'Add a light sensor for UV, solar & ET estimates' },
  4: { label: 'Water Sensors', inputs: ['ph', 'tds', 'wT', 'dO'], description: 'Add water sensors for aquatic estimates' },
};
