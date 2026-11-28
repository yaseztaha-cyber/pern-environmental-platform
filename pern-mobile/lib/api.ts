import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'pern_auth_token';
const BASE_URL = 'http://localhost:3000/api';

export interface AuthUser {
  id: string;
  name?: string;
  email?: string;
  role?: string;
}

export interface AuthResponse {
  accessToken: string;
  user: AuthUser;
}

export interface SensorReading {
  device?: string;
  pm25?: number;
  pm10?: number;
  co2?: number;
  tmp?: number;
  hum?: number;
  [key: string]: unknown;
}

export interface AlertItem {
  id?: string;
  severity?: string;
  type?: string;
  message?: string;
  [key: string]: unknown;
}

export interface DashboardData {
  ehi?: number;
  devices?: number;
  alerts?: number;
  sensors?: number;
}

async function getHeaders(): Promise<HeadersInit> {
  const headers: HeadersInit = { 'Content-Type': 'application/json' };
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${BASE_URL}${endpoint}`;
  const headers = await getHeaders();

  const response = await fetch(url, {
    ...options,
    headers: { ...headers, ...options.headers },
  });

  if (response.status === 401) {
    const refreshRes = await fetch(`${BASE_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (refreshRes.ok) {
      const { accessToken } = await refreshRes.json();
      await SecureStore.setItemAsync(TOKEN_KEY, accessToken);
      const retryRes = await fetch(url, {
        ...options,
        headers: { ...headers, Authorization: `Bearer ${accessToken}`, ...options.headers },
      });
      if (!retryRes.ok) throw new Error(`API Error: ${retryRes.status}`);
      return retryRes.json();
    }
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    throw new Error('Session expired');
  }

  if (!response.ok) {
    throw new Error(`API Error: ${response.status}`);
  }

  return response.json();
}

export const api = {
  async login(email: string, password: string): Promise<AuthResponse> {
    const data = await request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      credentials: 'include',
    });
    await SecureStore.setItemAsync(TOKEN_KEY, data.accessToken);
    return data;
  },

  async logout(): Promise<void> {
    try {
      await request('/auth/logout', { method: 'POST' });
    } finally {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    }
  },

  async getSensors(limit = 100): Promise<SensorReading[]> {
    return request<SensorReading[]>(`/sensors?limit=${limit}`);
  },

  async getAlerts(device?: string): Promise<AlertItem[]> {
    const q = device ? `?device=${device}` : '';
    return request<AlertItem[]>(`/alerts${q}`);
  },

  async getDashboard(): Promise<DashboardData> {
    return request<DashboardData>('/health');
  },
};
