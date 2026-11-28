import { useState, useEffect } from 'react';
import { useI18n } from '../../lib/i18n';
import { apiClient } from '../../lib/api-client';
import { backendWs } from '../../lib/ws-client';
import { getProfile, type DeviceCategory } from '../../lib/device-profiles';
import { Card, SectionTitle, Pill } from '../ui';

const categoryTone: Record<DeviceCategory, 'emerald' | 'cyan' | 'blue' | 'violet'> = {
  MCU: 'emerald',
  Gateway: 'cyan',
  HTTP: 'blue',
  WebSocket: 'violet',
};
import {
  Cpu, Wifi, Signal, Activity, Zap, ZapOff, CheckCircle2, Clock, Copy,
  Settings, RefreshCw, Download, ShieldCheck, KeyRound,
} from 'lucide-react';

interface DeviceApiKeyState { hasKey: boolean; plaintext?: string; busy?: boolean; }
interface DeviceConfigState { loaded?: boolean; form?: { interval: number; sensors: Record<string, boolean> }; ack?: any; }
interface OtaState { status: string; percent: number; message: string; }

export default function ConnectedDeviceList({
  connectedDevices, selectedDevice, setSelectedDevice, getDeviceReadings,
  deviceHealth, actuatorStates, sendActuator, enforcementEnabled,
}: {
  connectedDevices: any[];
  selectedDevice: any;
  setSelectedDevice: (d: any) => void;
  getDeviceReadings: (id: string) => any;
  deviceHealth: Record<string, any>;
  actuatorStates: Record<string, Record<string, boolean>>;
  sendActuator: (deviceId: string, actuator: string, action: string) => void;
  enforcementEnabled?: boolean;
}) {
  const { t } = useI18n();
  const pending = connectedDevices.filter(d => d.status === 'pending').length;

  const [apiKeyStates, setApiKeyStates] = useState<Record<string, DeviceApiKeyState>>({});

  const issueKey = async (id: string) => {
    setApiKeyStates(prev => ({ ...prev, [id]: { ...prev[id], busy: true } }));
    try {
      const res = await apiClient.issueDeviceApiKey(id);
      setApiKeyStates(prev => ({ ...prev, [id]: { hasKey: true, plaintext: res?.apiKey || '', busy: false } }));
    } catch {
      setApiKeyStates(prev => ({ ...prev, [id]: { hasKey: false, busy: false } }));
    }
  };

  const revokeKey = async (id: string) => {
    setApiKeyStates(prev => ({ ...prev, [id]: { ...prev[id], busy: true } }));
    try {
      await apiClient.revokeDeviceApiKey(id);
      setApiKeyStates(prev => ({ ...prev, [id]: { hasKey: false, busy: false } }));
    } catch {
      setApiKeyStates(prev => ({ ...prev, [id]: { ...prev[id], busy: false } }));
    }
  };

  const copyApiKey = (id: string) => {
    const k = apiKeyStates[id]?.plaintext;
    if (k) navigator.clipboard?.writeText(k).catch(() => {});
  };

  const [configs, setConfigs] = useState<Record<string, DeviceConfigState>>({});
  const [otaStates, setOtaStates] = useState<Record<string, OtaState>>({});
  const [otaFiles, setOtaFiles] = useState<Record<string, string>>({});
  const [otaFileNames, setOtaFileNames] = useState<Record<string, string>>({});
  const [configBusy, setConfigBusy] = useState<Record<string, boolean>>({});
  const [otaBusy, setOtaBusy] = useState<Record<string, boolean>>({});
  const [otaVersion, setOtaVersion] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const id = selectedDevice?.id;
    if (!id || configs[id]?.loaded) return;
    apiClient.getDeviceConfig(id).then(res => {
      setConfigs(prev => ({
        ...prev,
        [id]: {
          loaded: true,
          form: {
            interval: res?.config?.interval ?? 15000,
            sensors: res?.config?.sensors || {},
          },
          ack: res?.lastConfigPush ? { applied: true, pushedAt: res.lastConfigPush } : undefined,
        },
      }));
    }).catch(() => {
      setConfigs(prev => ({ ...prev, [id]: { loaded: true, form: { interval: 15000, sensors: {} } } }));
    });
  }, [selectedDevice?.id]);

  useEffect(() => {
    const unsubOta = backendWs.onOtaStatus((data) => {
      if (data.device) {
        setOtaStates(prev => ({ ...prev, [data.device]: { status: data.state || 'unknown', percent: data.percent ?? 0, message: data.message || '' } }));
      }
    });
    const unsubAck = backendWs.onConfigAck((data) => {
      if (data.device) {
        setConfigs(prev => ({ ...prev, [data.device]: { ...prev[data.device], ack: data } }));
      }
    });
    return () => { unsubOta(); unsubAck(); };
  }, []);

  const applyConfig = async (id: string) => {
    const form = configs[id]?.form;
    if (!form) return;
    setConfigBusy(prev => ({ ...prev, [id]: true }));
    try {
      await apiClient.sendDeviceConfig(id, { interval: form.interval, sensors: form.sensors });
      setConfigs(prev => ({ ...prev, [id]: { ...prev[id], ack: { applied: true, message: t('deviceConnection.status.pushedAwaitingAck', 'Pushed — awaiting device ACK') } } }));
    } catch (err: any) {
      setConfigs(prev => ({ ...prev, [id]: { ...prev[id], ack: { applied: false, message: err?.message } } }));
    } finally {
      setConfigBusy(prev => ({ ...prev, [id]: false }));
    }
  };

  const onOtaFile = (id: string, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = String(reader.result).split(',')[1] || '';
      setOtaFiles(prev => ({ ...prev, [id]: b64 }));
      setOtaFileNames(prev => ({ ...prev, [id]: file.name }));
      setOtaStates(prev => ({ ...prev, [id]: { status: 'idle', percent: 0, message: t('deviceConnection.status.fileReady', '{name} ready ({chars} b64 chars)', { name: file.name, chars: b64.length.toLocaleString() }) } }));
    };
    reader.readAsDataURL(file);
  };

  const pushOta = async (id: string) => {
    const b64 = otaFiles[id];
    if (!b64) return;
    setOtaBusy(prev => ({ ...prev, [id]: true }));
    setOtaStates(prev => ({ ...prev, [id]: { status: 'pushing', percent: 0, message: t('deviceConnection.status.otaSending', 'Sending firmware chunks over MQTT…') } }));
    try {
      const res = await apiClient.pushOta(id, b64, otaVersion || undefined);
      setOtaStates(prev => ({ ...prev, [id]: { status: 'queued', percent: 0, message: t('deviceConnection.status.otaSent', '{count} chunks sent — awaiting device status…', { count: res.totalChunks }) } }));
    } catch (err: any) {
      setOtaStates(prev => ({ ...prev, [id]: { status: 'error', percent: 0, message: err?.message } }));
    } finally {
      setOtaBusy(prev => ({ ...prev, [id]: false }));
    }
  };

  const otaTone = (s: string): 'emerald' | 'amber' | 'rose' | 'slate' => {
    if (s === 'done' || s === 'success') return 'emerald';
    if (s === 'progress' || s === 'begin' || s === 'pushing' || s === 'queued') return 'amber';
    if (s === 'error' || s === 'failed') return 'rose';
    return 'slate';
  };

  const copyExample = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Card>
      <SectionTitle className="flex items-center gap-2"><Cpu size={18} className="text-[var(--emerald)]" /> {t('deviceConnection.section.connectedDevices', 'Connected Devices')}</SectionTitle>
      <div className="text-xs text-[var(--text-tertiary)] mb-4">
        {connectedDevices.length === 0
          ? t('deviceConnection.emptyState.noDevices', 'None yet — link the broker and a device will appear the moment it sends real data.')
          : t('deviceConnection.listSummary', '{count} device(s) · {pending} pending first reading', { count: connectedDevices.length, pending })}
      </div>

      <div className="space-y-3">
        {connectedDevices.map(d => {
          const dp = getProfile(d.type);
          const readings = getDeviceReadings(d.id);
          const health = deviceHealth[d.id];
          const actState = actuatorStates[d.id] || {};
          const isSelected = selectedDevice?.id === d.id;

          return (
            <div key={d.id}
              className={`rounded-[var(--radius-md)] border transition ${isSelected ? 'border-[var(--emerald-glow)] bg-[var(--emerald-dim)]' : 'border-[var(--border)] bg-[var(--surface)]'}`}
            >
              <button onClick={() => setSelectedDevice(d)} className="w-full text-left p-3">
                <div className="flex items-center justify-between">
                  <div className="font-medium">{d.name}</div>
                  {d.status === 'connected'
                    ? <Pill tone="emerald"><CheckCircle2 size={12} /> {t('deviceConnection.status.connected', 'connected')}</Pill>
                    : <Pill tone="amber"><Clock size={12} /> {t('deviceConnection.status.pending', 'pending')}</Pill>}
                </div>
                <div className="text-xs text-[var(--text-tertiary)] mt-1 flex items-center gap-2 flex-wrap">
                  <Pill tone={categoryTone[dp.category]}>{dp.category}</Pill>
                  <Pill tone={dp.protocol === 'MQTT' ? 'emerald' : dp.protocol === 'HTTP' ? 'blue' : 'violet'}>{dp.protocol}</Pill>
                  <span>{t('deviceConnection.label.lastSeen', 'last seen {time}', { time: new Date(d.lastSeen).toLocaleTimeString() })}</span>
                </div>
              </button>

              {health && health.rssi != null && (
                <div className="px-3 pb-2 flex flex-wrap gap-3 text-[10px] text-[var(--text-secondary)]">
                  <span className="flex items-center gap-1"><Signal size={10} /> {t('deviceConnection.label.rssi', 'RSSI: {value} dBm', { value: health.rssi })}</span>
                  <span className="flex items-center gap-1"><Activity size={10} /> {t('deviceConnection.label.heapHealth', 'Heap: ')}{health.free_heap ? `${(health.free_heap / 1024).toFixed(0)}KB` : '?'}</span>
                  <span className="flex items-center gap-1"><Clock size={10} /> {t('deviceConnection.label.uptimeHealth', 'Uptime: ')}{health.uptime_seconds ? `${Math.floor(health.uptime_seconds / 60)}m` : '?'}</span>
                  {health.firmware_version && <span className="flex items-center gap-1"><Cpu size={10} /> {t('deviceConnection.label.fwHealth', 'FW: ')}{health.firmware_version}</span>}
                  {health.ip_address && <span className="flex items-center gap-1"><Wifi size={10} /> {health.ip_address}</span>}
                </div>
              )}

              {readings && (
                <div className="px-3 pb-2 flex flex-wrap gap-1.5">
                  {Object.entries(readings.sensors).slice(0, 8).map(([k, v]) => (
                    <span key={k} className="text-[10px] px-2 py-0.5 rounded-full bg-black/30 text-[var(--text-secondary)] font-mono">{k}: {typeof v === 'number' ? v.toFixed(1) : String(v)}</span>
                  ))}
                </div>
              )}

              {isSelected && dp.sensors.length > 0 && (
                <div className="px-3 pb-3 border-t border-[var(--border)] pt-2 mt-1">
                  <div className="text-[10px] text-[var(--text-tertiary)] mb-1.5">{t('deviceConnection.label.actuators', 'Actuators')}</div>
                  <div className="flex gap-2">
                    {['relay1', 'relay2', 'led'].map(a => {
                      const isOn = actState[a] ?? false;
                      return (
                        <button
                          key={a}
                          onClick={() => sendActuator(d.id, a, isOn ? 'off' : 'on')}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-medium border transition ${
                            isOn ? 'bg-[var(--amber-dim)] border-[var(--amber)] text-[var(--amber)]' : 'border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--text-secondary)]'
                          }`}
                        >
                          {isOn ? <Zap size={12} /> : <ZapOff size={12} />}
                          {a.toUpperCase()}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {isSelected && (
                <div className="px-3 pb-3 border-t border-[var(--border)] pt-2 mt-1">
                  <div className="text-[10px] text-[var(--text-tertiary)] mb-1.5 flex items-center gap-1.5">
                    <KeyRound size={10} /> {t('deviceConnection.section.deviceApiKey', 'Device API Key')}
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Pill tone={apiKeyStates[d.id]?.hasKey ? 'emerald' : 'slate'}>
                      {apiKeyStates[d.id]?.hasKey ? t('deviceConnection.status.keySet', 'key set') : t('deviceConnection.status.noKey', 'no key')}
                    </Pill>
                    <button
                      onClick={() => issueKey(d.id)}
                      disabled={apiKeyStates[d.id]?.busy || apiKeyStates[d.id]?.hasKey}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-medium border transition disabled:opacity-50 bg-[var(--emerald-dim)] border-[var(--emerald-glow)] text-[var(--emerald)]"
                    >
                      <KeyRound size={12} /> {apiKeyStates[d.id]?.busy ? t('deviceConnection.button.issuing', 'Issuing…') : t('deviceConnection.button.issueKey', 'Issue key')}
                    </button>
                    {apiKeyStates[d.id]?.hasKey && (
                      <button onClick={() => revokeKey(d.id)} disabled={apiKeyStates[d.id]?.busy} className="flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-medium border border-[var(--rose-dim)] text-[var(--rose)] transition disabled:opacity-50">
                        {t('deviceConnection.button.revoke', 'Revoke')}
                      </button>
                    )}
                  </div>
                  {apiKeyStates[d.id]?.plaintext && (
                    <div className="mt-2 flex items-center gap-2">
                      <code className="flex-1 text-[10px] font-mono bg-black/40 border border-[var(--border)] rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[var(--amber)] break-all">{apiKeyStates[d.id].plaintext}</code>
                      <button onClick={() => copyApiKey(d.id)} className="text-[var(--text-tertiary)] hover:text-[var(--emerald)] transition" title={t('deviceConnection.title.copy', 'Copy')}><Copy size={14} /></button>
                    </div>
                  )}
                  {enforcementEnabled && (
                    <div className="mt-1.5 text-[10px] text-[var(--amber)] flex items-center gap-1">
                      <ShieldCheck size={10} /> {t('deviceConnection.description.authEnforced', 'Device auth is enforced — HTTP devices must send this key in X-Api-Key.')}
                    </div>
                  )}
                </div>
              )}

              {isSelected && dp.protocol === 'MQTT' && (
                <div className="px-3 pb-3 border-t border-[var(--border)] pt-2 mt-1">
                  <div className="text-[10px] text-[var(--text-tertiary)] mb-1.5 flex items-center gap-1.5">
                    <Settings size={10} /> {t('deviceConnection.section.runtimeConfig', 'Runtime Config (MQTT push)')}
                  </div>
                  {configs[d.id]?.form && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-[10px] text-[var(--text-secondary)]">{t('deviceConnection.label.interval', 'Interval (ms)')}</label>
                      <input type="number" value={configs[d.id].form?.interval ?? 15000}
                        onChange={e => setConfigs(prev => ({ ...prev, [d.id]: { ...prev[d.id], form: { ...(prev[d.id]?.form || { interval: 15000, sensors: {} }), interval: Number(e.target.value) } } }))}
                        className="w-28 px-2 py-1 rounded-[var(--radius-sm)] text-xs font-mono" />
                      {['tmp', 'hum', 'pm25', 'co2', 'ph', 'tds', 'sm'].map(sk => {
                        const enabled = configs[d.id].form?.sensors?.[sk];
                        return (
                          <button key={sk}
                            onClick={() => setConfigs(prev => ({ ...prev, [d.id]: { ...prev[d.id], form: { ...(prev[d.id]?.form || { interval: 15000, sensors: {} }), sensors: { ...(prev[d.id]?.form?.sensors || {}), [sk]: !enabled } } } }))}
                            className={`px-2 py-1 rounded-full text-[10px] border transition ${enabled ? 'bg-[var(--emerald-dim)] border-[var(--emerald-glow)] text-[var(--emerald)]' : 'border-[var(--border)] text-[var(--text-secondary)]'}`}>
                            {sk.toUpperCase()}
                          </button>
                        );
                      })}
                      <button onClick={() => applyConfig(d.id)} disabled={configBusy[d.id]}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-medium border transition disabled:opacity-50 bg-[var(--emerald-dim)] border-[var(--emerald-glow)] text-[var(--emerald)]">
                        <Settings size={12} /> {configBusy[d.id] ? t('deviceConnection.button.pushing', 'Pushing…') : t('deviceConnection.button.applyConfig', 'Apply config')}
                      </button>
                    </div>
                  )}
                  {configs[d.id]?.ack && (
                    <div className="mt-1.5 text-[10px] flex items-center gap-1">
                      {configs[d.id].ack.applied || configs[d.id].ack.accepted ? (
                        <span className="text-[var(--emerald)] flex items-center gap-1"><CheckCircle2 size={10} /> {configs[d.id].ack.message || t('deviceConnection.status.configAccepted', 'Config accepted by device')}</span>
                      ) : (
                        <span className="text-[var(--rose)] flex items-center gap-1">{t('deviceConnection.status.pushFailed', 'Push failed: {message}', { message: configs[d.id].ack.message })}</span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {isSelected && dp.protocol === 'MQTT' && (
                <div className="px-3 pb-3 border-t border-[var(--border)] pt-2 mt-1">
                  <div className="text-[10px] text-[var(--text-tertiary)] mb-1.5 flex items-center gap-1.5">
                    <RefreshCw size={10} /> {t('deviceConnection.section.firmwareUpdate', 'Firmware Update (MQTT OTA)')}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-[10px] text-[var(--text-secondary)]">{t('deviceConnection.label.version', 'Version')}</label>
                    <input value={otaVersion} onChange={e => setOtaVersion(e.target.value)} placeholder="v1.0.0" className="w-24 px-2 py-1 rounded-[var(--radius-sm)] text-xs font-mono" />
                    <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-medium border cursor-pointer transition text-[var(--text-secondary)] hover:border-[var(--text-secondary)]">
                      <Download size={12} /> {otaFileNames[d.id] || t('deviceConnection.button.chooseBin', 'Choose .bin')}
                      <input type="file" accept=".bin,application/octet-stream" className="hidden" onChange={e => onOtaFile(d.id, e.target.files?.[0])} />
                    </label>
                    <button onClick={() => pushOta(d.id)} disabled={otaBusy[d.id] || !otaFiles[d.id]}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-[11px] font-medium border transition disabled:opacity-50 bg-[var(--amber-dim)] border-[var(--amber)] text-[var(--amber)]">
                      <RefreshCw size={12} className={otaBusy[d.id] ? 'animate-spin' : ''} /> {otaBusy[d.id] ? t('deviceConnection.button.pushing', 'Pushing…') : t('deviceConnection.button.pushOta', 'Push OTA')}
                    </button>
                    {otaStates[d.id] && (
                      <Pill tone={otaTone(otaStates[d.id].status)}>
                        {otaStates[d.id].status}
                        {otaStates[d.id].percent > 0 && otaStates[d.id].percent < 100 ? ` ${otaStates[d.id].percent}%` : ''}
                      </Pill>
                    )}
                  </div>
                  {otaStates[d.id]?.message && (
                    <div className="mt-1.5 text-[10px] text-[var(--text-tertiary)] break-all">{otaStates[d.id].message}</div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {connectedDevices.length === 0 && (
          <div className="text-center text-[var(--text-disabled)] text-sm py-10 border border-dashed border-[var(--border)] rounded-[var(--radius-md)]">
            {t('deviceConnection.emptyState.awaitingData', 'Awaiting real device data…')}
          </div>
        )}
      </div>
    </Card>
  );
}
