import React from 'react';

export type AccentColor = 'crimson' | 'emerald' | 'amber' | 'indigo';

const ACCENT_MAP: Record<AccentColor, string> = {
  crimson: 'var(--erp-primary, #9E1B32)',
  emerald: '#10B981',
  amber: '#F59E0B',
  indigo: '#6366F1',
};

interface KpiCardProps {
  label: string;
  value: string | number;
  subValue?: string;
  accent?: AccentColor;
  onClick?: () => void;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subValue,
  accent = 'crimson',
  onClick,
}) => {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left w-full bg-white border border-[#E5E7EB] rounded-lg overflow-hidden transition-colors ${
        onClick ? 'hover:border-[#CBD5E1] cursor-pointer' : ''
      }`}
    >
      <div className="h-[3px] w-full" style={{ backgroundColor: ACCENT_MAP[accent] }} />
      <div className="p-3 sm:p-4">
        <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-[#64748B] truncate">
          {label}
        </p>
        <p className="mt-1 sm:mt-1.5 text-lg sm:text-2xl font-bold text-[#0F172A] tabular-nums tracking-tight truncate">
          {value}
        </p>
        {subValue && (
          <p className="mt-1 text-[11px] sm:text-xs font-medium text-[#475569] tabular-nums truncate">
            {subValue}
          </p>
        )}
      </div>
    </Tag>
  );
};
