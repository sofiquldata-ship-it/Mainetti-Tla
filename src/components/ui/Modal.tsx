import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
  isPrintModal?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-4xl',
  headerActions,
  children,
  isPrintModal = false,
}) => {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 sm:p-4 ${
        isPrintModal ? 'print-modal-backdrop' : 'no-print'
      }`}
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[94dvh] sm:max-h-[92vh] flex flex-col rounded-xl bg-white border border-[#E5E7EB] shadow-xl overflow-hidden ${
          isPrintModal ? 'print-modal-panel' : ''
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="no-print flex flex-wrap sm:flex-nowrap items-start sm:items-center justify-between gap-2 px-3.5 py-2.5 sm:px-5 sm:py-3.5 border-b border-[#E5E7EB] bg-[#FAFAFA]">
          <div className="min-w-0 flex-1 pr-2">
            <h2 className="text-sm sm:text-base font-bold text-[#0F172A] leading-snug sm:truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[11px] sm:text-xs text-[#64748B] line-clamp-2 sm:truncate">
                {subtitle}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 shrink-0 max-w-full">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-2 sm:p-1.5 text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#0F172A] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div
          className={`flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-5 ${
            isPrintModal ? 'print-sheet-content' : ''
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  );
};
