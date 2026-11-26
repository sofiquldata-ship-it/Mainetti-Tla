import React from 'react';
import { Move, RotateCcw } from 'lucide-react';

interface ArrangeUiToolbarSlotProps {
  arrangeMode: boolean;
  setArrangeMode: React.Dispatch<React.SetStateAction<boolean>>;
  isCustomized: boolean;
  onResetLayout: () => void;
}

export const ArrangeUiToolbarSlot: React.FC<ArrangeUiToolbarSlotProps> = ({
  arrangeMode,
  setArrangeMode,
  isCustomized,
  onResetLayout,
}) => {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => setArrangeMode((v) => !v)}
        className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
          arrangeMode
            ? 'border-[#9E1B32] bg-[#9E1B32] text-white'
            : 'border-[#A7F3D0] bg-white text-[#065F46] hover:bg-[#ECFDF5]'
        }`}
        title="Rearrange input fields and table columns"
      >
        <Move className="h-3.5 w-3.5" />
        <span>{arrangeMode ? 'Done Arranging' : 'Arrange UI'}</span>
      </button>
      <button
        type="button"
        onClick={onResetLayout}
        disabled={!isCustomized}
        className="inline-flex items-center gap-1 rounded-md border border-[#A7F3D0] bg-white px-2.5 py-1 text-xs font-semibold text-[#065F46] hover:bg-[#ECFDF5] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
        title="Reset input fields and table columns back to default positions"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        <span>Reset UI</span>
      </button>
    </div>
  );
};
