/**
 * Predictions page — demo-mode sample-dataset flow.
 *
 * Demo sessions train the regular forecast on the isolated demo_readings
 * sample data (F-05): EHI is derived client-side from the labeled simulated
 * readings, the real-device EHI-history fetch is skipped, and the page is
 * labeled "Simulated sample data". When no sample dataset can be loaded or
 * seeded, the honest empty state is shown instead.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import Predictions from '../pages/Predictions';

const mockT = (key: string, fallback?: string, params?: any) => {
  let out = fallback || key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      out = out.replace(`{${k}}`, String(v));
    }
  }
  return out;
};

let mockUser: any = { id: 'demo-user', name: 'Demo User', role: 'supervisor', demo: true };

vi.mock('react-router', () => ({
  useNavigate: () => () => {},
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
  BrowserRouter: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('../lib/i18n', () => ({
  useI18n: () => ({ t: mockT, locale: 'en' as const, setLocale: () => {}, dir: 'ltr' as const }),
}));

vi.mock('../lib/data-provider', () => ({
  useData: () => ({
    data: { physical: {}, virtualSensors: [], ehi: -1 },
    isLive: false,
    hasRealData: false,
    mqttConnected: false,
  }),
}));

vi.mock('../lib/device-context', () => ({
  useDevice: () => ({ selectedDevice: null, connectedDevices: [] }),
}));

vi.mock('../lib/auth-context', () => ({
  useAuth: () => ({ user: mockUser, isAuthenticated: true }),
}));

vi.mock('../components/charts', () => ({
  ChartGrid: () => null,
  ChartTooltip: () => null,
  CHART_CURSOR: {},
  CHART_TICK: {},
  ChartAreaGradient: () => null,
}));

vi.mock('../components/Toast', () => ({
  showToast: vi.fn(),
  useToast: () => ({ toast: vi.fn() }),
}));

function demoReading(i: number) {
  const seed = i % 10;
  return {
    id: i + 1,
    device_id: seed % 2 === 0 ? 'ESP32-Cairo-001' : 'NodeMCU-Delta-02',
    timestamp: 1759480000000 - i * 5000,
    sensors: {
      pm25: 15 + seed * 1.5,
      ph: 7 + seed * 0.05,
      tds: 160 + seed * 8,
      dO: 6.5 + seed * 0.05,
      tmp: 24 + seed * 0.6,
      hum: 48 + seed * 1.2,
      co2: 420 + seed * 25,
    },
    provenance: 'simulated',
    source: 'seed-demo',
    created_at: `2026-10-03T07:28:${String(40 + i).padStart(2, '0')}.000Z`,
  };
}

const apiMocks = vi.hoisted(() => ({
  getEHIHistory: vi.fn(),
  getDeviceCalibration: vi.fn(),
  getDeviceReadings: vi.fn(),
  pernForecast: vi.fn(),
  getDemoReadings: vi.fn(),
  seedDemoData: vi.fn(),
}));

vi.mock('../lib/api-client', () => ({
  apiClient: apiMocks,
}));

describe('Predictions — demo sample dataset', () => {
  beforeEach(() => {
    mockUser = { id: 'demo-user', name: 'Demo User', role: 'supervisor', demo: true };
    apiMocks.getEHIHistory.mockResolvedValue([]);
    apiMocks.getDeviceCalibration.mockResolvedValue(null);
    apiMocks.getDeviceReadings.mockResolvedValue([]);
    apiMocks.pernForecast.mockResolvedValue(null);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('trains the forecast on the isolated sample dataset and labels it as simulated', async () => {
    // Backend returns newest-first (ORDER BY created_at DESC)
    apiMocks.getDemoReadings.mockResolvedValue(
      Array.from({ length: 20 }, (_, i) => demoReading(19 - i))
    );
    apiMocks.seedDemoData.mockResolvedValue({ success: true });

    render(<Predictions />);

    expect(await screen.findByText('Simulated sample data')).toBeInTheDocument();
    expect(await screen.findByText('Trained on the isolated demo_readings sample dataset — no real device data is used or fabricated.')).toBeInTheDocument();
    expect(await screen.findByText('24 Hours')).toBeInTheDocument();
    expect(screen.getByText('48 Hours')).toBeInTheDocument();
    expect(screen.getByText('7 Days')).toBeInTheDocument();
    expect(screen.getByText('30 Days')).toBeInTheDocument();
    expect(apiMocks.getEHIHistory).not.toHaveBeenCalled();
    expect(apiMocks.seedDemoData).not.toHaveBeenCalled();
  });

  it('seeds once and recovers when the sample dataset is empty', async () => {
    apiMocks.getDemoReadings
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(Array.from({ length: 20 }, (_, i) => demoReading(19 - i)));

    render(<Predictions />);

    expect(await screen.findByText('Simulated sample data')).toBeInTheDocument();
    expect(apiMocks.seedDemoData).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('24 Hours')).toBeInTheDocument();
  });

  it('shows the honest empty state when no sample dataset is available', async () => {
    apiMocks.getDemoReadings.mockResolvedValue([]);
    apiMocks.seedDemoData.mockResolvedValue({ success: true });

    render(<Predictions />);

    expect(await screen.findByText('Demo sample dataset is unavailable right now (POST /api/seed/demo failed). Real EHI predictions are never fabricated — power a device in Live Mode or retry demo later.')).toBeInTheDocument();
    expect(screen.queryByText('24 Hours')).not.toBeInTheDocument();
  });

  it('skips the demo dataset for non-demo users (real-device flow unchanged)', async () => {
    mockUser = { id: 'u1', name: 'Test', email: 'test@test.com', role: 'supervisor' };
    apiMocks.getEHIHistory.mockResolvedValue(
      Array.from({ length: 8 }, (_, i) => ({ ehi: 50 + Math.round(Math.sin(i) * 10), category: 'Good', recordedAt: `2026-10-20T00:0${i}:00.000Z` }))
    );

    render(<Predictions />);

    expect(apiMocks.getDemoReadings).not.toHaveBeenCalled();
    expect(await screen.findByText('24 Hours')).toBeInTheDocument();
    expect(screen.queryByText('Simulated sample data')).not.toBeInTheDocument();
  });
});
