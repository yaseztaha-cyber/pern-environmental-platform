/**
 * PERN — Frontend measurement & unit contract (mirror of backend lib/units.js)
 *
 * Canonical units used by the API and persisted data:
 *   pm1/pm25/pm10 µg/m³ · gases (co/no2/so2/o3/voc/ch4/hcho) ppb · nh3 ppm
 *   co2/tds ppm · temperature °C · humidity % · wind_speed m/s
 *   pressure hPa · precipitation mm · dO mg/L · tb NTU · light lux
 *   ph unitless · mq unitless (uncalibrated relative index)
 *
 * Conversion helpers exist so displays and guideline checks convert instead
 * of mixing units. Never compare raw values across unit systems.
 */

export const MOLAR_MASSES: Record<string, number> = {
  co: 28.01,
  no: 30.01,
  no2: 46.0055,
  so2: 64.066,
  o3: 47.998,
  nh3: 17.031,
  ch4: 16.043,
  hcho: 30.026,
};

/** Molar volume of an ideal gas at 25 °C, 1013.25 hPa (L/mol). */
export const MOLAR_VOLUME_L = 24.45;

/** ppb → µg/m³ at 25 °C. Returns null when the gas has no known molar mass. */
export function ppbToMicrograms(value: number, param: string): number | null {
  const mass = MOLAR_MASSES[param];
  return mass === undefined ? null : (value * mass) / MOLAR_VOLUME_L;
}

/** µg/m³ → ppb at 25 °C. Returns null when the gas has no known molar mass. */
export function microgramsToPpb(value: number, param: string): number | null {
  const mass = MOLAR_MASSES[param];
  return mass === undefined ? null : (value * MOLAR_VOLUME_L) / mass;
}

export function msToKmh(value: number): number {
  return value * 3.6;
}

export function kmhToMs(value: number): number {
  return value / 3.6;
}
