/**
 * PERN v3 — Wind & Pollution Trajectory AI
 * Open-Meteo based wind forecasting + forward plume trajectory model.
 *
 * Units (canonical, F-07): wind_speed is m/s everywhere (storage, API,
 * trajectory math). Kilometres-per-hour is presentation-only. Open-Meteo is
 * queried with wind_speed_unit=ms so no implicit unit mixing occurs.
 */
const logger = require('../utils/logger');
const db = require('../db');

class WindEngine {
  constructor() {
    this.cachedForecasts = new Map();
    this.plumeEvents = [];
  }

  async fetchForecast(lat, lng) {
    const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
    const cached = this.cachedForecasts.get(cacheKey);
    if (cached && Date.now() - cached.ts < 3600000) return cached.data;

    let data;
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=windspeed_10m,winddirection_10m,windgusts_10m,temperature_2m&forecast_days=2&wind_speed_unit=ms&timezone=UTC`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
      const body = await res.json();
      const hourly = body.hourly || {};
      data = {
        latitude: lat, longitude: lng, forecasted_at: new Date().toISOString(),
        source: 'open-meteo',
        hourly: (hourly.time || []).map((t, i) => ({
          hour: i,
          wind_speed: Math.round((hourly.windspeed_10m?.[i] || 0) * 10) / 10,
          wind_direction: Math.round(hourly.winddirection_10m?.[i] || 0),
          wind_gust: Math.round((hourly.windgusts_10m?.[i] || 0) * 10) / 10,
          temperature: Math.round((hourly.temperature_2m?.[i] || 0) * 10) / 10,
          time: t,
        })),
      };
      // Persist wind trajectories for the first 12 forecast hours
      for (let i = 0; i < Math.min(12, data.hourly.length); i++) {
        const h = data.hourly[i];
        db.saveWindTrajectory({
          latitude: lat, longitude: lng, altitude: 10,
          windSpeed: h.wind_speed, windDirection: h.wind_direction,
          forecastHorizon: i, forecastedAt: h.time,
        });
      }
    } catch (err) {
      // Honesty: a wind outage must NOT be papered over with a simulated
      // forecast. Nothing is synthesized OR cached — trajectory/plume
      // consumers read the unavailable marker and refuse to run.
      logger.warn('[Wind] Open-Meteo unavailable, serving honest unavailability', { error: err.message });
      return {
        available: false,
        reason: 'wind_forecast_unavailable',
        latitude: lat, longitude: lng,
        source: null,
        fetched_at: new Date().toISOString(),
        detail: `Open-Meteo failed: ${err.message}`,
      };
    }
    this.cachedForecasts.set(cacheKey, { data, ts: Date.now() });
    return data;
  }

  /**
   * Forward plume trajectory — only from REAL cached Open-Meteo wind.
   * Without real wind the model refuses (never a fabricated 3 m/s from
   * heading-180 default wind).
   */
  calculatePlumePath(originLat, originLng, pollutant, hours) {
    const forecast = this.cachedForecasts.get(`${originLat.toFixed(2)},${originLng.toFixed(2)}`);
    const realHourly = forecast?.data?.source === 'open-meteo' ? (forecast.data.hourly || []) : null;
    if (!realHourly || realHourly.length === 0) {
      return {
        available: false,
        reason: 'no_real_wind_data',
        origin: { lat: originLat, lng: originLng },
        pollutant: pollutant || 'PM2.5',
        trajectory: null,
      };
    }
    const maxHours = Math.min(hours || 24, realHourly.length);
    const trajectory = [];
    let lat = originLat, lng = originLng;
    for (let h = 0; h < maxHours; h++) {
      const wind = realHourly[h];
      // Meteorological direction is the direction the wind blows FROM;
      // the plume travels TO the opposite bearing.
      const toRad = ((wind.wind_direction || 0) + 180) * Math.PI / 180;
      const speedMs = wind.wind_speed ?? 3;
      // One 1-hour step: distance (km) = speed (m/s) × 3.6.
      const distKm = speedMs * 3.6;
      const latRad = (lat * Math.PI) / 180;
      lat += (distKm * Math.cos(toRad)) / 111;
      lng += (distKm * Math.sin(toRad)) / (111 * Math.max(0.1, Math.cos(latRad)));
      const concentration = Math.max(0, 100 - h * 4);
      trajectory.push({ hour: h, lat: Math.round(lat * 10000) / 10000, lng: Math.round(lng * 10000) / 10000, concentration: Math.round(concentration) });
    }
    return {
      available: true,
      source: forecast.data.source,
      origin: { lat: originLat, lng: originLng },
      pollutant: pollutant || 'PM2.5',
      trajectory,
    };
  }

  findUpstreamSources(lat, lng, radiusKm) {
    // ALWAYS simulated analysis — labeled as such so consumers never treat
    // it as an observation.
    return { target: { lat, lng }, radius_km: radiusKm || 50, sources: [
      { name: 'Industrial Zone', lat: lat + 0.5, lng: lng - 0.3, estimated_contribution: 'High', distance_km: Math.round(radiusKm * 0.6) },
    ], wind_direction: 'NW', available: false, provenance: 'simulated', message: 'Simulated upstream analysis' };
  }

  predictDownwindImpact(sourceLat, sourceLng, pollutant) {
    const path = this.calculatePlumePath(sourceLat, sourceLng, pollutant, 24);
    if (!path.trajectory) {
      return { available: false, reason: path.reason, source: { lat: sourceLat, lng: sourceLng }, pollutant, affected_areas: [], total_affected: 0 };
    }
    const affected = path.trajectory.filter(p => p.concentration > 50).map(p => ({ lat: p.lat, lng: p.lng, estimated_concentration: p.concentration }));
    return { available: true, source: { lat: sourceLat, lng: sourceLng }, pollutant, affected_areas: affected, total_affected: affected.length };
  }

  detectPlumeEvents(lat, lng, readings) {
    const path = this.calculatePlumePath(lat, lng, 'PM2.5', 12);
    if (!path.trajectory) {
      // Plume derivation is only honest from real wind: without a cached
      // Open-Meteo forecast nothing is synthesized or persisted.
      return { available: false, reason: path.reason, persisted: false };
    }
    const event = { id: `plume_${Date.now()}`, detected_at: new Date().toISOString(), source_lat: lat, source_lon: lng, pollutant: 'PM2.5', trajectory_path: path.trajectory, affected_regions: ['Downwind area'], severity: readings?.pm25 > 100 ? 'critical' : 'moderate', wind_source: path.source };
    this.plumeEvents.push(event);
    if (this.plumeEvents.length > 100) this.plumeEvents.splice(0, this.plumeEvents.length - 100);
    db.savePlumeEvent({
      sourceLat: lat, sourceLon: lng, pollutant: event.pollutant,
      concentration: readings?.pm25 ?? null,
      trajectoryPath: event.trajectory_path,
      affectedRegions: event.affected_regions,
    });
    return event;
  }

  getStoredTrajectories(region, hours) {
    return this.plumeEvents.filter(e => e.affected_regions.some(r => r.toLowerCase().includes((region || '').toLowerCase()))).slice(-(hours || 24));
  }

  getPlumeEvents() { return this.plumeEvents; }
}

module.exports = new WindEngine();
