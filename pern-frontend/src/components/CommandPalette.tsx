import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router';
import { Search, Monitor, Activity, Bell, Shield, FileText, Settings, Sparkles, Map, Database, X } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface CommandPaletteProps {
  isOpen?: boolean;
  onClose?: () => void;
  onNavigate?: (path: string) => void;
}

interface CommandItem {
  id: string;
  title: string;
  category: string;
  icon: React.ElementType;
  path: string;
}

const COMMAND_DEFS: Array<{ id: string; titleKey: string; titleFb: string; catKey: string; catFb: string; icon: React.ElementType; path: string }> = [
  { id: 'dash', titleKey: 'commandPalette.cmd.dash', titleFb: 'Live System Dashboard', catKey: 'commandPalette.cat.navigation', catFb: 'Navigation', icon: Activity, path: '/' },
  { id: 'map', titleKey: 'commandPalette.cmd.map', titleFb: 'Map', catKey: 'commandPalette.cat.navigation', catFb: 'Navigation', icon: Map, path: '/map' },
  { id: 'devices', titleKey: 'commandPalette.cmd.devices', titleFb: 'Device Fleet & Management', catKey: 'commandPalette.cat.devices', catFb: 'Devices', icon: Monitor, path: '/devices' },
  { id: 'virtual', titleKey: 'commandPalette.cmd.virtual', titleFb: 'Virtual Sensor Analytics', catKey: 'commandPalette.cat.analytics', catFb: 'Analytics', icon: Sparkles, path: '/virtual-sensors' },
  { id: 'alerts', titleKey: 'commandPalette.cmd.alerts', titleFb: 'Alert History & Rules', catKey: 'commandPalette.cat.alerts', catFb: 'Alerts', icon: Bell, path: '/alerts' },
  { id: 'automation', titleKey: 'commandPalette.cmd.automation', titleFb: 'Automation Engine', catKey: 'commandPalette.cat.automation', catFb: 'Automation', icon: Database, path: '/automation' },
  { id: 'compliance', titleKey: 'commandPalette.cmd.compliance', titleFb: 'Environmental Compliance', catKey: 'commandPalette.cat.governance', catFb: 'Governance', icon: Shield, path: '/compliance' },
  { id: 'reports', titleKey: 'commandPalette.cmd.reports', titleFb: 'Executive Reports', catKey: 'commandPalette.cat.reports', catFb: 'Reports', icon: FileText, path: '/reports' },
  { id: 'settings', titleKey: 'commandPalette.cmd.settings', titleFb: 'System Settings', catKey: 'commandPalette.cat.config', catFb: 'Config', icon: Settings, path: '/settings' },
];

export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen: isOpenProp, onClose: onCloseProp, onNavigate: onNavigateProp }) => {
  const [query, setQuery] = useState('');
  const [internalOpen, setInternalOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const navigate = useNavigate();
  const { t } = useI18n();

  const isOpen = isOpenProp !== undefined ? isOpenProp : internalOpen;
  const handleNavigate = onNavigateProp || ((path: string) => navigate(path));

  const handleNavigateRef = useRef(handleNavigate);
  useEffect(() => {
    handleNavigateRef.current = handleNavigate;
  });

  const handleClose = useCallback(() => {
    if (onCloseProp) onCloseProp();
    else setInternalOpen(false);
  }, [onCloseProp]);

  const items: CommandItem[] = useMemo(() => COMMAND_DEFS.map(d => ({
    id: d.id,
    title: t(d.titleKey, d.titleFb),
    category: t(d.catKey, d.catFb),
    icon: d.icon,
    path: d.path,
  })), [t]);

  const filtered = useMemo(() => {
    if (!isOpen) return [];
    const q = query.toLowerCase();
    if (!q) return items;
    return items.filter((item, i) =>
      item.title.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      COMMAND_DEFS[i].titleFb.toLowerCase().includes(q) ||
      COMMAND_DEFS[i].catFb.toLowerCase().includes(q)
    );
  }, [isOpen, query, items]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        if (isOpen) handleClose();
        else { setQuery(''); setSelectedIndex(0); setInternalOpen(true); }
      }
      if (e.key === 'Escape' && isOpen) {
        handleClose();
      }
      if (isOpen && filtered.length > 0) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedIndex(i => (i + 1) % filtered.length);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedIndex(i => (i - 1 + filtered.length) % filtered.length);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const item = filtered[selectedIndex];
          if (item) {
            handleNavigateRef.current(item.path);
            handleClose();
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose, filtered, selectedIndex]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/60 backdrop-blur-sm animate-fadeIn"
      role="dialog" aria-modal="true" aria-label={t('commandPalette.label', 'Command palette')}
      onClick={(e) => { if (e.target === e.currentTarget) handleClose(); }}>
      <div className="bg-[var(--bg-1)] border border-[var(--border)] rounded-xl shadow-2xl w-full max-w-xl overflow-hidden text-[var(--text-primary)]">
        <div className="flex items-center px-4 border-b border-[var(--border)]">
          <Search className="w-5 h-5 text-[var(--text-disabled)] mr-3 rtl:mr-0 rtl:ml-3" aria-hidden="true" />
          <input
            type="text"
            className="w-full bg-transparent py-4 text-[var(--text-primary)] placeholder:text-[var(--text-disabled)] focus:outline-none text-base"
            placeholder={t('commandPalette.placeholder', 'Type a command or search... (Esc to cancel)')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t('commandPalette.label', 'Command palette')}
          />
          <button onClick={handleClose} aria-label={t('commandPalette.close', 'Close command palette')} className="p-2 hover:bg-[var(--surface-hover)] rounded-lg text-[var(--text-tertiary)]">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-[var(--text-disabled)] text-sm">
              {t('commandPalette.noResults', 'No matching commands or pages found.')}
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    handleNavigate(item.path);
                    handleClose();
                  }}
                  className={`w-full flex items-center px-3 py-2.5 rounded-lg transition-colors text-left rtl:text-right group ${
                    idx === selectedIndex ? 'bg-[var(--surface-hover)]' : 'hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <div className={`p-2 rounded-lg mr-3 rtl:mr-0 rtl:ml-3 ${
                    idx === selectedIndex ? 'bg-[var(--emerald-dim)] text-[var(--emerald)]' : 'bg-[var(--surface)] text-[var(--emerald)] group-hover:bg-[var(--emerald-dim)]'
                  }`}>
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-medium text-[var(--text-primary)]">
                      {item.title}
                    </div>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded bg-[var(--surface)] text-[var(--text-tertiary)] group-hover:text-[var(--text-secondary)]">
                    {item.category}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-[var(--bg-0)] border-t border-[var(--border)] flex justify-between items-center text-xs text-[var(--text-disabled)]">
          <span>{t('commandPalette.hint', 'Use')} <kbd className="px-1.5 py-0.5 bg-[var(--surface)] rounded border border-[var(--border)] text-[var(--text-secondary)]">Enter</kbd> {t('commandPalette.hintSelect', 'to select')}</span>
          <span>PERN Environmental Intelligence</span>
        </div>
      </div>
    </div>
  );
};
