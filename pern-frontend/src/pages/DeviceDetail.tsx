import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router';
import { apiClient } from '../lib/api-client';
import { SENSOR_TYPES } from '../lib/constants';
import { PageHeader, Pill, Card } from '../components/ui';
import ProvenanceBadge from '../components/ProvenanceBadge';
import { showToast } from '../components/Toast';
import ConfirmDialog from '../components/ConfirmDialog';
import { ArrowLeft, Wifi, Clock, Cpu, MapPin, Settings, Trash2, Activity, AlertTriangle } from 'lucide-react';
import { useI18n } from '../lib/i18n';

export default function DeviceDetailPage() {
  const { t } = useI18n();
  const { deviceId } = useParams();
  const navigate = useNavigate();
  const [device, setDevice] = useState<any>(null);
  const [readings, setReadings] = useState<any[]>([]);
  const [metadata, setMetadata] = useState<any>(null);
  const [healthStatus, setHealthStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: '', type: '', status: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!deviceId) return;
    setLoading(true);
    Promise.all([
      apiClient.getDevice(deviceId).catch(() => null),
      apiClient.getDeviceReadings(deviceId).catch(() => []),
      apiClient.getDeviceHealthStatus(deviceId).catch(() => null),
    ]).then(([dev, rds, hs]) => {
      setDevice(dev);
      if (dev) setForm({ name: dev.name || dev.id, type: dev.type || '', status: dev.status || 'online' });
      setReadings(Array.isArray(rds) ? rds : []);
      if (dev?.metadata) setMetadata(dev.metadata);
      setHealthStatus(hs);
    }).finally(() => setLoading(false));
  }, [deviceId]);

  const handleSave = async () => {
    if (!deviceId) return;
    try {
      await apiClient.updateDevice(deviceId, form);
      setEditing(false);
      const dev = await apiClient.getDevice(deviceId).catch(() => null);
      setDevice(dev);
      showToast(t('deviceDetail.saved', 'Device saved'), 'success');
    } catch (err) {
      console.error('Failed to save device:', err);
      showToast(t('deviceDetail.saveFailed', 'Failed to save device'), 'error');
    }
  };

  const handleDelete = async () => {
    if (!deviceId) return;
    try {
      await apiClient.deleteDevice(deviceId);
      setConfirmDelete(false);
      navigate('/devices');
    } catch (err) {
      console.error('Failed to delete device:', err);
      showToast(t('deviceDetail.deleteFailed', 'Failed to delete device'), 'error');
    }
  };

  if (loading) return <Card className="max-w-[900px] mx-auto mt-8 text-center py-16 text-[var(--text-disabled)]">{t('deviceDetail.loading', 'Loading...')}</Card>;
  if (!device) return <Card className="max-w-[900px] mx-auto mt-8 text-center py-16">{t('deviceDetail.notFound', 'Device not found')}</Card>;

  const timeSince = (dateStr: string) => {
    const ms = Date.now() - new Date(dateStr).getTime();
    if (ms < 60000) return t('deviceDetail.timeJustNow', 'just now');
    if (ms < 3600000) return t('deviceDetail.timeMinutesAgo', '{n}m ago', { n: Math.floor(ms / 60000) });
    if (ms < 86400000) return t('deviceDetail.timeHoursAgo', '{n}h ago', { n: Math.floor(ms / 3600000) });
    return t('deviceDetail.timeDaysAgo', '{n}d ago', { n: Math.floor(ms / 86400000) });
  };

  return (
    <div className="max-w-[900px] mx-auto">
      <button onClick={() => navigate('/devices')} aria-label={t('deviceDetail.back', 'Back to Devices')} className="flex items-center gap-2 text-sm text-[var(--text-disabled)] hover:text-[var(--text-primary)] mb-4">
        <ArrowLeft size={14} /> {t('deviceDetail.back', 'Back to Devices')}
      </button>

      <PageHeader
        title={device.name || device.id}
        subtitle={device.type}
        right={
          <div className="flex items-center gap-2">
            <Pill tone={device.status === 'online' ? 'emerald' : device.status === 'warning' ? 'amber' : 'rose'}>
              <Wifi size={12} /> {t('deviceDetail.status.' + device.status, device.status)}
            </Pill>
            <button onClick={() => setEditing(!editing)} aria-label={t('deviceDetail.editAria', 'Edit device')} className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-[var(--radius-sm)] hover:bg-[var(--surface)] text-[var(--text-secondary)]">
              <Settings size={16} aria-hidden="true" />
            </button>
            <button onClick={() => setConfirmDelete(true)} aria-label={t('deviceDetail.deleteAria', 'Delete device')} className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 rounded-[var(--radius-sm)] hover:bg-red-500/20 text-red-400">
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </div>
        }
      />

      {editing ? (
        <Card className="mb-6">
          <div className="font-semibold mb-3">{t('deviceDetail.editTitle', 'Edit Device')}</div>
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <label htmlFor="device-edit-name" className="block text-[10px] text-[var(--text-disabled)] uppercase mb-1">{t('deviceDetail.nameLabel', 'Name')}</label>
              <input id="device-edit-name" name="deviceName" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 rounded-[var(--radius-sm)] text-sm" />
            </div>
            <div className="flex-1">
              <label htmlFor="device-edit-type" className="block text-[10px] text-[var(--text-disabled)] uppercase mb-1">{t('deviceDetail.typeLabel', 'Type')}</label>
              <input id="device-edit-type" name="deviceType" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}
                className="w-full px-3 py-2 rounded-[var(--radius-sm)] text-sm" />
            </div>
            <div className="flex-1">
              <label htmlFor="device-edit-status" className="block text-[10px] text-[var(--text-disabled)] uppercase mb-1">{t('deviceDetail.statusLabel', 'Status')}</label>
              <select id="device-edit-status" name="deviceStatus" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2 rounded-[var(--radius-sm)] text-sm">
                <option value="online">{t('deviceDetail.status.online', 'Online')}</option>
                <option value="warning">{t('deviceDetail.status.warning', 'Warning')}</option>
                <option value="offline">{t('deviceDetail.status.offline', 'Offline')}</option>
              </select>
            </div>
            <button onClick={handleSave} className="px-4 py-2 rounded-[var(--radius-sm)] bg-[var(--emerald)] text-white text-sm font-medium">{t('deviceDetail.save', 'Save')}</button>
          </div>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {[
          { label: t('deviceDetail.statDeviceId', 'Device ID'), value: device.id, icon: <Cpu size={14} /> },
          { label: t('deviceDetail.statType', 'Type'), value: device.type, icon: <Cpu size={14} /> },
          { label: t('deviceDetail.statStatus', 'Status'), value: device.status, icon: <Wifi size={14} /> },
          { label: t('deviceDetail.statLastSeen', 'Last Seen'), value: timeSince(device.last_seen), icon: <Clock size={14} /> },
        ].map(({ label, value, icon }) => (
          <Card key={label}>
            <div className="flex items-center gap-2 text-[var(--text-disabled)] text-[10px] uppercase mb-1">{icon} {label}</div>
            <div className="font-semibold text-sm">{value}</div>
          </Card>
        ))}
      </div>

      {healthStatus && (
        <Card className="mb-6">
          <div className="flex items-center gap-2 font-semibold mb-3">
            <Activity size={14} /> {t('deviceDetail.healthStatus', 'Health Status')}
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">{t('deviceDetail.connection', 'Connection')}</div>
              <Pill tone={healthStatus.connection?.state === 'ONLINE' ? 'emerald' : healthStatus.connection?.state === 'OFFLINE' ? 'rose' : 'amber'}>
                {healthStatus.connection?.state || 'UNKNOWN'}
              </Pill>
              {healthStatus.connection?.secondsSinceLastSeen != null && (
                <div className="text-[10px] text-[var(--text-tertiary)] mt-1">
                  {healthStatus.connection.secondsSinceLastSeen}s ago
                </div>
              )}
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">{t('deviceDetail.measurementHealth', 'Measurement Health')}</div>
              <Pill tone={healthStatus.measurementHealth?.state === 'HEALTHY' ? 'emerald' : healthStatus.measurementHealth?.state === 'DEGRADED' ? 'amber' : 'rose'}>
                {healthStatus.measurementHealth?.state || 'UNKNOWN'}
              </Pill>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">{t('deviceDetail.administrative', 'Administrative')}</div>
              <Pill tone={healthStatus.administrative?.state === 'ACTIVE' ? 'emerald' : 'amber'}>
                {healthStatus.administrative?.state || 'ACTIVE'}
              </Pill>
            </div>
            <div>
              <div className="text-[10px] text-[var(--text-disabled)] uppercase mb-1">{t('deviceDetail.overall', 'Overall')}</div>
              <Pill tone={healthStatus.overall?.state === 'ONLINE' || healthStatus.overall?.state === 'HEALTHY' ? 'emerald' : healthStatus.overall?.state === 'DEGRADED' ? 'amber' : 'rose'}>
                {healthStatus.overall?.state || 'UNKNOWN'}
              </Pill>
            </div>
          </div>
          {healthStatus.measurementHealth?.reasons?.length > 0 && (
            <div className="space-y-1 mb-3">
              {healthStatus.measurementHealth.reasons.map((r: any, i: number) => (
                <div key={i} className="text-xs text-[var(--amber)] flex items-start gap-2">
                  <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                  <span>{r.message || r.code}</span>
                  {r.invalidCount != null && (
                    <span className="text-[var(--text-disabled)]">
                      ({r.invalidCount} invalid / {r.validCount} valid, {Math.round((r.invalidRatio || 0) * 100)}%)
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="text-[10px] text-[var(--text-disabled)]">
            {t('deviceDetail.dataSufficiency', 'Data sufficiency')}: {healthStatus.dataSufficiency || 'UNKNOWN'} · 
            {t('deviceDetail.evaluatedAt', 'Evaluated')}: {healthStatus.evaluatedAt ? new Date(healthStatus.evaluatedAt).toLocaleString() : '—'}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button
              onClick={async () => {
                if (!deviceId) return;
                try {
                  await apiClient.updateDeviceStatus(deviceId, 'maintenance', 'Manual maintenance');
                  const hs = await apiClient.getDeviceHealthStatus(deviceId).catch(() => null);
                  setHealthStatus(hs);
                  showToast(t('deviceDetail.maintenanceSet', 'Device set to maintenance'), 'success');
                } catch (err) {
                  showToast(t('deviceDetail.statusFailed', 'Failed to update status'), 'error');
                }
              }}
              className="px-3 py-1.5 rounded-[var(--radius-sm)] bg-[var(--amber-dim)] text-[var(--amber)] text-xs font-medium hover:bg-[var(--amber)]/20 transition-colors"
            >
              {t('deviceDetail.setMaintenance', 'Set Maintenance')}
            </button>
            <button
              onClick={async () => {
                if (!deviceId) return;
                try {
                  await apiClient.updateDeviceStatus(deviceId, 'active');
                  const hs = await apiClient.getDeviceHealthStatus(deviceId).catch(() => null);
                  setHealthStatus(hs);
                  showToast(t('deviceDetail.activeSet', 'Device set to active'), 'success');
                } catch (err) {
                  showToast(t('deviceDetail.statusFailed', 'Failed to update status'), 'error');
                }
              }}
              className="px-3 py-1.5 rounded-[var(--radius-sm)] bg-[var(--emerald-dim)] text-[var(--emerald)] text-xs font-medium hover:bg-[var(--emerald)]/20 transition-colors"
            >
              {t('deviceDetail.setActive', 'Set Active')}
            </button>
          </div>
        </Card>
      )}

      {metadata && (
        <Card className="mb-6">
          <div className="flex items-center gap-2 font-semibold mb-3"><MapPin size={14} /> {t('deviceDetail.metadata', 'Metadata')}</div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {metadata.location_lat && <div><span className="text-[var(--text-disabled)]">{t('deviceDetail.latLabel', 'Lat:')}</span> {metadata.location_lat}</div>}
            {metadata.location_lng && <div><span className="text-[var(--text-disabled)]">{t('deviceDetail.lngLabel', 'Lng:')}</span> {metadata.location_lng}</div>}
            {metadata.firmware_version && <div><span className="text-[var(--text-disabled)]">{t('deviceDetail.firmwareLabel', 'Firmware:')}</span> {metadata.firmware_version}</div>}
            {metadata.source_type && <div><span className="text-[var(--text-disabled)]">{t('deviceDetail.sourceTypeLabel', 'Source Type:')}</span> {metadata.source_type}</div>}
            {metadata.installed_at && <div><span className="text-[var(--text-disabled)]">{t('deviceDetail.installedAtLabel', 'Installed:')}</span> {new Date(metadata.installed_at).toLocaleDateString()}</div>}
            {metadata.owner_org && metadata.owner_org !== 'default' && <div><span className="text-[var(--text-disabled)]">{t('deviceDetail.ownerOrgLabel', 'Organization:')}</span> {metadata.owner_org}</div>}
            {metadata.description && <div className="col-span-2"><span className="text-[var(--text-disabled)]">{t('deviceDetail.descriptionLabel', 'Description:')}</span> {metadata.description}</div>}
          </div>
        </Card>
      )}

      <Card>
        <div className="font-semibold mb-3">{t('deviceDetail.recentReadings', 'Recent Readings ({count})', { count: readings.length })}</div>
        {readings.length === 0 ? (
          <div className="text-[var(--text-disabled)] text-sm py-4 text-center">{t('deviceDetail.noReadings', 'No readings recorded yet')}</div>
        ) : (
          <div className="max-h-[400px] overflow-y-auto space-y-2">
            {readings.slice(0, 50).map((r) => (
              <div key={`${r.recordedAt || r.recorded_at}-${r.id || r.index || Math.random()}`} className="flex items-center justify-between gap-2 py-2 px-3 rounded-[var(--radius-sm)] bg-[var(--surface)] text-xs">
                <span className="text-[var(--text-secondary)]">{new Date(r.recordedAt || r.recorded_at).toLocaleString()}</span>
                <ProvenanceBadge value={r.provenance} source={r.source} />
                <span className="font-mono text-[var(--text-secondary)]">
                  {r.sensors && typeof r.sensors === 'object'
                    ? Object.entries(r.sensors).map(([k, v]) => {
                        const meta = SENSOR_TYPES[k as keyof typeof SENSOR_TYPES];
                        return `${meta?.name ?? k}: ${typeof v === 'number' ? v.toFixed(1) : v}${meta?.unit ? ' ' + meta.unit : ''}`;
                      }).join(' Â· ')
                    : 'â€”'}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
      <ConfirmDialog
        open={confirmDelete}
        title={t('confirm.deleteTitle', 'Delete this item?')}
        message={t('deviceDetail.deleteConfirm', 'Delete this device permanently?')}
        confirmLabel={t('confirm.delete', 'Delete')}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
