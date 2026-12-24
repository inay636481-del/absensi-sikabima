import { AlertTriangle, X } from 'lucide-react';
import { ConfirmDialogState } from '../types/attendance';

interface ConfirmModalProps {
  state: ConfirmDialogState;
  loading?: boolean;
  onClose: () => void;
}

export function ConfirmModal({ state, loading = false, onClose }: ConfirmModalProps) {
  if (!state.open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#D4AF37]/45 bg-[#12100c] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                state.destructive
                  ? 'border-red-500/40 bg-red-500/10 text-red-400'
                  : 'border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F5D87D]'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h2 id="confirm-modal-title" className="font-display text-lg font-semibold text-[#F8F6F0]">
              {state.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Tutup dialog"
            className="rounded-lg p-1.5 text-[#A9A18E] transition-colors hover:bg-white/5 hover:text-[#F8F6F0] disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-[#CFC8B8]">{state.description}</p>

        {state.details && state.details.length > 0 && (
          <ul className="mt-4 space-y-1.5 rounded-lg border border-[#D4AF37]/20 bg-[#0A0907] p-3 text-xs text-[#CFC8B8]">
            {state.details.map((line, i) => (
              <li key={i} className="leading-snug">
                · {line}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-lg border border-[#D4AF37]/30 px-4 py-2 text-sm font-medium text-[#E7E0CF] transition-colors hover:bg-white/5 whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            {state.cancelLabel || 'Batal'}
          </button>
          <button
            type="button"
            onClick={async () => {
              await state.onConfirm();
            }}
            disabled={loading}
            className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              state.destructive
                ? 'bg-red-600 text-white hover:bg-red-500'
                : 'gold-btn'
            }`}
          >
            {loading ? 'Memproses...' : state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
