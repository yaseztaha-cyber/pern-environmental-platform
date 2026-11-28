import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { PageErrorBoundary } from '../components/PageErrorBoundary';

vi.mock('../components/Toast', () => ({
  showToast: vi.fn(),
}));

function ThrowingChild(): React.ReactNode {
  throw new Error('Test error');
}

function SafeChild(): React.ReactNode {
  return <div>Safe content</div>;
}

describe('PageErrorBoundary', () => {
  it('renders children when no error occurs', () => {
    render(
      <PageErrorBoundary>
        <SafeChild />
      </PageErrorBoundary>
    );
    expect(screen.getByText('Safe content')).toBeTruthy();
  });

  it('shows fallback UI when child throws an error', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <PageErrorBoundary>
        <ThrowingChild />
      </PageErrorBoundary>
    );
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Safe content')).toBeNull();
    consoleSpy.mockRestore();
  });

  it('displays Reload and Dashboard buttons on error', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <PageErrorBoundary>
        <ThrowingChild />
      </PageErrorBoundary>
    );
    expect(screen.getByText('Reload')).toBeTruthy();
    expect(screen.getByText('Dashboard')).toBeTruthy();
    consoleSpy.mockRestore();
  });

  it('logs error to console on catch', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <PageErrorBoundary>
        <ThrowingChild />
      </PageErrorBoundary>
    );
    expect(consoleSpy).toHaveBeenCalled();
    const call = consoleSpy.mock.calls.find(c => String(c[0]).includes('PageErrorBoundary'));
    expect(call).toBeDefined();
    consoleSpy.mockRestore();
  });

  it('renders with custom labels', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <PageErrorBoundary
        pageName="Sensors"
        labels={{
          pageError: 'Sensors page crashed',
          pageErrorDesc: 'Sensor data is unavailable.',
          reload: 'Try Again',
          dashboard: 'Go Home',
        }}
      >
        <ThrowingChild />
      </PageErrorBoundary>
    );
    expect(screen.getByText(/Sensors page crashed/)).toBeTruthy();
    expect(screen.getByText('Try Again')).toBeTruthy();
    expect(screen.getByText('Go Home')).toBeTruthy();
    consoleSpy.mockRestore();
  });
});
