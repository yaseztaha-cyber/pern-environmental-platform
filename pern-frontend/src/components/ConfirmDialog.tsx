import { useEffect, useRef } from 'react';
import { useI18n } from '../lib/i18n';
import { Card, Btn } from './ui';

interface ConfirmDialogProps {
  open: boolean;
  title?: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { t } = useI18n();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  const resolvedTitle = title ?? t('confirm.title', 'Confirm action');
  const resolvedMessage = message ?? t('confirm.message', 'Are you sure you want to continue?');
  const resolvedConfirm = confirmLabel ?? t('confirm.confirm', 'Confirm');
  const resolvedCancel = cancelLabel ?? t('confirm.cancel', 'Cancel');

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
      if (e.key === 'Tab') {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusables = dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKey, true);
    return () => document.removeEventListener('keydown', handleKey, true);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fadeIn"
      onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}
    >
      <div ref={dialogRef} role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-desc">
        <Card hover={false} className="w-full max-w-md">
          <h2 id="confirm-dialog-title" className="text-lg font-semibold text-[var(--text-primary)]">
            {resolvedTitle}
          </h2>
          <p id="confirm-dialog-desc" className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            {resolvedMessage}
          </p>
          <div className="mt-6 flex items-center justify-end gap-2">
            <button ref={cancelRef} onClick={onCancel} className="btn btn-ghost">
              {resolvedCancel}
            </button>
            <Btn variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
              {resolvedConfirm}
            </Btn>
          </div>
        </Card>
      </div>
    </div>
  );
}
