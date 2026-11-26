import React from 'react';

export type StatusTone = 'success' | 'warning' | 'danger' | 'indigo' | 'neutral';

const TONE_CLASSES: Record<StatusTone, string> = {
  success: 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]',
  warning: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
  danger: 'bg-[#F9EBEE] text-[#881337] border-[#F3C5CD]',
  indigo: 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]',
  neutral: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]',
};

interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ label, tone = 'neutral' }) => {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
};

export function getToneForStatus(status: string): StatusTone {
  const s = status.toLowerCase();
  if (
    s.includes('approved') ||
    s.includes('paid') ||
    s.includes('full') ||
    s.includes('completed') ||
    s === 'yes' ||
    s === 'delivered'
  ) {
    return 'success';
  }
  if (
    s.includes('incomplete') ||
    s.includes('hold') ||
    s.includes('low') ||
    s === 'no' ||
    s.includes('rejected')
  ) {
    return 'danger';
  }
  if (s.includes('partial') || s.includes('part') || s.includes('pending') || s.includes('development')) {
    return 'warning';
  }
  if (s.includes('submitted') || s.includes('production') || s.includes('open')) {
    return 'indigo';
  }
  return 'neutral';
}
