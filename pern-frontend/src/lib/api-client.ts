/**
 * PERN API Client with Authentication
 * Supports both Organization and Individual users
 */

import { getCurrentContext } from './app-context';
import { refreshToken } from './auth';

const API_BASE = import.meta.env.VITE_API_URL || '/api';
const TOKEN_KEY = 'pern_auth_token';

interface RequestOptions extends RequestInit {
  requiresAuth?: boolean;
}

// Single-flight token refresh: concurrent 401s share one refresh round.
let refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      // Only replace a session that still exists: if the token was cleared
      // (e.g. logout) while this refresh was in flight, do not resurrect it.
      const hadToken = sessionStorage.getItem(TOKEN_KEY);
      const token = await refreshToken();
      if (token && hadToken && sessionStorage.getItem(TOKEN_KEY) === hadToken) {
        sessionStorage.setItem(TOKEN_KEY, token);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

function handleUnauthorized(endpoint: string) {
  sessionStorage.removeItem(TOKEN_KEY);
  window.dispatchEvent(new CustomEvent('pern-auth-expired'));
  if (window.location.hash !== '#/login' && !endpoint.includes('/health')) {
    window.location.hash = '#/login';
  }
}

class APIClient {
  private getAuthHeaders(): HeadersInit {
    const context = getCurrentContext();
    const token = sessionStorage.getItem(TOKEN_KEY);
    
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };

    if (context.type === 'organization') {
      headers['X-Organization-Id'] = context.id;
    } else {
      headers['X-User-Id'] = context.id;
    }

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
  }

  async request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
    const url = `${API_BASE}${endpoint}`;
    const maxRetries = 2;
    const timeoutMs = 30000;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const headers = this.getAuthHeaders();

      try {
        const response = await fetch(url, {
          ...options,
          signal: controller.signal,
          headers: {
            ...headers,
            ...options.headers,
          },
        });

        clearTimeout(timer);

        if (response.status === 401) {
          // Try once to refresh the session token, then retry the request.
          const refreshed = await refreshAccessToken();
          if (refreshed && attempt < maxRetries) continue;
          handleUnauthorized(endpoint);
          throw new Error(`API Error: 401 Unauthorized`);
        }

        if (!response.ok) {
          throw new Error(`API Error: ${response.status} ${response.statusText}`);
        }

        return response.json();
      } catch (err: any) {
        clearTimeout(timer);
        if (err?.name === 'AbortError') {
          if (attempt < maxRetries) continue;
          throw new Error(`API Error: Request timed out after ${timeoutMs}ms`);
        }
        // Don't retry on auth errors or client errors (4xx)
        if (err?.message?.includes('401') || err?.message?.includes('API Error: 4')) {
          throw err;
        }
        if (attempt < maxRetries) continue;
        throw err;
      }
    }
    throw new Error('API Error: Max retries exceeded');
  }

  async get<T>(endpoint: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'GET' });
  }

  async post<T>(endpoint: string, body: any, options?: RequestOptions): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async put<T>(endpoint: string, body: any, options?: RequestOptions): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: JSON.stringify(body),
    });
  }

  async delete<T>(endpoint: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'DELETE' });
  }

  // ===================== Devices =====================
  getDevices() { return this.get<any[]>('/devices'); }
  getDevice(id: string) { return this.get<any>(`/devices/${id}`); }
  saveDevice(device: any) { return this.post<any>('/devices', device); }
  updateDevice(id: string, device: any) { return this.put<any>(`/devices/${id}`, device); }
  deleteDevice(id: string) { return this.delete<any>(`/devices/${id}`); }
  getDeviceLocations() { return this.get<any[]>('/devices/locations/all'); }
  saveDeviceLocation(id: string, lat: number, lng: number) {
    return this.put<any>(`/devices/${id}/location`, { lat, lng });
  }
  getDeviceReadings(id: string, limit = 50) { return this.get<any[]>(`/devices/${id}/readings?limit=${limit}`); }
  getDeviceHealth(id: string) { return this.get<any>(`/devices/${id}/health`); }
  getDeviceHealthStatus(id: string) { return this.get<any>(`/devices/${id}/health-status`); }
  updateDeviceStatus(id: string, status: string, reason?: string) { return this.put<any>(`/devices/${id}/status`, { status, reason }); }
  getDeviceHealthHistory(id: string, limit = 50) { return this.get<any[]>(`/devices/${id}/health/history?limit=${limit}`); }
  getDevicesHealthSummary() { return this.get<any[]>('/devices/health-summary'); }
  sendActuatorCommand(id: string, actuator: string, action: string, params?: Record<string, unknown>) {
    return this.post<any>(`/devices/${id}/actuator`, { actuator, command: action, params: params || {} });
  }
  getDeviceConfig(id: string) { return this.get<any>(`/devices/${id}/config`); }
  sendDeviceConfig(id: string, config: Record<string, unknown>) {
    return this.post<any>(`/devices/${id}/config`, config);
  }
  pushOta(id: string, firmware: string, version?: string) {
    return this.post<any>(`/devices/${id}/ota`, { firmware, version: version || '' });
  }

  // ===================== Sensors =====================
  getSensorReadings(limit = 100, device?: string) {
    const q = device ? `?device=${device}&limit=${limit}` : `?limit=${limit}`;
    return this.get<any[]>(`/sensors${q}`);
  }

  // ===================== Alerts =====================
  getAlerts(device?: string) { return this.get<any[]>(`/alerts${device ? `?device=${device}` : ''}`); }
  createAlert(alert: any) { return this.post<any>('/alerts', alert); }
  acknowledgeAlert(id: string) { return this.post<any>(`/alerts/${id}/acknowledge`, {}); }

  // ===================== Alert History =====================
  getAlertHistory(params?: { limit?: number; severity?: string; device?: string }) {
    const q = new URLSearchParams();
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.severity) q.set('severity', params.severity);
    if (params?.device) q.set('device', params.device);
    return this.get<any[]>(`/alerts/history?${q.toString()}`);
  }
  acknowledgeAlertHistory(id: string | number) {
    return this.post<any>(`/alerts/history/${id}/acknowledge`, {});
  }
  getAlertStats() { return this.get<any>('/alerts/stats'); }

  // ===================== Alert Rules =====================
  getAlertRules() { return this.get<any[]>('/alerts/rules'); }
  createAlertRule(rule: any) { return this.post<any>('/alerts/rules', rule); }
  deleteAlertRule(id: string) { return this.delete<any>(`/alerts/rules/${id}`); }

  // ===================== Thresholds =====================
  getThresholds() { return this.get<any[]>('/thresholds'); }
  saveThreshold(threshold: any) { return this.post<any>('/thresholds', threshold); }

  // ===================== Automation =====================
  getAutomationRules() { return this.get<any[]>('/automation/rules'); }
  createAutomationRule(rule: any) { return this.post<any>('/automation/rules', rule); }
  deleteAutomationRule(id: string) { return this.delete<any>(`/automation/rules/${id}`); }
  getAutomationLogs() { return this.get<any[]>('/automation/logs'); }
  reloadAutomationRules() { return this.post<any>('/automation/reload-rules', {}); }

  // ===================== Reports =====================
  generateReport(type: string, device?: string) {
    return this.post<any>('/reports/generate', { type, device });
  }
  getAvailableReports() { return this.get<any[]>('/reports/available'); }

  // ===================== Export =====================
  exportReadingsCSV(limit = 500, device?: string) {
    const q = new URLSearchParams({ limit: String(limit) });
    if (device) q.set('device', device);
    return `${API_BASE}/export/readings/csv?${q.toString()}`;
  }
  exportAlertsCSV(limit = 200) {
    return `${API_BASE}/export/alerts/csv?limit=${limit}`;
  }

  /**
   * Downloads a CSV endpoint as a file. Fetches with auth headers and streams
   * to a blob so cross-origin exports work and the SPA is never navigated away.
   */
  async downloadCSV(url: string, filename: string): Promise<void> {
    const response = await fetch(url, { headers: this.getAuthHeaders() });
    if (!response.ok) {
      // F-12: surface the server's reason (e.g. EXPORT_EMPTY) instead of a
      // generic status string, so callers can show an honest error.
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = await response.json();
        const msg = body?.error?.message ?? body?.message;
        if (typeof msg === 'string' && msg) detail = msg;
      } catch { /* non-JSON error body — keep status text */ }
      throw new Error(`Export failed: ${detail}`);
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objectUrl);
  }

  // ===================== EHI History =====================
  postEHIHistory(data: { deviceId?: string; ehi: number; category?: string }) {
    return this.post<any>('/ehi-history', data);
  }
  getEHIHistory(device?: string, from?: string) {
    const q = new URLSearchParams();
    if (device) q.set('device', device);
    if (from) q.set('from', from);
    const qs = q.toString();
    return this.get<any[]>(`/ehi-history${qs ? `?${qs}` : ''}`);
  }

  // ===================== Audit Logs =====================
  getAuditLogs(params?: { limit?: number; userId?: string; resourceType?: string }) {
    const q = new URLSearchParams();
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.userId) q.set('userId', params.userId);
    if (params?.resourceType) q.set('resourceType', params.resourceType);
    return this.get<any[]>(`/audit-logs?${q.toString()}`);
  }

  // ===================== Security =====================
  getSecurityStatus() {
    return this.get<any>('/security/status');
  }
  postAuditEvent(action: string, resource?: string, details?: any) {
    return this.post<any>('/security/log', { action, resource, details });
  }

  // ===================== Calibration =====================
  getDeviceCalibration(deviceId: string) { return this.get<any>(`/devices/${deviceId}/metadata`); }
  saveDeviceCalibration(deviceId: string, cal: any) { return this.post<any>(`/devices/${deviceId}/metadata`, cal); }

  // ===================== Firmware =====================
  getFirmwareVersions(deviceType?: string) { return this.get<any[]>(`/firmware${deviceType ? `?deviceType=${deviceType}` : ''}`); }
  getLatestFirmware(deviceType: string) { return this.get<any>(`/firmware/latest/${deviceType}`); }
  createFirmwareVersion(fw: any) { return this.post<any>('/firmware', fw); }
  deleteFirmwareVersion(id: string | number) { return this.delete<any>(`/firmware/${id}`); }
  updateDeviceFirmware(deviceId: string, deviceType: string) { return this.post<any>(`/firmware/${deviceId}/update`, { deviceType }); }

  // ===================== Users / Orgs =====================
  getUsers(orgId?: string) { return this.get<any[]>(`/users${orgId ? `?orgId=${orgId}` : ''}`); }
  deleteUser(id: string) { return this.delete<any>(`/users/${id}`); }
  getOrganizations() { return this.get<any[]>('/organizations'); }

  // ===================== AI Tools =====================
  generateRule(prompt: string) { return this.post<any>('/ai-tools/generate-rule', { text: prompt }); }
  rootCauseAnalysis(data: any) { return this.post<any>('/ai-tools/root-cause', data); }

  // ===================== Chatbot =====================
  chat(message: string, context?: any, sessionId?: string) {
    return this.post<any>('/chatbot/chat', { message, context, sessionId });
  }

  // ===================== AI Tools (Enhanced) =====================
  explainAnomaly(data: any) { return this.post<any>('/ai-tools/explain-anomaly', data); }
  analyzeTrend(data: any) { return this.post<any>('/ai-tools/analyze-trend', data); }
  predictMaintenance(data: any) { return this.post<any>('/ai-tools/predict-maintenance', data); }
  diagnoseSensors(data: any) { return this.post<any>('/ai-tools/diagnose-sensors', data); }
  getHealthBriefing(data: any) { return this.post<any>('/ai-tools/health-briefing', data); }
  getAIStats() { return this.get<any>('/ai-tools/stats'); }
  askCopilot(data: any) { return this.post<any>('/ai-tools/copilot', data); }
  pernForecast(data: any) { return this.post<any>('/ai-tools/forecast', data); }

  // ===================== Derived Virtual Sensor Forecasting =====================
  getDerivedForecastSensors() { return this.get<any[]>('/derived-forecast/sensors'); }
  getDerivedForecastSensor(id: string) { return this.get<any>(`/derived-forecast/sensors/${id}`); }
  generateDerivedForecast(data: any) { return this.post<any>('/derived-forecast/generate', data); }
  evaluateDerivedFormula(data: any) { return this.post<any>('/derived-forecast/evaluate', data); }

  // ===================== Device API Keys =====================
  issueDeviceApiKey(deviceId: string) { return this.post<any>(`/devices/${deviceId}/api-key`, {}); }
  revokeDeviceApiKey(deviceId: string) { return this.post<any>(`/devices/${deviceId}/api-key/revoke`, {}); }
  getDeviceApiKeyStatus(deviceId: string) { return this.get<any>(`/devices/${deviceId}/api-key-status`); }

  // ===================== Readings =====================
  ingestReading(payload: any) { return this.post<any>('/readings', payload); }

  // ===================== Chatbot (Enhanced) =====================
  getConversations() { return this.get<any[]>('/chatbot/conversations'); }
  getConversationMessages(id: string) { return this.get<any[]>(`/chatbot/conversations/${id}/messages`); }
  deleteConversation(id: string) { return this.delete<any>(`/chatbot/conversations/${id}`); }
  updateConversationTitle(id: string, title: string) { return this.post<any>(`/chatbot/conversations/${id}/title`, { title }); }

  // ===================== Seed =====================
  seedDemoData() { return this.post<any>('/seed/demo', {}); }
  getDemoReadings(limit = 200) { return this.get<any[]>(`/seed/demo-readings?limit=${limit}`); }

  // ===================== Health =====================
  getHealth() { return this.get<any>('/health'); }
  getLiveStatus() { return this.get<any>('/live/status'); }

  // ===================== Notifications =====================
  getNotificationStatus() { return this.get<any>('/notifications/status'); }
  getNotificationLog(limit = 50) { return this.get<any>(`/notifications/log?limit=${limit}`); }
  getNotificationPreferences(userId: string) { return this.get<any>(`/notifications/preferences/${userId}`); }
  saveNotificationPreferences(userId: string, prefs: any) { return this.post<any>('/notifications/preferences', { userId, ...prefs }); }
  deleteNotificationPreference(userId: string, channel: string) { return this.delete<any>(`/notifications/preferences/${userId}/${channel}`); }
  sendTestNotification(payload: any) { return this.post<any>('/notifications/send', payload); }

  // ===================== Research: Experiments =====================
  researchHealth() { return this.get<any>('/research/health'); }
  listExperiments(params?: { limit?: number; offset?: number; status?: string }) {
    const q = new URLSearchParams();
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.offset) q.set('offset', String(params.offset));
    if (params?.status) q.set('status', params.status);
    return this.get<any>(`/research/experiments?${q.toString()}`);
  }
  getExperiment(id: string) { return this.get<any>(`/research/experiments/${id}`); }
  createExperiment(body: any) { return this.post<any>('/research/experiments', body); }
  updateExperimentStatus(id: string, status: string, results?: any) {
    return this.put<any>(`/research/experiments/${id}/status`, { status, results });
  }
  checkExperimentEligibility(body: any) { return this.post<any>('/research/experiments/eligibility', body); }
  executeExperiment(id: string) { return this.post<any>(`/research/experiments/${id}/execute`, {}); }
  getExperimentResults(id: string) { return this.get<any>(`/research/experiments/${id}/results`); }
  reproduceExperiment(id: string) { return this.post<any>(`/research/experiments/${id}/reproduce`, {}); }

  // ===================== Research: Data Quality =====================
  assessDataQuality(observations: any[]) { return this.post<any>('/research/data-quality/assess', { observations }); }
  assessSensorHealth(sensorId: string, observations: any[], calibrationAgeDays?: number) {
    return this.post<any>('/research/data-quality/sensor-health', { sensorId, observations, calibrationAgeDays });
  }

  // ===================== Research: Calibration =====================
  fitLinearCalibration(pairedData: Array<{ x: number; y: number }>) {
    return this.post<any>('/research/calibration/fit-linear', { pairedData });
  }
  compareCalibrationModels(pairedData: Array<{ x: number; y: number }>) {
    return this.post<any>('/research/calibration/compare', { pairedData });
  }

  // ===================== Research: Virtual Sensors =====================
  validateVirtualSensorEligibility(target: string, inputs: string[], labels: number) {
    return this.post<any>('/research/virtual-sensors/validate-eligibility', { target, inputs, labels });
  }
  getVirtualSensorTypes() { return this.get<any>('/research/virtual-sensors/types'); }

  // ===================== Research: Cross-Sensor =====================
  computeCrossSensorCorrelation(sensorData: any) { return this.post<any>('/research/cross-sensor/correlation', { sensorData }); }
  detectCrossSensorInconsistency(sensorData: any) { return this.post<any>('/research/cross-sensor/inconsistency', { sensorData }); }

  // ===================== Research: Priority =====================
  prioritizeExperiments(experiments: any[]) { return this.post<any>('/research/priority/rank', { experiments }); }

  // ===================== Research: Model Governance =====================
  registerModel(body: any) { return this.post<any>('/research/models/register', body); }
  listModels(params?: { limit?: number; offset?: number; status?: string; target?: string }) {
    const q = new URLSearchParams();
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.offset) q.set('offset', String(params.offset));
    if (params?.status) q.set('status', params.status);
    if (params?.target) q.set('target', params.target);
    return this.get<any>(`/research/models?${q.toString()}`);
  }
  promoteModel(id: string, evidence: any) { return this.post<any>(`/research/models/${id}/promote`, { evidence }); }

  // ===================== Research: Datasets =====================
  registerDataset(userId: string, body: any) { return this.post<any>('/research/datasets/register', { userId, ...body }); }
  listDatasets() { return this.get<any>('/research/datasets'); }

  // ===================== Research: Benchmarks =====================
  runBenchmark(userId: string, body: any) { return this.post<any>('/research/benchmarks/run', { userId, ...body }); }
  listBenchmarks(params?: { status?: string; dataset_id?: string; target_variable?: string; search?: string; limit?: number; offset?: number }) {
    const q = new URLSearchParams();
    if (params?.status) q.set('status', params.status);
    if (params?.dataset_id) q.set('dataset_id', params.dataset_id);
    if (params?.target_variable) q.set('target_variable', params.target_variable);
    if (params?.search) q.set('search', params.search);
    if (params?.limit != null) q.set('limit', String(params.limit));
    if (params?.offset != null) q.set('offset', String(params.offset));
    const qs = q.toString();
    return this.get<any[]>(`/research/benchmarks${qs ? `?${qs}` : ''}`);
  }
  getBenchmark(id: string) { return this.get<any>(`/research/benchmarks/${id}`); }

  // ===================== Public Benchmark Results (read-only) =====================
  // Published, completed results only. No researcher permissions required.
  listPublishedBenchmarks(params?: { dataset_id?: string; target_variable?: string; benchmark_type?: string; search?: string; limit?: number; offset?: number }) {
    const q = new URLSearchParams();
    if (params?.dataset_id) q.set('dataset_id', params.dataset_id);
    if (params?.target_variable) q.set('target_variable', params.target_variable);
    if (params?.benchmark_type) q.set('benchmark_type', params.benchmark_type);
    if (params?.search) q.set('search', params.search);
    if (params?.limit != null) q.set('limit', String(params.limit));
    if (params?.offset != null) q.set('offset', String(params.offset));
    const qs = q.toString();
    return this.get<any[]>(`/public/benchmarks${qs ? `?${qs}` : ''}`);
  }
  getPublishedBenchmark(id: string) { return this.get<any>(`/public/benchmarks/${id}`); }

  // ===================== Research: Artifacts =====================
  registerArtifact(body: any) { return this.post<any>('/research/artifacts/register', body); }
  verifyArtifact(artifactPath: string, expectedChecksum: string) {
    return this.post<any>('/research/artifacts/verify', { artifactPath, expectedChecksum });
  }
}

export const apiClient = new APIClient();
