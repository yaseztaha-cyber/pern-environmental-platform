import { useState, memo } from 'react';
import { Card } from './ui';
import {
  GripVertical, Maximize2, Minimize2, X, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
} from 'lucide-react';
import type { DashboardWidget as DWidget } from '../lib/dashboard-layout';

interface DashboardWidgetProps {
  widget: DWidget;
  isEditing: boolean;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: 'up' | 'down' | 'left' | 'right') => void;
  onToggleMaximize: (id: string) => void;
}

const SIZE_CLASSES: Record<string, string> = {
  sm: 'col-span-1',
  md: 'col-span-2',
  lg: 'col-span-2 row-span-2',
};

export const DashboardWidget = memo(function DashboardWidget({
  widget, isEditing, onRemove, onMove, onToggleMaximize,
}: DashboardWidgetProps) {
  const [maximized, setMaximized] = useState(false);
  const span = maximized ? 'col-span-4 row-span-2' : SIZE_CLASSES[widget.size] || 'col-span-1';

  const handleMaximize = () => {
    setMaximized(p => !p);
    onToggleMaximize(widget.id);
  };

  return (
    <Card hover={false} className={`${span} min-h-[180px] flex flex-col relative group/widget`}>
      {/* Title bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          {isEditing && <GripVertical size={14} className="text-[var(--text-tertiary)] cursor-grab" />}
          <span className="text-sm font-semibold text-[var(--text-primary)]">{widget.title}</span>
        </div>
        <div className="flex items-center gap-1 opacity-0 group-hover/widget:opacity-100 transition-opacity">
          {isEditing && (
            <>
              <button onClick={() => onMove(widget.id, 'up')} className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--text-tertiary)]" title="Move up">
                <ArrowUp size={13} />
              </button>
              <button onClick={() => onMove(widget.id, 'down')} className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--text-tertiary)]" title="Move down">
                <ArrowDown size={13} />
              </button>
              <button onClick={() => onMove(widget.id, 'left')} className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--text-tertiary)]" title="Move left">
                <ArrowLeft size={13} />
              </button>
              <button onClick={() => onMove(widget.id, 'right')} className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--text-tertiary)]" title="Move right">
                <ArrowRight size={13} />
              </button>
              <button onClick={() => onRemove(widget.id)} className="p-1 rounded hover:bg-[var(--rose-dim)] text-[var(--text-tertiary)] hover:text-[var(--rose)]" title="Remove">
                <X size={13} />
              </button>
            </>
          )}
          <button onClick={handleMaximize} className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--text-tertiary)]" title={maximized ? 'Restore' : 'Maximize'}>
            {maximized ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>
      </div>

      {/* Widget body */}
      <div className="flex-1 p-4 overflow-auto">
        <WidgetBody type={widget.type} />
      </div>
    </Card>
  );
});

function WidgetBody({ type }: { type: string }) {
  switch (type) {
    case 'ehi-trend':
      return (
        <div className="flex flex-col items-center justify-center h-full text-[var(--text-tertiary)]">
          <div className="text-3xl font-bold text-[var(--emerald)]">72.4</div>
          <div className="text-xs mt-1">Current EHI Score</div>
          <div className="text-[10px] text-[var(--emerald)]">+3.2% from yesterday</div>
        </div>
      );
    case 'sensor-stats':
      return (
        <div className="grid grid-cols-2 gap-3 h-full">
          {['PM2.5', 'pH', 'Temp', 'Humidity'].map(name => (
            <div key={name} className="flex flex-col items-center justify-center rounded-lg bg-[var(--surface-hover)] p-2">
              <div className="text-lg font-bold text-[var(--text-primary)]">{(Math.random() * 100).toFixed(1)}</div>
              <div className="text-[10px] text-[var(--text-tertiary)]">{name}</div>
            </div>
          ))}
        </div>
      );
    case 'alert-summary':
      return (
        <div className="flex flex-col gap-2 h-full justify-center">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-[var(--rose)]" />
            <span className="text-xs text-[var(--text-secondary)]">2 Critical</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-[var(--amber)]" />
            <span className="text-xs text-[var(--text-secondary)]">5 Warnings</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-[var(--emerald)]" />
            <span className="text-xs text-[var(--text-secondary)]">12 Resolved</span>
          </div>
        </div>
      );
    case 'weather':
      return (
        <div className="flex flex-col items-center justify-center h-full">
          <div className="text-3xl">☀️</div>
          <div className="text-lg font-bold text-[var(--text-primary)]">28°C</div>
          <div className="text-[10px] text-[var(--text-tertiary)]">Sunny · Cairo</div>
        </div>
      );
    case 'compliance':
      return (
        <div className="flex flex-col items-center justify-center h-full">
          <div className="text-3xl font-bold text-[var(--emerald)]">94%</div>
          <div className="text-xs text-[var(--text-tertiary)]">Compliance Score</div>
          <div className="text-[10px] text-[var(--emerald)]">All standards met</div>
        </div>
      );
    case 'quick-actions':
      return (
        <div className="grid grid-cols-2 gap-2 h-full">
          {['Export CSV', 'Add Sensor', 'Run Report', 'Test Alert'].map(action => (
            <button key={action} className="rounded-lg bg-[var(--surface-hover)] p-2 text-[10px] font-medium text-[var(--text-secondary)] hover:bg-[var(--emerald-dim)] hover:text-[var(--emerald)] transition-colors">
              {action}
            </button>
          ))}
        </div>
      );
    default:
      return <div className="text-[var(--text-tertiary)] text-xs">Empty widget</div>;
  }
}
