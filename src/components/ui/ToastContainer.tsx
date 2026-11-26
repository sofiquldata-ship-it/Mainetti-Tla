import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useErp } from '../../context/ErpContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useErp();

  if (toasts.length === 0) return null;

  return (
    <div className="no-print fixed inset-x-3 bottom-3 sm:inset-x-auto sm:bottom-4 sm:right-4 z-[60] flex flex-col gap-2 sm:max-w-sm">
      {toasts.map((t) => {
        const styles =
          t.type === 'error'
            ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
            : t.type === 'warning'
            ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
            : t.type === 'info'
            ? 'bg-[#EEF2FF] border-[#C7D2FE] text-[#3730A3]'
            : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]';

        const Icon =
          t.type === 'error' || t.type === 'warning'
            ? AlertCircle
            : t.type === 'info'
            ? Info
            : CheckCircle2;

        return (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 shadow-md text-xs font-medium ${styles}`}
          >
            <Icon className="h-4 w-4 shrink-0 mt-0.5" />
            <span className="flex-1 leading-relaxed">{t.text}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
