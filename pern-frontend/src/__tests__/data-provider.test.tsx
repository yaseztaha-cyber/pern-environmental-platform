/**
 * F-19: ship-path tests for the real DataProvider — replaces the former
 * tautologies in ai-validation.test.ts that computed `canSimulate = !isLive`
 * locally and asserted a hand-built rule object against itself.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';

vi.mock('../lib/api-client', () => ({
  apiClient: {
    getDevices: vi.fn().mockResolvedValue([]),
    getDeviceReadings: vi.fn().mockResolvedValue([]),
    postEHIHistory: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('../lib/device-context', () => ({
  useDevice: () => ({ selectedDevice: null, clearDevices: vi.fn() }),
}));

const mockAuthState = vi.hoisted(() => ({ isAuthenticated: true }));
vi.mock('../lib/auth-context', () => ({
  useAuth: () => ({ user: { id: 'u1' }, loading: false, isAuthenticated: mockAuthState.isAuthenticated }),
}));

vi.mock('../lib/mqtt-client', () => ({
  mqttClient: {
    connect: vi.fn().mockResolvedValue(false),
    disconnect: vi.fn(),
    onSensorData: vi.fn(() => vi.fn()),
    onStatusChange: vi.fn(() => vi.fn()),
    onReconnecting: vi.fn(() => vi.fn()),
  },
}));

vi.mock('../lib/historical-data', () => ({ addEHIReading: vi.fn() }));

vi.mock('../lib/sensor-pipeline', () => ({
  processBatch: vi.fn((s) => ({ smoothed: s })),
  resetPipeline: vi.fn(),
}));

import { DataProvider, useData } from '../lib/data-provider';
import { apiClient } from '../lib/api-client';
import { mqttClient } from '../lib/mqtt-client';

function Probe() {
  const d = useData();
  return (
    <div>
      <span data-testid="canSimulate">{String(d.canSimulate)}</span>
      <span data-testid="isLive">{String(d.isLive)}</span>
      <span data-testid="hasRealData">{String(d.hasRealData)}</span>
      <span data-testid="pm25">{String(d.data.physical.pm25 ?? 'none')}</span>
      <button onClick={() => d.setLiveMode(true)}>goLive</button>
      <button onClick={() => d.setLiveMode(false)}>goSim</button>
      <button onClick={() => d.simulateNewReading()}>sim</button>
      <button onClick={() => d.updatePhysicalReading('pm25', 99)}>update</button>
    </div>
  );
}

describe('DataProvider (ship-path, F-19)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.isAuthenticated = true;
    const store: Record<string, string> = {};
    const makeStorage = () => ({
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => { for (const k of Object.keys(store)) delete store[k]; },
    });
    (globalThis as any).localStorage = makeStorage();
    (globalThis as any).sessionStorage = makeStorage();
  });

  it('exposes canSimulate=true and allows simulation while not live', async () => {
    render(<DataProvider><Probe /></DataProvider>);
    await waitFor(() => expect(screen.getByTestId('canSimulate').textContent).toBe('true'));

    act(() => { screen.getByText('goSim').click(); });
    await waitFor(() => expect(screen.getByTestId('pm25').textContent).toBe('21.4'));

    act(() => { screen.getByText('sim').click(); });
    const pm25 = Number(screen.getByTestId('pm25').textContent);
    expect(Number.isFinite(pm25)).toBe(true);
    expect(pm25).toBeGreaterThanOrEqual(5);
    expect(pm25).toBeLessThanOrEqual(68);
  });

  it('hydrates real readings from the backend and flags hasRealData', async () => {
    (apiClient.getDevices as any).mockResolvedValueOnce([{ id: 'dev-1' }]);
    (apiClient.getDeviceReadings as any).mockResolvedValueOnce([{ sensors: { pm25: 12.5 } }]);

    render(<DataProvider><Probe /></DataProvider>);
    await waitFor(() => expect(screen.getByTestId('hasRealData').textContent).toBe('true'));
    expect(screen.getByTestId('pm25').textContent).toBe('12.5');
  });

  it('does not fetch authenticated endpoints while unauthenticated (F-15 live finding)', async () => {
    mockAuthState.isAuthenticated = false;

    render(<DataProvider><Probe /></DataProvider>);
    await act(async () => { await Promise.resolve(); });

    expect(apiClient.getDevices).not.toHaveBeenCalled();
    expect(apiClient.getDeviceReadings).not.toHaveBeenCalled();
    expect(screen.getByTestId('hasRealData').textContent).toBe('false');
  });

  it('live mode disables simulation and blocks simulateNewReading/updatePhysicalReading', async () => {
    render(<DataProvider><Probe /></DataProvider>);
    await waitFor(() => expect(screen.getByTestId('canSimulate').textContent).toBe('true'));

    act(() => { screen.getByText('goLive').click(); });
    await waitFor(() => expect(screen.getByTestId('isLive').textContent).toBe('true'));
    expect(screen.getByTestId('canSimulate').textContent).toBe('false');

    act(() => { screen.getByText('sim').click(); });
    act(() => { screen.getByText('update').click(); });
    // Live mode starts empty and simulation must not inject anything.
    expect(screen.getByTestId('pm25').textContent).toBe('none');
  });

  it('live mode drops simulator payloads (provenance=simulated) and ingests measured ones', async () => {
    // Connect succeeds so the strict Live Mode listener actually registers.
    (mqttClient.connect as any).mockResolvedValueOnce(true);

    render(<DataProvider><Probe /></DataProvider>);
    act(() => { screen.getByText('goLive').click(); });
    await waitFor(() => expect(mqttClient.onSensorData).toHaveBeenCalled());
    const onData = (mqttClient.onSensorData as any).mock.calls[0][0] as (d: unknown) => void;

    // Simulator payload declares provenance 'simulated' — must be dropped.
    act(() => {
      onData({ device: 'sim-1', timestamp: Date.now(), sensors: { pm25: 33 }, provenance: 'simulated' });
    });
    expect(screen.getByTestId('pm25').textContent).toBe('none');

    // Measured payload without provenance — must be ingested.
    act(() => {
      onData({ device: 'dev-1', timestamp: Date.now(), sensors: { pm25: 12.5 } });
    });
    await waitFor(() => expect(screen.getByTestId('pm25').textContent).toBe('12.5'));

    // Legacy-free guard: a simulated value delivered mid-session must not
    // overwrite the measured one.
    act(() => {
      onData({ device: 'sim-1', timestamp: Date.now(), sensors: { pm25: 33 }, provenance: 'simulated' });
    });
    expect(screen.getByTestId('pm25').textContent).toBe('12.5');
  });
});
