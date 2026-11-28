import { useState, useEffect, useMemo } from 'react';
import { useData } from '../lib/data-provider';
import { apiClient } from '../lib/api-client';
import { useI18n } from '../lib/i18n';
import { PageHeader, Card, Btn, SectionTitle, LoadingState, EmptyState, fmt } from '../components/ui';
import { Droplets, Wind as WindIcon, CloudRain, Sun, MapPin, Gauge } from 'lucide-react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer
} from 'recharts';
import { ChartGrid, ChartTooltip, CHART_TICK, CHART_CURSOR } from '../components/charts';
import { epaAQIMulti, aqiCategory } from '../lib/epa-standards';
import type { WeatherData as WD } from '../lib/types';

interface WeatherData extends WD {}
interface WindPoint { speed: number; direction: number; time: string; }

const WMO_CODES: Record<number, { label: string; icon: string }> = {
  0: { label: 'Clear sky', icon: '☀️' },
  1: { label: 'Mainly clear', icon: '🌤' },
  2: { label: 'Partly cloudy', icon: '⛅' },
  3: { label: 'Overcast', icon: '☁️' },
  45: { label: 'Fog', icon: '🌫' },
  48: { label: 'Rime fog', icon: '🌫' },
  51: { label: 'Light drizzle', icon: '🌦' },
  53: { label: 'Moderate drizzle', icon: '🌦' },
  55: { label: 'Dense drizzle', icon: '🌧' },
  61: { label: 'Slight rain', icon: '🌧' },
  63: { label: 'Moderate rain', icon: '🌧' },
  65: { label: 'Heavy rain', icon: '🌧' },
  80: { label: 'Slight showers', icon: '🌦' },
  81: { label: 'Moderate showers', icon: '🌧' },
  82: { label: 'Violent showers', icon: '⛈' },
  95: { label: 'Thunderstorm', icon: '⛈' },
  96: { label: 'Thunderstorm with hail', icon: '⛈' },
  99: { label: 'Thunderstorm with heavy hail', icon: '⛈' },
};

function getWindDir(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

const AQI_LABEL_KEYS: Record<string, string> = {
  'Good': 'weather.aqi.good',
  'Moderate': 'weather.aqi.moderate',
  'Unhealthy (SG)': 'weather.aqi.unhealthySg',
  'Unhealthy': 'weather.aqi.unhealthy',
  'Very Unhealthy': 'weather.aqi.veryUnhealthy',
  'Hazardous': 'weather.aqi.hazardous',
};

const CITIES = [
  { name: 'Cairo', lat: 30.0444, lon: 31.2357 },
  { name: 'Giza', lat: 30.0131, lon: 31.2089 },
  { name: 'Alexandria', lat: 31.2001, lon: 29.9187 },
  { name: 'Luxor', lat: 25.6872, lon: 32.6396 },
  { name: 'Aswan', lat: 24.0889, lon: 32.8998 },
  { name: 'Port Said', lat: 31.2653, lon: 32.3019 },
  { name: 'Ismailia', lat: 30.5965, lon: 32.2715 },
  { name: 'Mansoura', lat: 31.0409, lon: 31.3785 },
];

export default function WeatherPage() {
  const { t } = useI18n();
  const { data } = useData();
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [city, setCity] = useState(CITIES[0]);
  const [windForecast, setWindForecast] = useState<WindPoint[]>([]);

  const fetchWeather = async (c: typeof CITIES[0]) => {
    setLoading(true);
    setError(null);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,wind_speed_10m&timezone=Africa/Cairo&forecast_days=2`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(t('weather.apiUnavailable', 'Weather API unavailable'));
      const json = await res.json();

      const hourlyCount = 24;
      const hourly = {
        time: json.hourly.time.slice(0, hourlyCount).map((t: string) => {
          const d = new Date(t);
          return `${d.getHours().toString().padStart(2, '0')}:00`;
        }),
        temperature: json.hourly.temperature_2m.slice(0, hourlyCount),
        humidity: json.hourly.relative_humidity_2m.slice(0, hourlyCount),
        precipitationProbability: json.hourly.precipitation_probability.slice(0, hourlyCount),
        windSpeed: json.hourly.wind_speed_10m.slice(0, hourlyCount),
      };

      setWeather({
        current: {
          temperature: json.current.temperature_2m,
          humidity: json.current.relative_humidity_2m,
          windSpeed: json.current.wind_speed_10m,
          windDirection: json.current.wind_direction_10m,
          weatherCode: json.current.weather_code,
          apparentTemperature: json.current.apparent_temperature,
          precipitation: json.current.precipitation,
        },
        hourly,
        location: { name: c.name, lat: c.lat, lon: c.lon },
      });
    } catch (err: any) {
      setError(err.message || t('weather.fetchFailed', 'Failed to fetch weather data'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchWeather(city); }, [city]);

  useEffect(() => {
    apiClient.get('/v3/wind/forecast').then((r: any) => {
      // Only verified open-meteo forecast rows may be shown; simulated
      // fallback data is never presented as a forecast.
      if (r && r.source === 'open-meteo' && Array.isArray(r.hourly)) {
        setWindForecast(r.hourly
          .filter((w: any) => Number.isFinite(Number(w.wind_speed)))
          .map((w: any) => ({ speed: Number(w.wind_speed), direction: Number(w.wind_direction) || 0, time: w.time || '' })));
      }
    }).catch(() => {});
  }, []);

  const aqi = useMemo<number | null>(() => {
    const p = data.physical;
    // AQI is null with zero pollutant inputs — shown as "—", never a fake 0.
    if (!['pm25', 'pm10', 'no2', 'o3', 'so2', 'co'].some(k => p[k] !== undefined)) return null;
    // CO arrives ppb-canonical (lib/units.ts) and the EPA CO table is ppm.
    return epaAQIMulti({
      pm25: p.pm25, pm10: p.pm10, no2: p.no2, o3: p.o3, so2: p.so2,
      co: p.co != null ? p.co / 1000 : undefined,
    });
  }, [data.physical]);
  const aqiCat = useMemo(() => (aqi != null ? aqiCategory(aqi) : null), [aqi]);

  const wmo = weather ? WMO_CODES[weather.current.weatherCode] || { label: t('weather.wmo.unknown', 'Unknown'), icon: '❓' } : null;

  // Correlation with sensor data
  const sensorHumidity = data.physical.hum;
  const weatherHumidity = weather?.current.humidity;
  const humidityDelta = sensorHumidity != null && weatherHumidity != null
    ? Math.round(sensorHumidity - weatherHumidity)
    : null;

  return (
    <div className="max-w-[1200px] mx-auto">
      <PageHeader
        title={t('weather.title', 'Weather Integration')}
        subtitle={t('weather.subtitle', 'Real-time conditions from Open-Meteo • Correlated with your sensors')}
        right={
          <Btn variant="ghost" size="sm" className="gap-2">
            <MapPin size={14} className="text-[var(--text-disabled)]" />
            <select
              value={city.name}
              onChange={e => setCity(CITIES.find(c => c.name === e.target.value) || CITIES[0])}
              className="bg-transparent text-xs cursor-pointer outline-none"
            >
              {CITIES.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
            </select>
          </Btn>
        }
      />

      {loading ? (
        <LoadingState label={t('weather.loading', 'Fetching weather data…')} />
      ) : error ? (
        <EmptyState title={t('weather.unavailable', 'Weather unavailable')} message={error} />
      ) : weather ? (
        <>
          {/* Current conditions hero */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6 grid-entrance">
            {/* Main temp */}
            <div className="md:col-span-1 panel-glow p-6 flex flex-col justify-between">
              <div>
                <div className="text-5xl font-bold tracking-tighter">{fmt(weather.current.temperature)}°</div>
                <div className="text-sm text-[var(--text-secondary)] mt-1">{wmo?.icon} {wmo ? t(`weather.wmo.${weather.current.weatherCode}`, wmo.label) : ''}</div>
                <div className="text-xs text-[var(--text-tertiary)] mt-0.5">{t('weather.feelsLike', 'Feels like {temp}°C', { temp: fmt(weather.current.apparentTemperature) })}</div>
              </div>
              <div className="text-xs text-[var(--text-disabled)] mt-4">{t('weather.location', '{city}, Egypt', { city: weather.location.name })}</div>
            </div>

            {/* Details */}
            <div className="md:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { icon: Droplets, label: t('weather.humidity', 'Humidity'), value: `${fmt(weather.current.humidity)}%`, color: 'text-[var(--cyan)]' },
                { icon: WindIcon, label: t('weather.wind', 'Wind'), value: `${fmt(weather.current.windSpeed)} km/h`, color: 'text-[var(--cyan)]', sub: getWindDir(weather.current.windDirection) },
                { icon: CloudRain, label: t('weather.precipitation', 'Precipitation'), value: `${fmt(weather.current.precipitation)} mm`, color: 'text-[var(--indigo)]' },
                { icon: Sun, label: t('weather.uvIndex', 'UV Index'), value: '—', color: 'text-[var(--amber)]' },
              ].map(({ icon: Icon, label, value, color, sub }) => (
                <div key={label} className="glass rounded-[var(--radius-md)] p-4">
                  <Icon size={16} className={color} />
                  <div className="text-[10px] text-[var(--text-disabled)] uppercase tracking-wider mt-2">{label}</div>
                  <div className="text-xl font-bold mt-0.5">{value}</div>
                  {sub && <div className="text-xs text-[var(--text-tertiary)]">{sub}</div>}
                </div>
              ))}
            </div>
          </div>

          {/* Sensor correlation */}
          {humidityDelta !== null && (
            <Card className="mb-6">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-[var(--radius-xs)] bg-[var(--cyan-dim)] flex items-center justify-center">
                  <Droplets size={14} className="text-[var(--cyan)]" />
                </div>
                <div>
                  <div className="text-sm font-medium">{t('weather.indoorVsOutdoor', 'Indoor vs Outdoor Humidity')}</div>
                  <div className="text-xs text-[var(--text-tertiary)]">
                    {t('weather.sensorReads', 'Your sensor reads ')}<span className="text-[var(--emerald)] font-mono">{fmt(sensorHumidity)}%</span>{t('weather.vsOutdoor', ' vs outdoor ')}<span className="font-mono">{fmt(weatherHumidity)}%</span>
                    {Math.abs(humidityDelta) > 10
                      ? <> — <span className="text-[var(--amber)]">{t('weather.significantDifference', 'significant difference ({delta}%)', { delta: `${humidityDelta > 0 ? '+' : ''}${humidityDelta}` })}</span></>
                      : ` — ${t('weather.consistent', 'consistent')}`}
                  </div>
                </div>
              </div>
            </Card>
          )}

          {/* Hourly forecast chart */}
          <Card className="mb-6">
            <SectionTitle>{t('weather.hourlyForecast', '24-Hour Forecast')}</SectionTitle>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={weather.hourly.time.map((t, i) => ({
                  time: t,
                  temp: weather.hourly.temperature[i],
                  humidity: weather.hourly.humidity[i],
                  precip: weather.hourly.precipitationProbability[i],
                }))}>
                  <ChartGrid />
                  <XAxis dataKey="time" tick={CHART_TICK} axisLine={false} tickLine={false} interval={3} />
                  <YAxis yAxisId="temp" tick={CHART_TICK} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
                  <YAxis yAxisId="humidity" orientation="right" tick={CHART_TICK} axisLine={false} tickLine={false} domain={[0, 100]} />
                  <Tooltip content={<ChartTooltip />} cursor={CHART_CURSOR} />
                  <Line yAxisId="temp" type="monotone" dataKey="temp" stroke="var(--emerald)" strokeWidth={2} dot={false} name={t('weather.chart.temp', 'Temp (°C)')} />
                  <Line yAxisId="humidity" type="monotone" dataKey="humidity" stroke="var(--cyan)" strokeWidth={2} dot={false} name={t('weather.chart.humidity', 'Humidity (%)')} />
                  <Line yAxisId="humidity" type="monotone" dataKey="precip" stroke="var(--indigo)" strokeWidth={1.5} dot={false} strokeDasharray="4 4" name={t('weather.chart.rainProb', 'Rain prob (%)')} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Wind Forecast from PERN Engine */}
          {windForecast.length > 0 && (
            <Card className="mb-6">
              <SectionTitle><span className="flex items-center gap-2"><WindIcon size={16} className="text-[var(--amber)]" />{t('weather.windForecast', 'Wind Forecast (PERN v3)')}</span></SectionTitle>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={windForecast.map(w => ({ ...w, label: w.time ? new Date(w.time).getHours().toString().padStart(2,'0')+':00' : '' }))}>
                    <ChartGrid />
                    <XAxis dataKey="label" tick={CHART_TICK} axisLine={false} tickLine={false} />
                    <YAxis tick={CHART_TICK} axisLine={false} tickLine={false} label={{ value: 'm/s', angle: -90, position: 'insideLeft', style: { fontSize: 10, fill: 'var(--text-tertiary)' }}} />
                    <Tooltip content={<ChartTooltip />} cursor={CHART_CURSOR} />
                    <Bar dataKey="speed" fill="var(--amber)" radius={[3, 3, 0, 0]} name={t('weather.chart.speed', 'Speed (m/s)')} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 text-xs text-[var(--text-tertiary)]">
                {t('weather.avgDirection', 'Avg direction: {dir}', { dir: getWindDir(windForecast.reduce((s, w) => s + w.direction, 0) / windForecast.length) })}
              </div>
            </Card>
          )}

          {/* AQI vs Weather correlation */}
          <Card className="mb-6">
            <SectionTitle><span className="flex items-center gap-2"><Gauge size={16} className="text-[var(--violet)]" />{t('weather.aqiCorrelation', 'AQI & Weather Correlation')}</span></SectionTitle>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-3 bg-[var(--bg-tertiary)] rounded-lg">
                <div className="text-[10px] text-[var(--text-tertiary)] uppercase">{t('weather.epaAqi', 'EPA AQI')}</div>
                <div className="text-xl font-bold mt-1" style={{ color: aqiCat != null ? aqiCat.color : 'var(--text-disabled)' }}>{aqi != null ? aqi : '—'}</div>
                <div className="text-[10px] text-[var(--text-tertiary)]">{aqiCat ? t(AQI_LABEL_KEYS[aqiCat.label] ?? '', aqiCat.label) : t('weather.aqi.acquiring', 'Acquiring sensor data…')}</div>
              </div>
              <div className="p-3 bg-[var(--bg-tertiary)] rounded-lg">
                <div className="text-[10px] text-[var(--text-tertiary)] uppercase">{t('weather.windEffect', 'Wind Effect')}</div>
                <div className="text-xl font-bold mt-1 text-[var(--amber)]">
                  {weather.current.windSpeed > 15 ? t('weather.windEffect.dispersing', 'Dispersing') : weather.current.windSpeed > 5 ? t('weather.windEffect.moderate', 'Moderate') : t('weather.windEffect.stagnant', 'Stagnant')}
                </div>
                <div className="text-[10px] text-[var(--text-tertiary)]">{weather.current.windSpeed} km/h</div>
              </div>
              <div className="p-3 bg-[var(--bg-tertiary)] rounded-lg">
                <div className="text-[10px] text-[var(--text-tertiary)] uppercase">{t('weather.tempImpact', 'Temp Impact')}</div>
                <div className="text-xl font-bold mt-1 text-[var(--rose)]">
                  {weather.current.temperature > 35 ? t('weather.tempImpact.highRisk', 'High risk') : weather.current.temperature > 25 ? t('weather.tempImpact.elevated', 'Elevated') : t('weather.tempImpact.normal', 'Normal')}
                </div>
                <div className="text-[10px] text-[var(--text-tertiary)]">{weather.current.temperature}°C</div>
              </div>
              <div className="p-3 bg-[var(--bg-tertiary)] rounded-lg">
                <div className="text-[10px] text-[var(--text-tertiary)] uppercase">{t('weather.humidity', 'Humidity')}</div>
                <div className="text-xl font-bold mt-1 text-[var(--cyan)]">
                  {weather.current.humidity > 70 ? t('weather.humidity.damp', 'Damp') : weather.current.humidity > 40 ? t('weather.humidity.comfortable', 'Comfortable') : t('weather.humidity.dry', 'Dry')}
                </div>
                <div className="text-[10px] text-[var(--text-tertiary)]">{weather.current.humidity}%</div>
              </div>
            </div>
          </Card>

          {/* Environmental insight */}
          <Card>
            <SectionTitle>{t('weather.environmentalAnalysis', 'Environmental Analysis')}</SectionTitle>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {weather.current.temperature > 35
                ? t('weather.analysis.highTemp', 'High outdoor temperature detected. Elevated PM2.5 and ozone levels are common in these conditions. Monitor air quality closely.')
                : weather.current.humidity > 80
                  ? t('weather.analysis.highHumidity', 'High humidity may affect water quality sensors. pH and dissolved oxygen readings can be influenced by atmospheric moisture.')
                  : weather.current.windSpeed > 30
                    ? t('weather.analysis.strongWind', 'Strong winds can disperse airborne pollutants but may also carry dust and particulate matter from surrounding areas.')
                    : t('weather.analysis.moderate', 'Current weather conditions are moderate. No significant environmental impact expected from weather patterns.')}
            </p>
          </Card>
        </>
      ) : null}
    </div>
  );
}
