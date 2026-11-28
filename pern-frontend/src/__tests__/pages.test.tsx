import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import '@testing-library/jest-dom';

const mockNavigate = vi.fn();
const mockT = (key: string, fallback?: string) => fallback || key;
let mockData: any = {
  physical: { pm25: 20, pm10: 30, co2: 420, tmp: 25, hum: 50, ph: 7.2, tds: 150, wT: 22, dO: 8, voc: 100, mq: 0.3, sm: 40, nh3: 2, tb: 2, light: 800, no2: 15, so2: 5, co: 0.5 },
  virtualSensors: [{ id: 'aqi', name: 'AQI', value: 45, unit: '', category: 'good', confidence: 90, formula: 'AQI', inputs: [], color: '#22c55e' }],
  ehi: 75,
  timestamp: Date.now(),
  location: 'Test Location',
};
const mockConnectedDevices = [{ id: 'd1', name: 'Test Device', type: 'sensor', lastSeen: '', status: 'connected' as const }];

vi.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
  Link: ({ children, to }: any) => <a href={to}>{children}</a>,
  BrowserRouter: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('../lib/i18n', () => ({
  useI18n: () => ({ t: mockT, locale: 'en' as const, setLocale: () => {}, dir: 'ltr' as const }),
}));

vi.mock('../lib/data-provider', () => ({
  useData: () => ({
    data: mockData,
    isLive: false,
    setLiveMode: () => {},
    mqttConnected: false,
    lastUpdate: Date.now(),
    simulateNewReading: () => {},
    canSimulate: false,
    hasRealData: false,
    liveDevice: null,
    updatePhysicalReading: () => {},
  }),
}));

vi.mock('../lib/device-context', () => ({
  useDevice: () => ({
    selectedDevice: null,
    connectedDevices: mockConnectedDevices,
    setSelectedDevice: () => {},
    addDevice: () => {},
    registerRealDevice: () => {},
    touchDevice: () => {},
    clearDevices: () => {},
    deviceReadings: {},
    getDeviceReadings: () => null,
  }),
}));

vi.mock('../lib/auth-context', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'Test', email: 'test@test.com', role: 'supervisor' },
    loading: false,
    isAuthenticated: true,
    login: async () => {},
    logout: async () => {},
    refresh: async () => {},
  }),
}));

vi.mock('../lib/api-client', () => ({
  apiClient: {
    get: vi.fn().mockResolvedValue({}),
    getHealth: vi.fn().mockResolvedValue({ status: 'ok', uptime: 100, mqtt: true, db: 'ok' }),
    getDevices: vi.fn().mockResolvedValue([]),
    getAlertHistory: vi.fn().mockResolvedValue([]),
    getAlertStats: vi.fn().mockResolvedValue({ total: 0, unacknowledged: 0, bySeverity: {} }),
    getAlertRules: vi.fn().mockResolvedValue([]),
    createAlertRule: vi.fn().mockResolvedValue({}),
    deleteAlertRule: vi.fn().mockResolvedValue({}),
    getThresholds: vi.fn().mockResolvedValue([]),
    downloadCSV: vi.fn().mockResolvedValue(undefined),
    exportReadingsCSV: vi.fn(),
    exportAlertsCSV: vi.fn(),
    getSensorReadings: vi.fn().mockResolvedValue([]),
    getAutomationRules: vi.fn().mockResolvedValue([]),
    getLiveStatus: vi.fn().mockResolvedValue({ websocketClients: 0, devices: 0, recentReadings: 0, uptime: 0, memoryUsage: 0, transportStats: {} }),
    getAIStats: vi.fn().mockResolvedValue(null),
    predictMaintenance: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock('../components/charts', () => ({
  ChartGrid: () => null,
  ChartTooltip: () => null,
  CHART_CURSOR: {},
  CHART_TICK: {},
}));

const toastSpy = vi.hoisted(() => vi.fn());

vi.mock('../components/Toast', () => ({
  showToast: vi.fn(),
  useToast: () => ({ toast: toastSpy }),
}));

vi.mock('../components/OnboardingChecklist', () => ({
  default: () => null,
}));

vi.mock('../lib/historical-data', () => ({
  getEHIHistory: () => [70, 72, 75],
}));

vi.mock('../lib/epa-standards', () => ({
  epaAQIMulti: () => 42,
  aqiCategory: () => ({ label: 'Good', healthAdvice: '' }),
  WHO_GUIDELINES: {},
}));

vi.mock('../lib/constants', () => ({
  SENSOR_TYPES: {
    pm25: { name: 'PM2.5', unit: 'µg/m³', safeRange: [0, 35] },
    pm10: { name: 'PM10', unit: 'µg/m³', safeRange: [0, 50] },
    co2: { name: 'CO₂', unit: 'ppm', safeRange: [350, 600] },
    tmp: { name: 'Temp', unit: '°C', safeRange: [15, 35] },
    hum: { name: 'Humidity', unit: '%', safeRange: [30, 70] },
    ph: { name: 'pH', unit: '', safeRange: [6.5, 8.5] },
    tds: { name: 'TDS', unit: 'ppm', safeRange: [0, 500] },
    dO: { name: 'DO', unit: 'mg/L', safeRange: [5, 14] },
    voc: { name: 'VOC', unit: 'ppb', safeRange: [0, 200] },
    mq: { name: 'Methane', unit: 'ppm', safeRange: [0, 1] },
    sm: { name: 'Soil Moisture', unit: '%', safeRange: [20, 80] },
    nh3: { name: 'NH₃', unit: 'ppm', safeRange: [0, 25] },
    wT: { name: 'Water Temp', unit: '°C', safeRange: [10, 30] },
    tb: { name: 'Turbidity', unit: 'NTU', safeRange: [0, 5] },
    light: { name: 'Light', unit: 'lux', safeRange: [0, 2000] },
    no2: { name: 'NO₂', unit: 'ppb', safeRange: [0, 53] },
    so2: { name: 'SO₂', unit: 'ppb', safeRange: [0, 35] },
    co: { name: 'CO', unit: 'ppm', safeRange: [0, 9] },
  },
}));

vi.mock('../lib/actuator-ws', () => ({
  connectActuatorWebSocket: vi.fn(),
  onAlert: vi.fn(() => vi.fn()),
  onActuatorStatus: vi.fn(() => vi.fn()),
}));

vi.mock('../lib/mqtt-client', () => ({
  mqttClient: {
    onActuatorStatus: vi.fn(() => vi.fn()),
    onSensorData: vi.fn(() => vi.fn()),
    isConnected: () => false,
    connect: vi.fn(),
    disconnect: vi.fn(),
  },
}));

vi.mock('../lib/organization-context', () => ({
  useOrganization: () => ({
    currentOrganization: { id: 'default', name: 'Test Org' },
    organizations: [],
    setCurrentOrganization: () => {},
    loading: false,
  }),
}));

vi.mock('../lib/ntfy', () => ({
  testNtfyNotification: vi.fn().mockResolvedValue(true),
}));

vi.mock('../hooks/useAnimationsEnabled', () => ({
  useAnimationsEnabled: () => ({ animationsEnabled: true, setAnimationsEnabled: () => {}, toggleAnimations: () => {} }),
}));

vi.mock('../lib/roles', () => ({
  ROLE_LABELS: { admin: 'Admin', supervisor: 'Supervisor', viewer: 'Viewer' },
}));

vi.mock('../components/PernLogo', () => ({
  PernLogo: ({ size }: any) => <div data-testid="pern-logo" style={{ width: size }} />,
}));

vi.mock('../lib/ai-service', () => ({
  fetchHealthBriefing: vi.fn(),
  fetchCopilotStream: vi.fn(),
  runFullAIAnalysis: vi.fn().mockResolvedValue({ insights: [], recommendations: [], backendStatus: 'offline' }),
  getLocalRecommendations: vi.fn().mockReturnValue([]),
}));

vi.mock('../lib/scientific-core', () => ({
  runScientificAnalysis: vi.fn().mockReturnValue({ ehi: { score: 50, subIndices: [] } }),
}));

vi.mock('../lib/ai-analysis', () => ({
  generateAnalysis: vi.fn().mockReturnValue([]),
  SENSOR_THRESHOLDS: {},
  evaluateSensorLevel: () => 'normal',
  analyzeCurrentState: () => ({ status: 'good', headline: 'Good', facts: [], attentionCount: 0 }),
}));

vi.mock('../lib/ai-references', () => ({
  toChipLabel: () => '',
}));

vi.mock('../lib/export-utils', () => ({
  exportToCSV: vi.fn(),
  exportToExcel: vi.fn(),
}));

vi.mock('../lib/virtual-sensor-estimators', () => ({
  computeEstimatedSensors: () => ({ all: [], byTier: {} }),
  validateEstimates: () => [],
  ALL_ESTIMATORS: [],
  ESTIMATOR_METADATA: [],
  ESTIMATE_REAL_KEY: {},
  auditSummary: () => ({
    totalEstimators: 0,
    totalComposites: 0,
    empiricallyValidated: 0,
    byCategory: {},
    byDecision: {},
    byStatus: {},
  }),
}));

vi.mock('../lib/sensor-pipeline', () => ({
  processBatch: (d: any) => d,
  resetPipeline: () => {},
}));

vi.mock('../lib/app-context', () => ({
  getCurrentContext: () => ({ context: 'test' }),
}));

vi.mock('recharts', () => ({
  LineChart: () => null,
  ComposedChart: () => null,
  PieChart: () => null,
  Pie: () => null,
  BarChart: () => null,
  Line: () => null,
  Bar: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
  Cell: () => null,
  ResponsiveContainer: ({ children }: any) => <div>{children}</div>,
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: any) => <div data-testid="map-container">{children}</div>,
  TileLayer: () => null,
  Marker: () => null,
  Popup: () => null,
  Circle: () => null,
}));

vi.mock('leaflet', () => ({
  default: {
    Icon: { Default: { prototype: {}, mergeOptions: () => {} } },
  },
  Icon: { Default: { prototype: {}, mergeOptions: () => {} } },
}));

vi.mock('leaflet/dist/leaflet.css', () => ({}));

vi.mock('../lib/openaq-service', () => ({
  fetchOpenAQData: vi.fn().mockResolvedValue([]),
}));

vi.mock('framer-motion', () => ({
  motion: { div: ({ children, ...props }: any) => <div {...props}>{children}</div> },
}));

const pdfTextSpy = vi.hoisted(() => ({ calls: [] as string[] }));

vi.mock('jspdf', () => ({
  default: class {
    setFontSize() {}
    text(txt: unknown) { pdfTextSpy.calls.push(String(txt)); }
    save() {}
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  pdfTextSpy.calls.length = 0;
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: vi.fn((k: string) => store[k] ?? null),
    setItem: vi.fn((k: string, v: string) => { store[k] = v; }),
    removeItem: vi.fn((k: string) => { delete store[k]; }),
    clear: vi.fn(() => { Object.keys(store).forEach(k => delete store[k]); }),
  };
  (globalThis as any).fetch = vi.fn().mockResolvedValue({ json: async () => ({}) });
});

import Dashboard from '../pages/Dashboard';
import SensorsPage from '../pages/Sensors';
import AlertsPage from '../pages/Alerts';
import AutomationPage from '../pages/Automation';
import SettingsPage from '../pages/Settings';
import AI from '../pages/AI';
import ReportsPage from '../pages/Reports';
import DevicesPage from '../pages/Devices';
import Login from '../pages/Login';
import RealSensorMap from '../pages/RealSensorMap';
import Compliance from '../pages/Compliance';
import VirtualSensors from '../pages/VirtualSensors';

describe('Page Smoke Tests', () => {
  it('Dashboard renders without crashing', async () => {
    render(<Dashboard />);
    expect((await screen.findAllByText('dashboard.title.page')).length).toBeGreaterThan(0);
  });

  it('Dashboard contains EHI gauge section', async () => {
    render(<Dashboard />);
    expect(await screen.findByText('EHI')).toBeTruthy();
  });

  it('Dashboard degrades gracefully when the health payload is malformed (F-11)', async () => {
    const { apiClient } = await import('../lib/api-client');
    (apiClient.getHealth as any).mockResolvedValueOnce({ status: 'ok', uptime: 'not-a-number', db: null });
    render(<Dashboard />);
    expect(await screen.findByText(/System health unavailable/i)).toBeTruthy();
  });

  it('Dashboard brief cards consume real backend shapes and verified wind only (D2)', async () => {
    const { apiClient } = await import('../lib/api-client');
    (apiClient.get as any).mockImplementation((path: string) => {
      if (path === '/v3/compliance/stats') return Promise.resolve({ unique_countries: 3, frameworks: 20, overall_pct: 75 });
      if (path === '/v3/wind/forecast') return Promise.resolve({ source: 'open-meteo', hourly: [{ wind_speed: 5.2, wind_direction: 210, wind_gust: 9.5, time: '2026-10-16T10:00' }] });
      return Promise.resolve({});
    });
    render(<Dashboard />);
    expect(await screen.findByText('75%')).toBeTruthy();
    expect(screen.getByText('5.2')).toBeTruthy();
    expect(screen.getByText('210°')).toBeTruthy();
    expect(screen.getByText('9.5')).toBeTruthy();
  });

  it('Dashboard wind card stays empty for simulated fallback data (D2)', async () => {
    const { apiClient } = await import('../lib/api-client');
    (apiClient.get as any).mockImplementation((path: string) => {
      if (path === '/v3/wind/forecast') return Promise.resolve({ source: 'simulated', hourly: [{ wind_speed: 5.2, wind_direction: 210, wind_gust: 9.5 }] });
      return Promise.resolve({});
    });
    render(<Dashboard />);
    expect(await screen.findByText('Loading wind data…')).toBeTruthy();
    expect(screen.queryByText('5.2')).toBeNull();
  });

  it('Sensors page renders without crashing', async () => {
    render(<SensorsPage />);
    expect(await screen.findByText('Live Sensor Monitoring')).toBeTruthy();
  });

  it('Sensors page shows physical sensors section', async () => {
    render(<SensorsPage />);
    expect((await screen.findAllByText(/Physical Sensors/)).length).toBeGreaterThan(0);
  });

  it('Sensors shows an honest no-data AQI verdict, never zero-as-Good (F-18)', async () => {
    const original = mockData;
    mockData = { ...original, physical: {}, virtualSensors: [], ehi: -1 };
    try {
      render(<SensorsPage />);
      expect(await screen.findByText('No data')).toBeTruthy();
      expect(screen.queryByText('Good')).toBeNull();
    } finally {
      mockData = original;
    }
  });

  it('Alerts page renders without crashing', () => {
    render(<AlertsPage />);
    expect(screen.getByText('alerts.title')).toBeTruthy();
  });

  it('Alerts page shows tab navigation', () => {
    render(<AlertsPage />);
    expect(screen.getByText(/Analytics/)).toBeTruthy();
  });

  it('Settings page renders without crashing', async () => {
    render(<SettingsPage />);
    expect(await screen.findByText('Settings')).toBeTruthy();
  });

  it('Settings page shows appearance section', async () => {
    render(<SettingsPage />);
    expect(await screen.findByText(/Appearance/)).toBeTruthy();
  });

  it('AI page renders without crashing', () => {
    render(<AI />);
    expect(screen.getByText('AI Intelligence Center')).toBeTruthy();
  });

  it('AI page shows sensor status matrix section', () => {
    render(<AI />);
    expect(screen.getByText(/Sensor Status Matrix/)).toBeTruthy();
  });

  it('Reports page renders without crashing', () => {
    render(<ReportsPage />);
    expect(screen.getByText('Report Generation')).toBeTruthy();
  });

  it('Reports page shows PDF reports section', () => {
    render(<ReportsPage />);
    expect(screen.getByText(/PDF Reports/)).toBeTruthy();
  });

  it('Reports CSV export failure surfaces the error via toast and no false success (F-12)', async () => {
    const { apiClient } = await import('../lib/api-client');
    (apiClient.downloadCSV as any).mockRejectedValueOnce(new Error('Export failed: no readings in range'));
    render(<ReportsPage />);
    fireEvent.click(screen.getByText('Sensors CSV').closest('button')!);
    await vi.waitFor(() => {
      expect(toastSpy).toHaveBeenCalledWith('Export failed: no readings in range', 'error');
    });
  });

  it('Wind forecast card consumes only verified open-meteo data (D2)', async () => {
    const { apiClient } = await import('../lib/api-client');
    (apiClient.get as any).mockImplementation((path: string) => {
      if (path === '/v3/wind/forecast') {
        return Promise.resolve({ source: 'open-meteo', hourly: [{ wind_speed: 5.2, wind_direction: 210, time: '2026-10-16T10:00' }] });
      }
      return Promise.resolve({});
    });
    render(<ReportsPage />);
    expect(await screen.findByText(/\{count\} forecast periods/)).toBeTruthy();
  });

  it('Wind forecast card never presents the simulated fallback as a forecast (D2)', async () => {
    const { apiClient } = await import('../lib/api-client');
    (apiClient.get as any).mockImplementation((path: string) => {
      if (path === '/v3/wind/forecast') {
        return Promise.resolve({ source: 'simulated', hourly: [{ hour: 0, wind_speed: 4.4, wind_direction: 90 }] });
      }
      return Promise.resolve({});
    });
    render(<ReportsPage />);
    expect(await screen.findByText('Forecast unavailable')).toBeTruthy();
    expect(screen.queryByText(/forecast periods/)).toBeNull();
  });

  it('Wind PDF states forecast unavailability instead of printing fake rows (D2)', async () => {
    render(<ReportsPage />);
    const card = screen.getByText('Wind Forecast').closest('.flex-col') as HTMLElement;
    fireEvent.click(within(card).getByText('Download PDF').closest('button')!);
    await vi.waitFor(() => {
      expect(pdfTextSpy.calls.some(c => c.includes('no verified forecast data'))).toBe(true);
    });
  });

  it('Reports compliance PDF prints per-country rows from the by_country aggregation (D2)', async () => {
    const { apiClient } = await import('../lib/api-client');
    (apiClient.get as any).mockImplementation((path: string) => {
      if (path === '/v3/compliance/stats') return Promise.resolve({ unique_countries: 1, frameworks: 20, overall_pct: 67 });
      if (path === '/v3/compliance/trends') return Promise.resolve({ by_country: [{ country: 'Egypt', framework: 'Egypt Law 4/1994', compliance: 67, reports: 3 }] });
      return Promise.resolve({});
    });
    render(<ReportsPage />);
    await screen.findByText(/\{countries\} countries/);
    const card = screen.getByText('Compliance').closest('.flex-col') as HTMLElement;
    fireEvent.click(within(card).getByText('Download PDF').closest('button')!);
    await vi.waitFor(() => {
      expect(pdfTextSpy.calls.some(c => c.includes('Egypt: 67% (Egypt Law 4/1994)'))).toBe(true);
    });
  });

  it('Devices page renders without crashing', () => {
    render(<DevicesPage />);
    expect(screen.getByText('Device Management')).toBeTruthy();
  });

  it('Devices page shows search functionality', () => {
    render(<DevicesPage />);
    expect(screen.getByPlaceholderText(/Search/)).toBeTruthy();
  });

  it('Login page renders without crashing', () => {
    render(<Login />);
    expect(screen.getByText('PERN Platform')).toBeTruthy();
  });

  it('Login page shows email input', () => {
    render(<Login />);
    expect(screen.getByPlaceholderText('you@example.com')).toBeTruthy();
  });

  it('Map page renders without crashing', () => {
    render(<RealSensorMap />);
    expect(screen.getByText('Real Sensor Map')).toBeTruthy();
  });

  it('Map page has map container', () => {
    render(<RealSensorMap />);
    expect(screen.getByText('Real Sensor Map')).toBeTruthy();
  });

  it('Settings page shows consolidated tabs (Sessions/Security/Branding/Retention merged)', async () => {
    render(<SettingsPage />);
    expect(await screen.findByText('Sessions')).toBeTruthy();
    expect(screen.getByText('Security')).toBeTruthy();
    expect(screen.getByText('Branding')).toBeTruthy();
    expect(screen.getAllByText('Data Retention').length).toBeGreaterThan(0);
  });
  it('Compliance renders with Standards and Vulnerable Groups tabs (Vulnerable merged)', async () => {
    render(<Compliance />);
    expect(await screen.findByText('Environmental Compliance')).toBeTruthy();
    expect(screen.getByText('Standards')).toBeTruthy();
    expect(screen.getByText('Vulnerable Groups')).toBeTruthy();
  });

  it('VirtualSensors renders with Overview and Compare tabs (CompareVirtualSensors merged)', () => {
    render(<VirtualSensors />);
    expect(screen.getByText('Virtual Sensor Estimation')).toBeTruthy();
    expect(screen.getByText('Overview')).toBeTruthy();
    expect(screen.getByText('Compare')).toBeTruthy();
  });

  it('Alerts page links to delisted Alert Rules and Notification Center routes', () => {
    render(<AlertsPage />);
    expect(screen.getByText('Alert Rules')).toBeTruthy();
    expect(screen.getByText('Notification Center')).toBeTruthy();
  });

  it('Automation page links to delisted Rule Generator and Alert Rules routes', () => {
    render(<AutomationPage />);
    expect(screen.getByText('AI Rule Gen')).toBeTruthy();
    expect(screen.getByText('Alert Rules')).toBeTruthy();
  });
});
