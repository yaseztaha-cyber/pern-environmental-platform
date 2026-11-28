import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({ title, message, onRetry }: ErrorStateProps) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <AlertTriangle className="h-12 w-12 text-red-500 mb-4" />
      <h3 className="text-lg font-semibold text-[var(--text-primary)]">
        {title || t('error.general', 'Something went wrong')}
      </h3>
      <p className="text-sm text-[var(--text-secondary)] mt-1 max-w-md">
        {message || t('error.description', 'An unexpected error occurred. Please try again.')}
      </p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--primary)] text-white hover:opacity-90 transition"
        >
          <RefreshCw className="h-4 w-4" />
          {t('error.retry', 'Retry')}
        </button>
      )}
    </div>
  );
}
