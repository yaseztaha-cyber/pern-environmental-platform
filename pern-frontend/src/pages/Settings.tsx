import { useState, useEffect, useCallback } from 'react';
import { testNtfyNotification } from '../lib/ntfy';
const isLogtoConfigured = false;
import { useAuth } from '../lib/auth-context';
import { useOrganization } from '../lib/organization-context';
import { useI18n } from '../lib/i18n';
import { PageHeader, Card, Pill, Btn, SectionTitle, Toggle, LoadingState } from '../components/ui';
import { Skeleton } from '../components/Skeleton';
import ConfirmDialog from '../components/ConfirmDialog';
import type { UserRole } from '../lib/roles';
import { ROLE_LABELS } from '../lib/roles';
import { useAnimationsEnabled } from '../hooks/useAnimationsEnabled';
import {
  Shield, Bell, Wifi, User, Palette, Zap, Server,
  Sun, Moon, MonitorSmartphone, BarChart3,
  CheckCircle2, AlertTriangle, KeyRound, Sliders,
  History, Database, Building2, Eye, Image,
  ShieldCheck, ShieldOff,
} from 'lucide-react';

import { apiClient } from '../lib/api-client';

const API = import.meta.env.VITE_API_URL || '';

/* ---------- Merged from pages/Sessions.tsx (Sessions tab) ---------- */

interface SessionRow {
  id: string;
  user_id: string;
  user_agent: string;
  ip: string;
  created_at: string;
  last_active_at: string;
  revoked: boolean;
}

function SessionsPanel() {
  const { t } = useI18n();
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [revoking, setRevoking] = useState<string | null>(null);

  const getToken = () => {
    try { return sessionStorage.getItem('pern_auth_token') || ''; } catch { return ''; }
  };

  const fetchSessions = useCallback(async () => {
    try {
      const token = getToken();
      const res = await fetch(`${API}/api/auth/sessions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSessions(Array.isArray(data) ? data : []);
      }
    } catch { /* ignore */ }
    setLoading(false);
  }, []);

  useEffect(() => { fetchSessions(); }, [fetchSessions]);

  const handleRevoke = async (id: string) => {
    setRevoking(id);
    try {
      const token = getToken();
      await fetch(`${API}/api/auth/sessions/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      fetchSessions();
    } catch { /* ignore */ }
    setRevoking(null);
  };

  const activeSessions = sessions.filter(s => !s.revoked);
  const revokedSessions = sessions.filter(s => s.revoked);

  if (loading) return <LoadingState />;

  return (
    <div>
      <Card className="p-6 mb-6">
        <div className="flex items-center gap-2 mb-4">
          <AlertTriangle size={16} className="text-[var(--amber)]" />
          <span className="text-sm text-[var(--text-secondary)]">{t('sessions.warning', 'Revoking a session will immediately log out that device.')}</span>
        </div>
      </Card>

      <Card className="overflow-hidden mb-6">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-[var(--text-tertiary)] text-left">
              <th className="px-4 py-3 font-medium">{t('sessions.ip', 'IP')}</th>
              <th className="px-4 py-3 font-medium">{t('sessions.userAgent', 'User Agent')}</th>
              <th className="px-4 py-3 font-medium">{t('sessions.created', 'Created')}</th>
              <th className="px-4 py-3 font-medium">{t('sessions.lastActive', 'Last Active')}</th>
              <th className="px-4 py-3 font-medium text-right">{t('sessions.action', 'Action')}</th>
            </tr>
          </thead>
          <tbody>
            {activeSessions.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-[var(--text-tertiary)]">{t('sessions.noActive', 'No active sessions')}</td></tr>
            )}
            {activeSessions.map((s, i) => (
              <tr key={s.id} className={`border-b border-[var(--border)] ${i === 0 ? 'bg-[var(--emerald)]/5' : ''}`}>
                <td className="px-4 py-3 font-mono text-xs">{s.ip || '—'}</td>
                <td className="px-4 py-3 text-xs max-w-[250px] truncate">{s.user_agent || '—'}</td>
                <td className="px-4 py-3 text-xs">{s.created_at ? new Date(s.created_at).toLocaleString() : '—'}</td>
                <td className="px-4 py-3 text-xs">{s.last_active_at ? new Date(s.last_active_at).toLocaleString() : '—'}</td>
                <td className="px-4 py-3 text-right">
                  <Btn
                    variant="danger"
                    size="sm"
                    onClick={() => handleRevoke(s.id)}
                    disabled={revoking === s.id}
                  >
                    {revoking === s.id ? t('common.revoking', 'Revoking...') : t('sessions.revoke', 'Revoke')}
                  </Btn>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {revokedSessions.length > 0 && (
        <>
          <h3 className="section-label mb-3">{t('sessions.revoked', 'Revoked Sessions')}</h3>
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-[var(--text-tertiary)] text-left">
                  <th className="px-4 py-3 font-medium">{t('sessions.ip', 'IP')}</th>
                  <th className="px-4 py-3 font-medium">{t('sessions.userAgent', 'User Agent')}</th>
                  <th className="px-4 py-3 font-medium">{t('sessions.created', 'Created')}</th>
                  <th className="px-4 py-3 font-medium">{t('sessions.status', 'Status')}</th>
                </tr>
              </thead>
              <tbody>
                {revokedSessions.map((s) => (
                  <tr key={s.id} className="border-b border-[var(--border)] opacity-60">
                    <td className="px-4 py-3 font-mono text-xs">{s.ip || '—'}</td>
                    <td className="px-4 py-3 text-xs max-w-[250px] truncate">{s.user_agent || '—'}</td>
                    <td className="px-4 py-3 text-xs">{s.created_at ? new Date(s.created_at).toLocaleString() : '—'}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-[var(--rose-dim)] text-[var(--rose)]">
                        {t('sessions.revokedLabel', 'Revoked')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}

/* ---------- Merged from pages/TwoFactorSetup.tsx (Security tab) ---------- */

function TwoFactorPanel() {
  const { t } = useI18n();
  const [status, setStatus] = useState<'idle' | 'qr' | 'verifying' | 'enabled' | 'disabling'>('idle');
  const [qrCode, setQrCode] = useState('');
  const [secret, setSecret] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const getToken = () => {
    try { return localStorage.getItem('pern_access_token') || ''; } catch { return ''; }
  };

  const fetchStatus = useCallback(async () => {
    try {
      const token = getToken();
      if (!token) return;
      const res = await fetch(`${API}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.twoFactorEnabled) setStatus('enabled');
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  const handleSetup = async () => {
    setError('');
    setSuccess('');
    setLoading(true);
    try {
      const token = getToken();
      const res = await fetch(`${API}/api/auth/2fa/setup`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Setup failed');
      setQrCode(data.qrCode);
      setSecret(data.secret);
      setStatus('qr');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Setup failed');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    if (!code || code.length !== 6) {
      setError('Enter a valid 6-digit code');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const token = getToken();
      const res = await fetch(`${API}/api/auth/2fa/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Verification failed');
      setSuccess(t('twoFa.success'));
      setStatus('enabled');
      setCode('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDisable = async () => {
    if (!code || code.length !== 6) {
      setError('Enter a valid 6-digit code to disable');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const token = getToken();
      const res = await fetch(`${API}/api/auth/2fa/disable`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Disable failed');
      setSuccess(t('twoFa.disabled'));
      setStatus('idle');
      setCode('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Disable failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in max-w-2xl">
      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-[var(--radius-sm)] bg-[var(--emerald-dim)] flex items-center justify-center">
            {status === 'enabled' ? <ShieldCheck size={20} className="text-[var(--emerald)]" /> : <Shield size={20} className="text-[var(--text-tertiary)]" />}
          </div>
          <div>
            <div className="text-sm font-medium">{t(status === 'enabled' ? 'twoFa.enabled' : 'twoFa.notEnabled')}</div>
          </div>
        </div>

        {status === 'idle' && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--text-tertiary)]">
              {t('twoFa.subtitle')}
            </p>
            <Btn onClick={handleSetup} disabled={loading} className="btn btn-primary">
              <KeyRound size={14} /> {t('twoFa.setup')}
            </Btn>
          </div>
        )}

        {status === 'qr' && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--text-secondary)]">{t('twoFa.scanQR')}</p>
            {qrCode && (
              <div className="flex justify-center">
                <img src={qrCode} alt="QR Code" className="w-56 h-56 rounded-lg border border-[var(--border)]" />
              </div>
            )}
            {secret && (
              <div className="text-center">
                <span className="text-[10px] text-[var(--text-disabled)]">Manual key: </span>
                <code className="text-[10px] text-[var(--text-tertiary)] bg-[var(--surface)] px-2 py-0.5 rounded">{secret}</code>
              </div>
            )}
            <div className="space-y-2">
              <label className="text-xs text-[var(--text-tertiary)]">{t('twoFa.enterCode')}</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={e => { setCode(e.target.value.replace(/\D/g, '')); setError(''); }}
                className="w-full px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm text-center tracking-[0.3em] font-mono"
                placeholder="000000"
              />
            </div>
            <Btn onClick={handleVerify} disabled={loading || code.length !== 6} className="btn btn-primary w-full">
              {loading ? '...' : t('twoFa.verify')}
            </Btn>
          </div>
        )}

        {status === 'enabled' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-[var(--emerald)] text-xs font-medium">
              <ShieldCheck size={14} /> {t('twoFa.enabled')}
            </div>
            <div className="space-y-2">
              <label className="text-xs text-[var(--text-tertiary)]">{t('twoFa.disableConfirm')}</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={e => { setCode(e.target.value.replace(/\D/g, '')); setError(''); }}
                className="w-full px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm text-center tracking-[0.3em] font-mono"
                placeholder="000000"
              />
            </div>
            <Btn onClick={handleDisable} disabled={loading || code.length !== 6} className="btn btn-danger w-full">
              <ShieldOff size={14} /> {loading ? '...' : t('twoFa.disable')}
            </Btn>
          </div>
        )}

        {error && <div className="text-xs text-red-400 bg-red-400/10 px-3 py-2 rounded-[var(--radius-sm)]">{error}</div>}
        {success && <div className="text-xs text-[var(--emerald)] bg-[var(--emerald)]/10 px-3 py-2 rounded-[var(--radius-sm)]">{success}</div>}
      </Card>
    </div>
  );
}

/* ---------- Merged from pages/BrandingSettings.tsx (Branding tab) ---------- */

function BrandingPanel() {
  const { t } = useI18n();
  const { currentOrganization } = useOrganization();
  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#7c3aed');
  const [companyName, setCompanyName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const getToken = () => {
    try { return sessionStorage.getItem('pern_auth_token') || ''; } catch { return ''; }
  };

  const fetchBranding = useCallback(async () => {
    if (!currentOrganization?.id) { setLoading(false); return; }
    try {
      const token = getToken();
      const res = await fetch(`${API}/api/organizations/${currentOrganization.id}/branding`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setLogoUrl(data.logo_url || '');
        setPrimaryColor(data.primary_color || '#7c3aed');
        setCompanyName(data.company_name || '');
      }
    } catch { /* ignore */ }
    setLoading(false);
  }, [currentOrganization?.id]);

  useEffect(() => { fetchBranding(); }, [fetchBranding]);

  const handleSave = async () => {
    if (!currentOrganization?.id) return;
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const token = getToken();
      const res = await fetch(`${API}/api/organizations/${currentOrganization.id}/branding`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ logo_url: logoUrl, primary_color: primaryColor, company_name: companyName }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed');
      }
      setSuccess(t('branding.saved', 'Branding settings saved successfully'));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save');
    }
    setSaving(false);
  };

  if (loading) return <LoadingState />;

  if (!currentOrganization) {
    return (
      <Card className="p-8 text-center text-[var(--text-tertiary)]">{t('branding.noOrg', 'Select an organization first')}</Card>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card className="p-6">
        <h3 className="section-label mb-4">{t('branding.configuration', 'Configuration')}</h3>

        {error && <div className="mb-4 p-3 rounded bg-[var(--rose-dim)] text-[var(--rose)] text-sm">{error}</div>}
        {success && <div className="mb-4 p-3 rounded bg-[var(--emerald-dim)] text-[var(--emerald)] text-sm">{success}</div>}

        <div className="space-y-5">
          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)] mb-2">
              <Building2 size={14} /> {t('branding.companyName', 'Company Name')}
            </label>
            <input
              type="text"
              value={companyName}
              onChange={e => setCompanyName(e.target.value)}
              placeholder={t('branding.companyNamePlaceholder', 'Your Company Name')}
              className="w-full px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:outline-none focus:border-[var(--emerald)]"
            />
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)] mb-2">
              <Image size={14} /> {t('branding.logoUrl', 'Logo URL')}
            </label>
            <input
              type="url"
              value={logoUrl}
              onChange={e => setLogoUrl(e.target.value)}
              placeholder="https://example.com/logo.png"
              className="w-full px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:outline-none focus:border-[var(--emerald)]"
            />
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)] mb-2">
              <Palette size={14} /> {t('branding.primaryColor', 'Primary Color')}
            </label>
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={primaryColor}
                onChange={e => setPrimaryColor(e.target.value)}
                className="w-10 h-10 rounded border border-[var(--border)] cursor-pointer"
              />
              <input
                type="text"
                value={primaryColor}
                onChange={e => setPrimaryColor(e.target.value)}
                className="flex-1 px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--emerald)]"
              />
            </div>
          </div>

          <Btn variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? t('common.saving', 'Saving...') : t('common.save', 'Save')}
          </Btn>
        </div>
      </Card>

      <Card className="p-6">
        <h3 className="section-label mb-4 flex items-center gap-2">
          <Eye size={14} /> {t('branding.preview', 'Preview')}
        </h3>
        <div
          className="rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center transition-all duration-300"
          style={{ borderColor: primaryColor }}
        >
          {logoUrl && (
            <img
              src={logoUrl}
              alt="Logo"
              className="h-16 mx-auto mb-4 object-contain"
              onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
            />
          )}
          <div
            className="w-14 h-14 rounded-full mx-auto mb-4 flex items-center justify-center text-white text-xl font-bold"
            style={{ backgroundColor: primaryColor }}
          >
            {(companyName || 'P')[0].toUpperCase()}
          </div>
          <h2 className="text-lg font-bold mb-1" style={{ color: primaryColor }}>
            {companyName || t('branding.defaultCompany', 'Your Company')}
          </h2>
          <p className="text-xs text-[var(--text-tertiary)]">{t('branding.previewDesc', 'This is how your branding will appear across the platform')}</p>
          <button
            className="mt-4 px-4 py-2 rounded-full text-white text-sm font-medium transition-colors"
            style={{ backgroundColor: primaryColor }}
          >
            {t('branding.sampleButton', 'Sample Button')}
          </button>
        </div>
      </Card>
    </div>
  );
}

/* ---------- Merged from pages/DataRetention.tsx (Retention tab) ---------- */

interface RetentionPolicy {
  id: number;
  organization_id: string;
  sensor: string;
  retention_days: number;
  enabled: boolean;
}

function RetentionPanel() {
  const { t } = useI18n();
  const [policies, setPolicies] = useState<RetentionPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [tableName, setTableName] = useState('');
  const [retentionDays, setRetentionDays] = useState('90');
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [deleting, setDeleting] = useState<number | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null);

  const getToken = () => {
    try { return sessionStorage.getItem('pern_auth_token') || ''; } catch { return ''; }
  };

  const fetchPolicies = useCallback(async () => {
    try {
      const token = getToken();
      const res = await fetch(`${API}/api/data-retention`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setPolicies(Array.isArray(data) ? data : []);
      }
    } catch { /* ignore */ }
    setLoading(false);
  }, []);

  useEffect(() => { fetchPolicies(); }, [fetchPolicies]);

  const handleCreate = async () => {
    setError('');
    setSuccess('');
    if (!tableName.trim()) { setError(t('retention.tableRequired', 'Table name is required')); return; }
    const days = parseInt(retentionDays);
    if (isNaN(days) || days < 1) { setError(t('retention.invalidDays', 'Retention days must be at least 1')); return; }

    try {
      const token = getToken();
      const res = await fetch(`${API}/api/data-retention`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ table_name: tableName.trim(), retention_days: days, enabled }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed');
      }
      setSuccess(t('retention.created', 'Policy created successfully'));
      setShowForm(false);
      setTableName('');
      setRetentionDays('90');
      setEnabled(true);
      fetchPolicies();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleDelete = async (id: number) => {
    setDeleting(id);
    try {
      const token = getToken();
      await fetch(`${API}/api/data-retention/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      fetchPolicies();
    } catch { /* ignore */ }
    setDeleting(null);
    setPendingDeleteId(null);
  };

  if (loading) return <LoadingState />;

  return (
    <div>
      <div className="flex justify-end mb-4">
        <Btn variant="primary" onClick={() => setShowForm(!showForm)}>
          {t('retention.addPolicy', 'Add Policy')}
        </Btn>
      </div>

      <Card className="p-4 mb-6 border-[var(--amber)]/30 bg-[var(--amber-dim)]/30">
        <div className="flex items-center gap-2">
          <AlertTriangle size={16} className="text-[var(--amber)] shrink-0" />
          <span className="text-sm text-[var(--amber)]">{t('retention.warning', 'Warning: Data deleted by retention policies cannot be recovered. Configure carefully.')}</span>
        </div>
      </Card>

      {showForm && (
        <Card className="p-6 mb-6">
          <h3 className="section-label mb-4">{t('retention.newPolicy', 'New Retention Policy')}</h3>
          {error && <div className="mb-4 p-3 rounded bg-[var(--rose-dim)] text-[var(--rose)] text-sm">{error}</div>}
          {success && <div className="mb-4 p-3 rounded bg-[var(--emerald-dim)] text-[var(--emerald)] text-sm">{success}</div>}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-sm font-medium text-[var(--text-secondary)] mb-1 block">{t('retention.tableName', 'Table Name')}</label>
              <input
                type="text"
                value={tableName}
                onChange={e => setTableName(e.target.value)}
                placeholder="sensor_readings"
                className="w-full px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:outline-none focus:border-[var(--emerald)]"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-[var(--text-secondary)] mb-1 block">{t('retention.retentionDays', 'Retention Days')}</label>
              <input
                type="number"
                value={retentionDays}
                onChange={e => setRetentionDays(e.target.value)}
                min="1"
                className="w-full px-3 py-2 rounded-[var(--radius-sm)] bg-[var(--surface)] border border-[var(--border)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--emerald)]"
              />
            </div>
            <div className="flex items-end gap-4">
              <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
                <Toggle checked={enabled} onChange={setEnabled} />
                {t('retention.enabled', 'Enabled')}
              </label>
              <Btn variant="primary" onClick={handleCreate}>{t('common.create', 'Create')}</Btn>
            </div>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--border)] text-[var(--text-tertiary)] text-left">
              <th className="px-4 py-3 font-medium">{t('retention.tableName', 'Table Name')}</th>
              <th className="px-4 py-3 font-medium">{t('retention.retentionDays', 'Retention Days')}</th>
              <th className="px-4 py-3 font-medium">{t('retention.enabled', 'Enabled')}</th>
              <th className="px-4 py-3 font-medium text-right">{t('retention.action', 'Action')}</th>
            </tr>
          </thead>
          <tbody>
            {policies.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-12 text-center text-[var(--text-tertiary)]">
                  <Database size={32} className="mx-auto mb-2 opacity-30" />
                  {t('retention.noPolicies', 'No retention policies configured')}
                </td>
              </tr>
            )}
            {policies.map((p) => (
              <tr key={p.id} className="border-b border-[var(--border)]">
                <td className="px-4 py-3 font-mono text-xs">{p.sensor}</td>
                <td className="px-4 py-3">{p.retention_days} {t('retention.days', 'days')}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full ${p.enabled ? 'bg-[var(--emerald-dim)] text-[var(--emerald)]' : 'bg-[var(--surface)] text-[var(--text-tertiary)]'}`}>
                    {p.enabled ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <Btn
                    variant="danger"
                    size="sm"
                    onClick={() => setPendingDeleteId(p.id)}
                    disabled={deleting === p.id}
                    aria-label={t('retention.deletePolicy', 'Delete retention policy {id}', { id: p.id })}
                  >
                    {deleting === p.id ? t('common.deleting', 'Deleting...') : t('common.delete', 'Delete')}
                  </Btn>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <ConfirmDialog
        open={pendingDeleteId !== null}
        title={t('confirm.deleteTitle', 'Delete this item?')}
        message={t('retention.deleteConfirm', 'Delete retention policy {id}?', { id: pendingDeleteId ?? '' })}
        confirmLabel={t('confirm.delete', 'Delete')}
        onConfirm={() => pendingDeleteId !== null && handleDelete(pendingDeleteId)}
        onCancel={() => setPendingDeleteId(null)}
      />
    </div>
  );
}

type SettingsTab = 'general' | 'sessions' | 'security' | 'branding' | 'retention';

function ls<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v !== null ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function lsSet(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}

type ThemeChoice = 'dark' | 'light' | 'system';
type ChartChoice = 'line' | 'bar' | 'area';

const REFRESH_OPTIONS = [
  { value: 10, labelKey: 'settings.refresh.10s' },
  { value: 30, labelKey: 'settings.refresh.30s' },
  { value: 60, labelKey: 'settings.refresh.60s' },
  { value: 300, labelKey: 'settings.refresh.300s' },
];
const CHART_OPTIONS: ChartChoice[] = ['line', 'bar', 'area'];
const COOLDOWN_OPTIONS = [
  { value: 30, labelKey: 'settings.cooldown.30s' },
  { value: 60, labelKey: 'settings.cooldown.60s' },
  { value: 300, labelKey: 'settings.cooldown.300s' },
  { value: 600, labelKey: 'settings.cooldown.600s' },
];

function SectionIcon({ icon: Icon, bg }: { icon: React.ComponentType<{ size?: number; className?: string }>; bg: string }) {
  return (
    <div className={`w-8 h-8 rounded-[var(--radius-sm)] ${bg} flex items-center justify-center`}>
      <Icon size={14} className="text-current" />
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2.5 px-3 rounded-[var(--radius-xs)] bg-[var(--surface)]">
      <span className="text-xs text-[var(--text-tertiary)]">{label}</span>
      {children}
    </div>
  );
}

function Select({
  value, onChange, options,
}: {
  value: string | number; onChange: (v: string) => void;
  options: { value: string | number; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={e => onChange(e.target.value)}
      className="bg-[var(--surface)] px-3 py-2 rounded-[var(--radius-xs)] text-xs font-medium border border-[var(--border)] focus:outline-none focus:border-[var(--emerald)] cursor-pointer"
    >
      {options.map(o => (
        <option key={String(o.value)} value={String(o.value)}>{o.label}</option>
      ))}
    </select>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 300);
    return () => clearTimeout(timer);
  }, []);

  // ── Appearance ──
  const [theme, setTheme] = useState<ThemeChoice>(() => ls('pern_theme', 'dark'));
  const [compact, setCompact] = useState(() => ls('pern_compact', false));
  const { animationsEnabled, setAnimationsEnabled } = useAnimationsEnabled();

  // ── User Role ──
  const [currentRole, setCurrentRole] = useState<UserRole>(
    (localStorage.getItem('pern_user_role') as UserRole) || 'supervisor'
  );

  // ── Data Preferences ──
  const [refreshInterval, setRefreshInterval] = useState(() => ls('pern_refresh_interval', 30));
  const [chartType, setChartType] = useState<ChartChoice>(() => ls('pern_chart_type', 'line'));
  const [maxDataPoints, setMaxDataPoints] = useState(() => ls('pern_max_data_points', 100));
  const [dataRetention, setDataRetention] = useState(() => ls('pern_data_retention', 30));

  // ── ntfy ──
  const [ntfyTopic, setNtfyTopic] = useState(localStorage.getItem('pern_ntfy_topic') || 'pern-platform-alerts-2026');
  const [testResult, setTestResult] = useState('');

  // ── Alert Preferences ──
  const [alertCooldown, setAlertCooldown] = useState(() => ls('pern_alert_cooldown', 60));
  const [soundAlerts, setSoundAlerts] = useState(() => ls('pern_sound_alerts', true));
  const [autoAck, setAutoAck] = useState(() => ls('pern_auto_ack', false));

  // ── System Info ──
  const [health, setHealth] = useState<{ db: string; mqtt: boolean; status: string } | null>(null);
  const [uptime, setUptime] = useState<number>(0);

  useEffect(() => {
    apiClient.getHealth()
      .then(d => { setHealth(d); setUptime(d.uptime || 0); })
      .catch(() => setHealth(null));
    const iv = setInterval(() => {
      apiClient.getHealth()
        .then(d => { setHealth(d); setUptime(d.uptime || 0); })
        .catch(() => {});
    }, 15000);
    return () => clearInterval(iv);
  }, []);

  // ── Persistence helpers ──
  const save = useCallback((key: string, value: unknown) => { lsSet(key, value); }, []);

  const changeTheme = (v: ThemeChoice) => {
    setTheme(v); save('pern_theme', v);
    document.documentElement.setAttribute('data-theme', v === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : v);
  };
  const toggleCompact = (v: boolean) => { setCompact(v); save('pern_compact', v); };
  const changeRefresh = (v: string) => { const n = Number(v); setRefreshInterval(n); save('pern_refresh_interval', n); };
  const changeChart = (v: string) => { setChartType(v as ChartChoice); save('pern_chart_type', v); };
  const changeMaxPoints = (v: string) => { const n = Number(v); setMaxDataPoints(n); save('pern_max_data_points', n); };
  const changeRetention = (v: string) => { const n = Number(v); setDataRetention(n); save('pern_data_retention', n); };
  const changeCooldown = (v: string) => { const n = Number(v); setAlertCooldown(n); save('pern_alert_cooldown', n); };

  const saveNtfyTopic = () => {
    localStorage.setItem('pern_ntfy_topic', ntfyTopic);
    setTestResult(t('settings.toast.topicSaved', 'Topic saved successfully!'));
    setTimeout(() => setTestResult(''), 2000);
  };

  const handleTestNtfy = async () => {
    setTestResult(t('settings.toast.sendingTest', 'Sending test notification...'));
    const success = await testNtfyNotification();
    setTestResult(success ? t('settings.toast.testSuccess', 'Test notification sent! Check your ntfy app.') : t('settings.toast.testFailed', 'Failed to send notification'));
    setTimeout(() => setTestResult(''), 4000);
  };

  const changeRole = (role: UserRole) => {
    setCurrentRole(role);
    localStorage.setItem('pern_user_role', role);
  };

  const dbOk = health?.db === 'ok';
  const mqttOk = health?.mqtt === true;
  const apiOk = health?.status === 'ok';
  const sysAll = dbOk && mqttOk && apiOk;

  const formatUptime = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  if (loading) {
    return (
      <div className="max-w-[1200px] mx-auto space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="p-4 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              <Skeleton className="h-4 w-32 mb-4" />
              <Skeleton className="h-10 w-full mb-2" />
              <Skeleton className="h-10 w-full mb-2" />
              <Skeleton className="h-10 w-3/4" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto">
      <PageHeader
        title={t('settings.title', 'Settings')}
        subtitle={t('settings.subtitle', 'Platform configuration, notifications, and integrations')}
        right={
          sysAll ? (
            <Pill tone="emerald"><CheckCircle2 size={11} /> {t('settings.allSystemsOperational', 'All Systems Operational')}</Pill>
          ) : (
            <Pill tone="amber"><AlertTriangle size={11} /> {t('settings.status.degraded', 'Degraded')}</Pill>
          )
        }
      />

      <div className="flex gap-1 mb-6 p-1 rounded-lg overflow-x-auto" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
        {([
          { id: 'general' as const, label: t('settings.tabs.general', 'General'), icon: <Sliders size={14} /> },
          { id: 'sessions' as const, label: t('settings.tabs.sessions', 'Sessions'), icon: <History size={14} /> },
          { id: 'security' as const, label: t('settings.tabs.security', 'Security'), icon: <KeyRound size={14} /> },
          { id: 'branding' as const, label: t('settings.tabs.branding', 'Branding'), icon: <Palette size={14} /> },
          { id: 'retention' as const, label: t('settings.tabs.retention', 'Data Retention'), icon: <Database size={14} /> },
        ]).map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-[var(--emerald)]/15 text-[var(--emerald)]'
                : 'text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
            }`}>
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'general' && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* ── 1. Appearance ── */}
        <Card hover={false}>
          <div className="flex items-center gap-2.5 mb-4">
            <SectionIcon icon={Palette} bg="bg-[var(--violet)]/10" />
            <SectionTitle>{t('settings.section.appearance', 'Appearance')}</SectionTitle>
          </div>
          <div className="space-y-2.5">
            <Row label={t('settings.label.theme', 'Theme')}>
              <div className="flex gap-1">
                {([
                  { v: 'dark', icon: Moon },
                  { v: 'light', icon: Sun },
                  { v: 'system', icon: MonitorSmartphone },
                ] as const).map(({ v, icon: Ic }) => (
                  <Btn
                    key={v}
                    onClick={() => changeTheme(v)}
                    variant={theme === v ? 'primary' : 'ghost'}
                    size="sm"
                    title={t(`settings.theme.${v}`)}
                  >
                    <Ic size={14} />
                  </Btn>
                ))}
              </div>
            </Row>
            <Row label={t('settings.label.compactMode', 'Compact Mode')}>
              <Toggle checked={compact} onChange={toggleCompact} />
            </Row>
            <Row label={t('settings.label.animations', 'Animations')}>
              <Toggle checked={animationsEnabled} onChange={setAnimationsEnabled} />
            </Row>
          </div>
        </Card>

        {/* ── 2. User Role ── */}
        <Card hover={false}>
          <div className="flex items-center gap-2.5 mb-4">
            <SectionIcon icon={User} bg="bg-[var(--cyan-dim)]" />
            <SectionTitle>{t('settings.section.userRole', 'User Role (Demo)')}</SectionTitle>
          </div>
          <div className="space-y-1.5">
            {Object.keys(ROLE_LABELS).map((role) => (
              <Btn
                key={role}
                onClick={() => changeRole(role as UserRole)}
                variant={currentRole === role ? 'primary' : 'ghost'}
                className="w-full justify-start text-left"
              >
                {ROLE_LABELS[role as UserRole]}
              </Btn>
            ))}
          </div>
          <div className="text-[10px] text-[var(--text-disabled)] mt-2">{t('settings.role.description', 'Current role affects visible features in demo.')}</div>
        </Card>

        {/* ── 3. Data Preferences ── */}
        <Card hover={false}>
          <div className="flex items-center gap-2.5 mb-4">
            <SectionIcon icon={BarChart3} bg="bg-[var(--blue-dim)]" />
            <SectionTitle>{t('settings.section.dataPreferences', 'Data Preferences')}</SectionTitle>
          </div>
          <div className="space-y-2.5">
            <Row label={t('settings.label.refreshInterval', 'Refresh Interval')}>
              <Select
                value={refreshInterval}
                onChange={changeRefresh}
                options={REFRESH_OPTIONS.map(o => ({ value: o.value, label: t(o.labelKey) }))}
              />
            </Row>
            <Row label={t('settings.label.chartType', 'Default Chart Type')}>
              <div className="flex gap-1">
                {CHART_OPTIONS.map(c => (
                  <Btn
                    key={c}
                    onClick={() => changeChart(c)}
                    variant={chartType === c ? 'primary' : 'ghost'}
                    size="sm"
                  >
                    {t(`settings.chart.${c}`)}
                  </Btn>
                ))}
              </div>
            </Row>
            <Row label={t('settings.label.maxDataPoints', 'Max Data Points')}>
              <Select
                value={maxDataPoints}
                onChange={changeMaxPoints}
                options={[
                  { value: 50, label: '50' },
                  { value: 100, label: '100' },
                  { value: 200, label: '200' },
                  { value: 500, label: '500' },
                ]}
              />
            </Row>
            <Row label={t('settings.label.dataRetention', 'Data Retention')}>
              <Select
                value={dataRetention}
                onChange={changeRetention}
                options={[
                  { value: 7, label: t('settings.retention7', '7 days') },
                  { value: 14, label: t('settings.retention14', '14 days') },
                  { value: 30, label: t('settings.retention30', '30 days') },
                  { value: 90, label: t('settings.retention90', '90 days') },
                  { value: 365, label: t('settings.retention365', '1 year') },
                ]}
              />
            </Row>
          </div>
        </Card>

        {/* ── 4. Push Notifications ── */}
        <Card hover={false}>
          <div className="flex items-center gap-2.5 mb-4">
            <SectionIcon icon={Bell} bg="bg-[var(--amber-dim)]" />
            <SectionTitle>{t('settings.section.pushNotifications', 'Push Notifications (ntfy.sh)')}</SectionTitle>
          </div>
          <div className="space-y-3">
            <div>
              <label className="text-[11px] text-[var(--text-disabled)] uppercase tracking-wider">{t('settings.label.notificationTopic', 'Notification Topic')}</label>
              <div className="flex gap-2 mt-1.5">
                <input
                  value={ntfyTopic}
                  onChange={e => setNtfyTopic(e.target.value)}
                  className="flex-1 bg-[var(--surface)] px-3 py-2.5 rounded-[var(--radius-xs)] text-sm font-mono border border-[var(--border)] focus:outline-none focus:border-[var(--emerald)]"
                />
                <Btn onClick={saveNtfyTopic} variant="primary" size="sm">
                  {t('settings.button.save', 'Save')}
                </Btn>
              </div>
              <div className="text-[10px] mt-1.5 text-[var(--text-disabled)]">
                {t('settings.label.subscribe', 'Subscribe: ')}<span className="font-mono">https://ntfy.sh/{ntfyTopic}</span>
              </div>
            </div>
            <Btn onClick={handleTestNtfy} variant="ghost" className="w-full">
              {t('settings.button.sendTestNotification', 'Send Test Notification')}
            </Btn>
            {testResult && <div className="text-xs text-center text-[var(--emerald)]">{testResult}</div>}
          </div>
        </Card>

        {/* ── 5. Alert Preferences ── */}
        <Card hover={false}>
          <div className="flex items-center gap-2.5 mb-4">
            <SectionIcon icon={Zap} bg="bg-[var(--rose-dim)]" />
            <SectionTitle>{t('settings.section.alertPreferences', 'Alert Preferences')}</SectionTitle>
          </div>
          <div className="space-y-2.5">
            <Row label={t('settings.label.alertCooldown', 'Alert Cooldown')}>
              <Select
                value={alertCooldown}
                onChange={changeCooldown}
                options={COOLDOWN_OPTIONS.map(o => ({ value: o.value, label: t(o.labelKey) }))}
              />
            </Row>
            <Row label={t('settings.label.soundAlerts', 'Sound Alerts')}>
              <Toggle
                checked={soundAlerts}
                onChange={v => { setSoundAlerts(v); save('pern_sound_alerts', v); }}
              />
            </Row>
            <Row label={t('settings.label.autoAcknowledge', 'Auto-Acknowledge')}>
              <Toggle
                checked={autoAck}
                onChange={v => { setAutoAck(v); save('pern_auto_ack', v); }}
              />
            </Row>
          </div>
        </Card>

        {/* ── 6. MQTT & IoT ── */}
        <Card hover={false}>
          <div className="flex items-center gap-2.5 mb-4">
            <SectionIcon icon={Wifi} bg="bg-[var(--indigo)]/10" />
            <SectionTitle>{t('settings.section.mqttIot', 'MQTT & IoT')}</SectionTitle>
          </div>
          <div className="space-y-2.5 text-xs">
            <Row label={t('settings.label.broker', 'Broker: ')}>
              <span className="font-mono text-[var(--emerald)]">ws://localhost:9001</span>
            </Row>
            <Row label={t('settings.label.topics', 'Topics: ')}>
              <span className="font-mono">pern/sensors/+/data</span>
            </Row>
            <Row label={t('settings.label.status', 'Status')}>
              <Pill tone={mqttOk ? 'emerald' : 'rose'}>
                {mqttOk ? t('settings.status.healthy', 'Healthy') : t('settings.status.down', 'Down')}
              </Pill>
            </Row>
          </div>
        </Card>

        {/* ── 7. Authentication ── */}
        <Card hover={false}>
          <div className="flex items-center gap-2.5 mb-4">
            <SectionIcon icon={Shield} bg="bg-[var(--emerald-dim)]" />
            <SectionTitle>{t('settings.section.authentication', 'Authentication (Logto OIDC)')}</SectionTitle>
          </div>
          <div className="space-y-2.5 text-xs">
            <Row label={t('settings.provider', 'Provider')}>
              <Pill tone={isLogtoConfigured ? 'emerald' : 'slate'}>
                {isLogtoConfigured ? t('settings.provider.logto', 'Logto OIDC') : t('settings.provider.demo', 'Demo Mode')}
              </Pill>
            </Row>
            <Row label={t('settings.label.status', 'Status')}>
              <span className="text-[var(--text-secondary)] font-medium">
                {user ? `${user.name || user.email || user.id}` : t('settings.notAuthenticated', 'Not authenticated')}
              </span>
            </Row>
            <Row label={t('settings.label.mode', 'Mode')}>
              <span className="text-[var(--text-secondary)]">
                {isLogtoConfigured ? t('settings.mode.real', 'Real authentication required') : t('settings.mode.demo', 'Demo login (no backend auth)')}
              </span>
            </Row>
            <button
              onClick={() => setActiveTab('security')}
              className="flex items-center gap-2 px-3 py-2 rounded-[var(--radius-xs)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] border border-[var(--border)] hover:border-[var(--emerald)] transition-colors mt-2 w-full"
            >
              <KeyRound size={14} className="text-[var(--emerald)]" />
              <span className="text-xs font-medium">{t('twoFa.setup', 'Set Up 2FA')}</span>
            </button>
          </div>
        </Card>

        {/* ── 8. System Info ── */}
        <Card hover={false} className="lg:col-span-2">
          <div className="flex items-center gap-2.5 mb-4">
            <SectionIcon icon={Server} bg="bg-[var(--surface)]" />
            <SectionTitle>{t('settings.section.systemInfo', 'System Information')}</SectionTitle>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="py-3 px-4 rounded-[var(--radius-sm)] bg-[var(--surface)] text-center">
              <div className="text-[10px] text-[var(--text-disabled)] uppercase tracking-wider mb-1.5">{t('settings.label.version', 'Version')}</div>
              <Pill tone="emerald">v2.7</Pill>
            </div>
            <div className="py-3 px-4 rounded-[var(--radius-sm)] bg-[var(--surface)] text-center">
              <div className="text-[10px] text-[var(--text-disabled)] uppercase tracking-wider mb-1.5">{t('settings.label.uptime', 'Uptime')}</div>
              <span className="text-sm font-semibold">{health ? formatUptime(uptime) : '—'}</span>
            </div>
            <div className="py-3 px-4 rounded-[var(--radius-sm)] bg-[var(--surface)] text-center">
              <div className="text-[10px] text-[var(--text-disabled)] uppercase tracking-wider mb-1.5">{t('settings.label.dbStatus', 'Database')}</div>
              <Pill tone={dbOk ? 'emerald' : 'rose'}>
                {dbOk ? t('settings.status.healthy', 'Healthy') : t('settings.status.down', 'Down')}
              </Pill>
            </div>
            <div className="py-3 px-4 rounded-[var(--radius-sm)] bg-[var(--surface)] text-center">
              <div className="text-[10px] text-[var(--text-disabled)] uppercase tracking-wider mb-1.5">{t('settings.label.apiStatus', 'API')}</div>
              <Pill tone={apiOk ? 'emerald' : 'rose'}>
                {apiOk ? t('settings.status.healthy', 'Healthy') : t('settings.status.down', 'Down')}
              </Pill>
            </div>
            <div className="py-3 px-4 rounded-[var(--radius-sm)] bg-[var(--surface)] text-center">
              <div className="text-[10px] text-[var(--text-disabled)] uppercase tracking-wider mb-1.5">{t('settings.label.mqttStatus', 'MQTT')}</div>
              <Pill tone={mqttOk ? 'emerald' : 'rose'}>
                {mqttOk ? t('settings.status.healthy', 'Healthy') : t('settings.status.down', 'Down')}
              </Pill>
            </div>
            <div className="py-3 px-4 rounded-[var(--radius-sm)] bg-[var(--surface)] text-center">
              <div className="text-[10px] text-[var(--text-disabled)] uppercase tracking-wider mb-1.5">{t('settings.label.overall', 'Overall')}</div>
              <Pill tone={sysAll ? 'emerald' : 'amber'}>
                {sysAll
                  ? <><CheckCircle2 size={10} /> {t('settings.status.healthy', 'Healthy')}</>
                  : <><AlertTriangle size={10} /> {t('settings.status.degraded', 'Degraded')}</>
                }
              </Pill>
            </div>
          </div>
        </Card>
      </div>
      )}
      {activeTab === 'sessions' && <SessionsPanel />}
      {activeTab === 'security' && <TwoFactorPanel />}
      {activeTab === 'branding' && <BrandingPanel />}
      {activeTab === 'retention' && <RetentionPanel />}
    </div>
  );
}
