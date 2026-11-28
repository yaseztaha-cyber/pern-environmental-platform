import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockT = (key: string, fallback?: string) => fallback || key;

vi.mock('../lib/i18n', () => ({
  useI18n: () => ({ t: mockT, locale: 'en' as const, setLocale: () => {}, dir: 'ltr' as const }),
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: any) => <div data-testid="leaflet-map">{children}</div>,
  TileLayer: () => null,
  useMap: () => ({ addLayer: vi.fn(), removeLayer: vi.fn(), remove: vi.fn() }),
}));

vi.mock('leaflet', () => {
  const layer = () => ({ addTo: vi.fn().mockReturnThis(), remove: vi.fn() });
  const L: any = {
    Icon: { Default: { prototype: {}, mergeOptions: vi.fn() } },
    layerGroup: vi.fn(layer),
    circle: vi.fn(layer),
    polyline: vi.fn(layer),
    circleMarker: vi.fn(layer),
    marker: vi.fn(() => ({ bindPopup: vi.fn() })),
    markerClusterGroup: vi.fn(() => ({ addLayer: vi.fn() })),
    divIcon: vi.fn(() => ({})),
    point: vi.fn((x: number, y: number) => ({ x, y })),
  };
  return { default: L, ...L };
});

vi.mock('leaflet.markercluster', () => ({}));

vi.mock('../lib/api-client', () => ({
  apiClient: { getDevices: vi.fn() },
}));

vi.mock('../lib/sensor-community-service', () => ({
  fetchSensorCommunityData: vi.fn(),
}));

vi.mock('../lib/openaq-service', () => ({
  fetchOpenAQData: vi.fn(),
}));

import { apiClient } from '../lib/api-client';
import { fetchSensorCommunityData } from '../lib/sensor-community-service';
import { fetchOpenAQData } from '../lib/openaq-service';
import GlobalSensorMap from '../components/GlobalSensorMap';

const DEVICE = { id: 'd1', name: 'Roof Unit', location_lat: 30.1, location_lng: 31.2, pm25: 22 };

describe('GlobalSensorMap provenance badges (F-18)', () => {
  beforeEach(() => {
    vi.mocked(apiClient.getDevices).mockResolvedValue([]);
    vi.mocked(fetchSensorCommunityData).mockResolvedValue([]);
    vi.mocked(fetchOpenAQData).mockResolvedValue(null);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline (hermetic test)')));
  });

  it('labels own-device averages as Measured provenance', async () => {
    vi.mocked(apiClient.getDevices).mockResolvedValue([DEVICE] as any);
    render(<GlobalSensorMap />);
    expect(await screen.findByText('Measured · Own Devices')).toBeTruthy();
    expect(screen.queryByText(/External observation/)).toBeNull();
  });

  it('labels external-source averages as External observation provenance', async () => {
    vi.mocked(fetchOpenAQData).mockResolvedValue({ pm25: 25, no2: 3, timestamp: '2026-01-01T00:00:00Z' } as any);
    render(<GlobalSensorMap />);
    expect(await screen.findByText('External observation · Sensor.Community + OpenAQ')).toBeTruthy();
    expect(screen.queryByText(/Measured/)).toBeNull();
  });

  it('shows both provenance badges when device and external sources are mixed', async () => {
    vi.mocked(apiClient.getDevices).mockResolvedValue([DEVICE] as any);
    vi.mocked(fetchOpenAQData).mockResolvedValue({ pm25: 25, no2: 3, timestamp: '2026-01-01T00:00:00Z' } as any);
    render(<GlobalSensorMap />);
    expect(await screen.findByText('Measured · Own Devices')).toBeTruthy();
    expect(await screen.findByText('External observation · Sensor.Community + OpenAQ')).toBeTruthy();
  });

  it('renders no provenance claim when there is no data at all', async () => {
    render(<GlobalSensorMap />);
    expect(await screen.findByTestId('leaflet-map')).toBeTruthy();
    expect(screen.queryByText('Averages combine:')).toBeNull();
  });
});
