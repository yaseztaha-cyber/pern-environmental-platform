export interface WidgetPosition {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DashboardWidget {
  id: string;
  type: string;
  title: string;
  size: 'sm' | 'md' | 'lg';
  position: WidgetPosition;
  config: Record<string, unknown>;
}

export type DashboardLayout = DashboardWidget[];

const LAYOUT_KEY = 'pern_dashboard_layout';

const SIZE_GRID: Record<'sm' | 'md' | 'lg', WidgetPosition> = {
  sm: { x: 0, y: 0, w: 1, h: 1 },
  md: { x: 0, y: 0, w: 2, h: 1 },
  lg: { x: 0, y: 0, w: 2, h: 2 },
};

export const WIDGET_TYPES = [
  { type: 'ehi-trend', label: 'EHI Trend', icon: 'TrendingUp' },
  { type: 'sensor-stats', label: 'Sensor Stats', icon: 'BarChart3' },
  { type: 'alert-summary', label: 'Alert Summary', icon: 'BellRing' },
  { type: 'weather', label: 'Weather', icon: 'Cloud' },
  { type: 'compliance', label: 'Compliance', icon: 'ShieldCheck' },
  { type: 'quick-actions', label: 'Quick Actions', icon: 'Zap' },
] as const;

export type WidgetType = (typeof WIDGET_TYPES)[number]['type'];

export function getDefaultLayout(): DashboardLayout {
  return [
    { id: 'w-ehi', type: 'ehi-trend', title: 'EHI Trend', size: 'md', position: { x: 0, y: 0, w: 2, h: 1 }, config: {} },
    { id: 'w-sensor', type: 'sensor-stats', title: 'Sensor Stats', size: 'md', position: { x: 2, y: 0, w: 2, h: 1 }, config: {} },
    { id: 'w-alert', type: 'alert-summary', title: 'Alert Summary', size: 'sm', position: { x: 0, y: 1, w: 1, h: 1 }, config: {} },
    { id: 'w-weather', type: 'weather', title: 'Weather', size: 'sm', position: { x: 1, y: 1, w: 1, h: 1 }, config: {} },
    { id: 'w-compliance', type: 'compliance', title: 'Compliance', size: 'sm', position: { x: 2, y: 1, w: 1, h: 1 }, config: {} },
    { id: 'w-actions', type: 'quick-actions', title: 'Quick Actions', size: 'sm', position: { x: 3, y: 1, w: 1, h: 1 }, config: {} },
  ];
}

export function saveLayout(layout: DashboardLayout): void {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
  } catch { /* ignore */ }
}

export function loadLayout(): DashboardLayout {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch { /* ignore */ }
  return getDefaultLayout();
}

export function sizeToGrid(size: 'sm' | 'md' | 'lg'): WidgetPosition {
  return SIZE_GRID[size];
}
