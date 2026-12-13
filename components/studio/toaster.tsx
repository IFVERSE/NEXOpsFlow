'use client';

import { useStore } from '@/components/studio/lib/store';

export function Toaster() {
  const { toast, dismissToast } = useStore();
  return (
    <div className="toaster" aria-live="polite">
      {toast && (
        <div key={toast.id} className="snackbar" role="status">
          <span className="md-typescale-body-medium">{toast.message}</span>
          <md-text-button onclick={dismissToast}>Dismiss</md-text-button>
        </div>
      )}
    </div>
  );
}
