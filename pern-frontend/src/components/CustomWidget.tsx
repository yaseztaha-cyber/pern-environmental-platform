import { useState, useEffect, useCallback, useRef } from 'react';
import { useI18n } from '../lib/i18n';
import { Card } from './ui';
import {
  LineChart, Line, BarChart, Bar, AreaChart, Area,
  XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from 'recharts';
import { ChartGrid, ChartTooltip, CHART_CURSOR, CHART_TICK, CHART_PALETTE } from './charts';
import { RefreshCw, Maximize2, Minimize2, X } from 'lucide-react';

export type ChartType = 'line' | 'bar' | 'gauge' | 'number';

export interface CustomWidgetConfig {
  id: string;
  title: string;
  dataSource: string;
  chartType: ChartType;
  refreshInterval: number;
  filters: string;
  color?: string;
}

interface DataPoint {
  time: string;
  value: number;
  [key: string]: string | number;
}

interface CustomWidgetProps {
  config: CustomWidgetConfig;
  onRemove?: (id: string) => void;
}

const STORAGE_KEY = 'pern_custom_widgets';

export function loadCustomWidgets(): CustomWidgetConfig[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveCustomWidgets(widgets: CustomWidgetConfig[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(widgets));
}

function generateMockData(dataSource: string, count = 20): DataPoint[] {
  const now = Date.now();
  return Array.from({ length: count }, (_, i) => ({
    time: new Date(now - (count - i) * 30000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    value: Math.round((Math.random() * 60 + 20) * 10) / 10,
    label: dataSource,
  }));
}

function GaugeWidget({ value, max = 100 }: { value: number; max?: number }) {
  const pct = Math.min((value / max) * 100, 100);
  const color = pct > 75 ? 'var(--emerald)' : pct > 40 ? 'var(--amber)' : 'var(--rose)';
  const radius = 54;
  const circumference = Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div className="flex flex-col items-center justify-center h-full">
      <svg viewBox="0 0 120 70" className="w-32 h-20">
        <path d="M 10 60 A 54 54 0 0 1 110 60" fill="none" stroke="var(--border)" strokeWidth="8" strokeLinecap="round" />
        <path
          d="M 10 60 A 54 54 0 0 1 110 60"
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${circumference}`}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.6s ease' }}
        />
      </svg>
      <div className="text-2xl font-bold text-[var(--text-primary)] -mt-2">{value.toFixed(1)}</div>
      <div className="text-[10px] text-[var(--text-tertiary)]">/ {max}</div>
    </div>
  );
}

function NumberWidget({ value, label }: { value: number; label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-full gap-1">
      <div className="text-3xl font-bold text-[var(--emerald)] tabular-nums">{value.toFixed(1)}</div>
      {label && <div className="text-xs text-[var(--text-tertiary)]">{label}</div>}
    </div>
  );
}

export default function CustomWidget({ config, onRemove }: CustomWidgetProps) {
  const { t } = useI18n();
  const [data, setData] = useState<DataPoint[]>(() => generateMockData(config.dataSource));
  const [maximized, setMaximized] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(Date.now());
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchData = useCallback(() => {
    const newData = generateMockData(config.dataSource);
    setData(newData);
    setLastUpdate(Date.now());
  }, [config.dataSource]);

  useEffect(() => {
    fetchData();
    if (config.refreshInterval > 0) {
      intervalRef.current = setInterval(fetchData, config.refreshInterval * 1000);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [fetchData, config.refreshInterval]);

  const latestValue = data.length > 0 ? data[data.length - 1].value : 0;

  return (
    <Card hover={false} className={`${maximized ? 'col-span-full row-span-2' : 'col-span-1 md:col-span-2'} min-h-[220px] flex flex-col relative group/widget`}>
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-[var(--text-primary)]">{config.title}</span>
          <span className="text-[10px] text-[var(--text-disabled)] px-1.5 py-0.5 rounded-full bg-[var(--surface-hover)]">
            {config.chartType}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-[var(--text-disabled)] mr-2">
            {new Date(lastUpdate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </span>
          <button onClick={fetchData} className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--text-tertiary)]" title={t('widget.refresh', 'Refresh')}>
            <RefreshCw size={13} />
          </button>
          <button onClick={() => setMaximized(p => !p)} className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--text-tertiary)]" title={maximized ? t('widget.restore', 'Restore') : t('widget.maximize', 'Maximize')}>
            {maximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          {onRemove && (
            <button onClick={() => onRemove(config.id)} className="p-1 rounded hover:bg-[var(--rose-dim)] text-[var(--text-tertiary)] hover:text-[var(--rose)]" title={t('widget.remove', 'Remove')}>
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 p-4 overflow-auto">
        {config.chartType === 'number' && <NumberWidget value={latestValue} label={config.dataSource} />}
        {config.chartType === 'gauge' && <GaugeWidget value={latestValue} />}
        {config.chartType === 'line' && (
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={data}>
              <ChartGrid />
              <XAxis dataKey="time" tick={CHART_TICK} axisLine={false} tickLine={false} />
              <YAxis tick={CHART_TICK} axisLine={false} tickLine={false} width={40} />
              <Tooltip content={<ChartTooltip />} cursor={CHART_CURSOR} />
              <Line type="monotone" dataKey="value" stroke={config.color || CHART_PALETTE[0]} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        )}
        {config.chartType === 'bar' && (
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={data}>
              <ChartGrid />
              <XAxis dataKey="time" tick={CHART_TICK} axisLine={false} tickLine={false} />
              <YAxis tick={CHART_TICK} axisLine={false} tickLine={false} width={40} />
              <Tooltip content={<ChartTooltip />} cursor={CHART_CURSOR} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {data.map((_, idx) => (
                  <Cell key={idx} fill={config.color || CHART_PALETTE[idx % CHART_PALETTE.length]} fillOpacity={0.8} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}
