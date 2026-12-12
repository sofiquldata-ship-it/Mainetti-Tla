import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface MintSectionProps {
  stepNumber: string;
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  rightSlot?: React.ReactNode;
  hideHeader?: boolean;
  compact?: boolean;
  allowOverflow?: boolean;
  children: React.ReactNode;
}

export const MintSection: React.FC<MintSectionProps> = ({
  stepNumber,
  title,
  subtitle,
  defaultOpen = true,
  rightSlot,
  hideHeader = false,
  compact = false,
  allowOverflow = false,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section
      style={{
        backgroundColor: 'var(--erp-section-bg)',
        borderColor: 'var(--erp-section-border)',
      }}
      className={`mint-section min-w-0 border ${
        allowOverflow ? 'overflow-visible' : 'overflow-hidden'
      } ${compact ? 'rounded-lg' : 'rounded-xl'}`}
    >
      {!hideHeader && (
        <div
          style={{ borderColor: 'var(--erp-section-border)' }}
          className={`flex flex-wrap items-center justify-between gap-2 border-b ${
            compact ? 'px-3 sm:px-3.5 py-2' : 'px-3 sm:px-5 py-2.5 sm:py-3'
          }`}
        >
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            <span
              style={{ backgroundColor: 'var(--erp-section-step)' }}
              className={`inline-flex shrink-0 items-center justify-center rounded-md font-bold text-white font-mono-tabular ${
                compact ? 'h-5 w-5 text-[10px]' : 'h-6 w-6 text-xs'
              }`}
            >
              {stepNumber}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-xs sm:text-sm font-semibold text-[#064E3B] leading-snug line-clamp-2 sm:truncate">
                {title}
              </h3>
              {subtitle && (
                <p className="text-[11px] text-[#047857] truncate mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 max-w-full">
            {rightSlot}
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className={`inline-flex items-center gap-1 rounded-md border border-[#A7F3D0] bg-white font-medium text-[#065F46] hover:bg-[#ECFDF5] transition-colors whitespace-nowrap ${
                compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
              }`}
            >
              {open ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Hide</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Show</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
      {open && <div className={`min-w-0 ${compact ? 'p-2.5' : 'p-3 sm:p-4'}`}>{children}</div>}
    </section>
  );
};
