import { useState, useEffect, type ReactNode } from 'react';
import { useSearchParams, Link } from 'react-router';
import { apiClient } from '../lib/api-client';
import { PageHeader, Pill, Card, Btn, ProgressRing } from '../components/ui';
import { Cpu, Search, Wifi, Clock, CircleSlash, Plus, Trash2 } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import ConfirmDialog from '../components/ConfirmDialog';
import { ErrorState } from '../components/ErrorState';

const statusMeta: Record<string, { tone: 'emerald' | 'amber' | 'rose'; icon: ReactNode; label: string }> = {
  online: { tone: 'emerald', icon: <Wifi size={13} />, label: 'online' },
  warning: { tone: 'amber', icon: <Clock size={13} />, label: 'warning' },
  offline: { tone: 'rose', icon: <CircleSlash size={13} />, label: 'offline' },
};

interface Device {
  id: string;
  name: string;
  type: string;
  status: string;
  last_seen: string | null;
  metadata?: any;
}

export default function DevicesPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [filter, setFilter] = useState<'all' | 'online' | 'warning' | 'offline'>(() => {
    const f = searchParams.get('status');
    return f === 'online' || f === 'warning' || f === 'offline' ? f : 'all';
  });
  const [showCreate, setShowCreate] = useState(false);
  const [newDevice, setNewDevice] = useState({ id: '', name: '', type: 'Generic' });
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const updateParams = (nextSearch: string, nextFilter: string) => {
    const params = new URLSearchParams(searchParams);
    if (nextSearch) params.set('q', nextSearch); else params.delete('q');
    if (nextFilter !== 'all') params.set('status', nextFilter); else params.delete('status');
    setSearchParams(params, { replace: true });
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    updateParams(value, filter);
  };

  const handleFilterChange = (value: 'all' | 'online' | 'warning' | 'offline') => {
    setFilter(value);
    updateParams(search, value);
  };

  const loadDevices = () => {
    setLoading(true);
    setFetchError(false);
    apiClient.getDevices().then(raw => {
      const mapped = (Array.isArray(raw) ? raw : []).map((r: any) => ({
        id: r.id,
        name: r.name || r.id,
        type: r.type || 'Generic',
        status: r.status || 'online',
        last_seen: r.last_seen || r.lastSeen || null,
        metadata: r.metadata,
      }));
      setDevices(mapped);
    }).catch(err => { console.warn('[Devices] fetch error:', err); setDevices([]); setFetchError(true); }).finally(() => setLoading(false));
  };

  useEffect(() => { loadDevices(); }, []);

  const filteredDevices = devices
    .filter(d => d.id.toLowerCase().includes(search.toLowerCase()) || d.name.toLowerCase().includes(search.toLowerCase()))
    .filter(d => filter === 'all' || d.status === filter);

  const online = devices.filter(d => d.status === 'online').length;
  const offline = devices.filter(d => d.status === 'offline').length;
  const uptimePct = devices.length > 0 ? Math.round((online / devices.length) * 100) : 0;

  const handleCreate = async () => {
    if (!newDevice.id) return;
    try {
      await apiClient.saveDevice({ id: newDevice.id, name: newDevice.name || newDevice.id, type: newDevice.type, status: 'online' });
      setNewDevice({ id: '', name: '', type: 'Generic' });
      setShowCreate(false);
      loadDevices();
    } catch (err) {
      console.error('Failed to create device:', err);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiClient.deleteDevice(id);
      setPendingDeleteId(null);
      loadDevices();
    } catch (err) {
      console.error('Failed to delete device:', err);
    }
  };

  const timeSince = (dateStr: string | null) => {
    if (!dateStr) return t('devices.timeNever', 'Never');
    const ms = Date.now() - new Date(dateStr).getTime();
    if (!isFinite(ms)) return t('devices.timeNever', 'Never');
    if (ms < 60000) return t('devices.timeJustNow', 'just now');
    if (ms < 3600000) return t('devices.timeMinutesAgo', '{n}m ago', { n: Math.floor(ms / 60000) });
    if (ms < 86400000) return t('devices.timeHoursAgo', '{n}h ago', { n: Math.floor(ms / 3600000) });
    return t('devices.timeDaysAgo', '{n}d ago', { n: Math.floor(ms / 86400000) });
  };

  return (
    <div className="max-w-[1200px] mx-auto">
      <PageHeader
        title={t('devices.title', 'Device Management')}
        subtitle={t('devices.subtitle', 'Real connected device fleet')}
        right={
          <div className="flex items-center gap-2">
            <Pill tone="emerald"><Wifi size={12} /> {t('devices.onlineCount', '{count} online', { count: online })}</Pill>
            <Pill tone={offline > 0 ? 'rose' : 'slate'}>{t('devices.offlineCount', '{count} offline', { count: offline })}</Pill>
            <Btn variant="primary" size="sm" onClick={() => setShowCreate(!showCreate)}>
              <Plus size={14} /> {t('devices.addDevice', 'Add Device')}
            </Btn>
          </div>
        }
      />

      {/* Fleet Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-8 grid-entrance">
        <div className="rounded-[var(--radius-md)] p-4 bg-[var(--emerald-dim)] border-l-[3px] border-l-[var(--emerald)]">
          <div className="section-label">{t('devices.fleetUptime', 'Fleet Uptime')}</div>
          <div className="flex items-center gap-3 mt-2">
            <ProgressRing value={uptimePct} size={44} strokeWidth={4} accent="emerald" />
            <div className="text-2xl font-bold stat-number text-[var(--emerald)]">{uptimePct}%</div>
          </div>
        </div>
        <div className="rounded-[var(--radius-md)] p-4 bg-[var(--cyan-dim)] border-l-[3px] border-l-[var(--cyan)]">
          <div className="section-label">{t('devices.totalDevices', 'Total Devices')}</div>
          <div className="text-2xl font-bold stat-number text-[var(--cyan)] mt-2">{devices.length}</div>
        </div>
        <div className="rounded-[var(--radius-md)] p-4 bg-[rgba(167,139,250,0.08)] border-l-[3px] border-l-[var(--violet)]">
          <div className="section-label">{t('devices.deviceTypes', 'Device Types')}</div>
          <div className="text-2xl font-bold stat-number text-[var(--violet)] mt-2">
            {new Set(devices.map(d => d.type)).size}
          </div>
        </div>
      </div>

      {showCreate && (
        <Card className="mb-6">
          <div className="font-semibold mb-3">{t('devices.registerNewDevice', 'Register New Device')}</div>
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <label htmlFor="device-create-id" className="block text-[10px] text-[var(--text-disabled)] uppercase mb-1">{t('devices.deviceIdLabel', 'Device ID *')}</label>
              <input id="device-create-id" name="deviceId" value={newDevice.id} onChange={e => setNewDevice({ ...newDevice, id: e.target.value })}
                placeholder="esp32-room-001" className="w-full px-3 py-2 rounded-[var(--radius-sm)] text-sm" />
            </div>
            <div className="flex-1">
              <label htmlFor="device-create-name" className="block text-[10px] text-[var(--text-disabled)] uppercase mb-1">{t('devices.nameLabel', 'Name')}</label>
              <input id="device-create-name" name="deviceName" value={newDevice.name} onChange={e => setNewDevice({ ...newDevice, name: e.target.value })}
                placeholder={t('devices.namePlaceholder', 'Living Room Sensor')} className="w-full px-3 py-2 rounded-[var(--radius-sm)] text-sm" />
            </div>
            <div className="flex-1">
              <label htmlFor="device-create-type" className="block text-[10px] text-[var(--text-disabled)] uppercase mb-1">{t('devices.typeLabel', 'Type')}</label>
              <select id="device-create-type" name="deviceType" value={newDevice.type} onChange={e => setNewDevice({ ...newDevice, type: e.target.value })}
                className="w-full px-3 py-2 rounded-[var(--radius-sm)] text-sm">
                <option>Generic</option><option>ESP32</option><option>NodeMCU</option><option>RPi</option><option>Arduino</option>
              </select>
            </div>
            <button onClick={handleCreate} className="px-4 py-2 rounded-[var(--radius-sm)] bg-[var(--emerald)] text-white text-sm font-medium">{t('devices.create', 'Create')}</button>
          </div>
        </Card>
      )}

      <div className="flex gap-3 mb-6">
        <div className="flex-1 relative">
          <Search size={16} aria-hidden="true" className="absolute left-4 rtl:left-auto rtl:right-4 top-1/2 -translate-y-1/2 text-[var(--text-disabled)]" />
          <input type="text" placeholder={t('devices.searchPlaceholder', 'Search devices…')} value={search} onChange={e => handleSearchChange(e.target.value)}
            aria-label={t('devices.searchPlaceholder', 'Search devices…')}
            className="w-full pl-11 rtl:pl-4 rtl:pr-11 pr-4 py-2.5 rounded-[var(--radius-sm)] text-sm" />
        </div>
        <select value={filter} onChange={e => handleFilterChange(e.target.value as any)} aria-label={t('devices.filterAll', 'All Status')}
          className="px-4 py-2.5 rounded-[var(--radius-sm)] text-sm">
          <option value="all">{t('devices.filterAll', 'All Status')}</option>
          <option value="online">{t('devices.status.online', 'Online')}</option>
          <option value="warning">{t('devices.status.warning', 'Warning')}</option>
          <option value="offline">{t('devices.status.offline', 'Offline')}</option>
        </select>
      </div>

      {loading ? (
        <Card className="text-center py-16 text-[var(--text-disabled)]">{t('devices.loading', 'Loading devices...')}</Card>
      ) : fetchError ? (
        <Card><ErrorState onRetry={loadDevices} /></Card>
      ) : devices.length === 0 ? (
        <Card className="text-center py-16">
          <div className="text-[var(--text-secondary)] text-lg font-medium mb-1">{t('devices.noDevicesTitle', 'No devices registered')}</div>
          <p className="text-[var(--text-disabled)] text-sm max-w-md mx-auto">
            {t('devices.noDevicesMessage', 'Devices auto-register when they send MQTT data, or you can add one manually above.')}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 grid-entrance">
          {filteredDevices.map((d) => (
            <Link key={d.id} to={`/devices/${d.id}`}
              className="card hover:border-[var(--emerald-glow)] cursor-pointer transition-colors group">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-[var(--radius-sm)] bg-[var(--emerald-dim)] text-[var(--emerald)] flex items-center justify-center">
                    <Cpu size={20} aria-hidden="true" />
                  </div>
                  <div>
                    <div className="font-semibold">{d.name}</div>
                    <div className="text-xs text-[var(--text-tertiary)] mt-0.5">{d.type}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Pill tone={statusMeta[d.status]?.tone || 'slate'}>
                    {statusMeta[d.status]?.icon} {t('devices.status.' + (statusMeta[d.status]?.label || d.status), statusMeta[d.status]?.label || d.status)}
                  </Pill>
                  <button onClick={(e) => { e.preventDefault(); e.stopPropagation(); setPendingDeleteId(d.id); }}
                    aria-label={t('devices.deleteAria', 'Delete device {id}', { id: d.id })}
                    className="md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 min-w-[44px] min-h-[44px] flex items-center justify-center p-1 rounded hover:bg-red-500/20 text-red-400 transition-opacity">
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="mt-5 flex items-center justify-between text-xs text-[var(--text-tertiary)]">
                <span className="px-2.5 py-1 rounded-lg bg-[var(--surface)]">{t('devices.idLabel', 'ID: {id}', { id: d.id })}</span>
                <span>{t('devices.lastSeen', 'Last seen: {time}', { time: timeSince(d.last_seen) })}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={pendingDeleteId !== null}
        title={t('confirm.deleteTitle', 'Delete this item?')}
        message={pendingDeleteId ? t('devices.deleteConfirm', 'Delete device {id}?', { id: pendingDeleteId }) : undefined}
        confirmLabel={t('confirm.delete', 'Delete')}
        onConfirm={() => pendingDeleteId && handleDelete(pendingDeleteId)}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
  );
}
