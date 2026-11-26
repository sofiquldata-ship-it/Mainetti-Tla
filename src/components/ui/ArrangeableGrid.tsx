import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, GripVertical } from 'lucide-react';
import { useArrangeUiContext } from '../../context/ArrangeUiContext';
import { FORM_LABEL_CLS } from '../../utils/uiStyles';

export interface ArrangeableFieldItem {
  key: string;
  label: string;
  labelClassName?: string;
  extraLabelActions?: React.ReactNode;
  className?: string;
  render: () => React.ReactNode;
}

interface ArrangeableFieldGridProps {
  layoutId: string;
  items: ArrangeableFieldItem[];
  gridClassName?: string;
}

export const ArrangeableFieldGrid: React.FC<ArrangeableFieldGridProps> = ({
  layoutId,
  items,
  gridClassName = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3',
}) => {
  const { arrangeMode, getOrder, reorder, nudge } = useArrangeUiContext();
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  const defaultKeys = useMemo(() => items.map((i) => i.key), [items]);
  const orderedKeys = getOrder(layoutId, defaultKeys);
  const itemMap = useMemo(() => new Map(items.map((i) => [i.key, i])), [items]);

  return (
    <div className={gridClassName}>
      {orderedKeys.map((key, idx) => {
        const item = itemMap.get(key);
        if (!item) return null;
        const isDropTarget = dragKey !== null && dragOverKey === key && dragKey !== key;

        return (
          <div
            key={key}
            onDragOver={(e) => {
              if (!dragKey) return;
              e.preventDefault();
              if (dragOverKey !== key) setDragOverKey(key);
            }}
            onDrop={(e) => {
              if (!dragKey) return;
              e.preventDefault();
              if (dragKey !== key) {
                reorder(layoutId, defaultKeys, dragKey, key);
              }
              setDragKey(null);
              setDragOverKey(null);
            }}
            className={`min-w-0 transition-all ${item.className || ''} ${
              arrangeMode
                ? 'rounded-md border border-dashed border-[#9E1B32]/40 bg-white/80 p-1.5'
                : ''
            } ${isDropTarget ? 'ring-2 ring-[#9E1B32] bg-[#FFF1F2]/70 rounded-md' : ''}`}
          >
            <div
              draggable
              onDragStart={(e) => {
                setDragKey(key);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', key);
              }}
              onDragEnd={() => {
                setDragKey(null);
                setDragOverKey(null);
              }}
              title="Drag label to rearrange field position"
              className="flex items-center justify-between gap-1.5 mb-0.5 cursor-grab active:cursor-grabbing select-none"
            >
              <div className="flex items-center gap-1 min-w-0">
                <GripVertical
                  className={`h-3 w-3 shrink-0 transition-opacity ${
                    arrangeMode
                      ? 'text-[#9E1B32] opacity-90'
                      : 'text-[#94A3B8] opacity-50 hover:opacity-100'
                  }`}
                />
                <label className={`${item.labelClassName || FORM_LABEL_CLS} !mb-0 cursor-grab truncate`}>
                  {item.label}
                </label>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {item.extraLabelActions}
                {arrangeMode && (
                  <div className="inline-flex items-center gap-0.5 ml-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => nudge(layoutId, defaultKeys, key, -1)}
                      className="p-0.5 rounded border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-30"
                      title="Move Left"
                    >
                      <ArrowLeft className="h-2.5 w-2.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedKeys.length - 1}
                      onClick={() => nudge(layoutId, defaultKeys, key, 1)}
                      className="p-0.5 rounded border border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-30"
                      title="Move Right"
                    >
                      <ArrowRight className="h-2.5 w-2.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
            {item.render()}
          </div>
        );
      })}
    </div>
  );
};

export interface ArrangeableBlockItem {
  key: string;
  title?: string;
  className?: string;
  render: () => React.ReactNode;
}

interface ArrangeableBlockGridProps {
  layoutId: string;
  items: ArrangeableBlockItem[];
  gridClassName?: string;
}

export const ArrangeableBlockGrid: React.FC<ArrangeableBlockGridProps> = ({
  layoutId,
  items,
  gridClassName = 'grid grid-cols-1 gap-2',
}) => {
  const { arrangeMode, getOrder, reorder, nudge } = useArrangeUiContext();
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  const defaultKeys = useMemo(() => items.map((i) => i.key), [items]);
  const orderedKeys = getOrder(layoutId, defaultKeys);
  const itemMap = useMemo(() => new Map(items.map((i) => [i.key, i])), [items]);

  return (
    <div className={gridClassName}>
      {orderedKeys.map((key, idx) => {
        const item = itemMap.get(key);
        if (!item) return null;
        const isDropTarget = dragKey !== null && dragOverKey === key && dragKey !== key;

        return (
          <div
            key={key}
            onDragOver={(e) => {
              if (!dragKey) return;
              e.preventDefault();
              if (dragOverKey !== key) setDragOverKey(key);
            }}
            onDrop={(e) => {
              if (!dragKey) return;
              e.preventDefault();
              if (dragKey !== key) {
                reorder(layoutId, defaultKeys, dragKey, key);
              }
              setDragKey(null);
              setDragOverKey(null);
            }}
            className={`min-w-0 relative transition-all ${item.className || ''} ${
              arrangeMode
                ? 'rounded-xl ring-1 ring-dashed ring-[#9E1B32]/50 p-1.5 bg-[#FFF1F2]/25'
                : ''
            } ${isDropTarget ? 'ring-2 ring-[#9E1B32] bg-[#FFF1F2]/70' : ''}`}
          >
            {arrangeMode && (
              <div
                draggable
                onDragStart={(e) => {
                  setDragKey(key);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', key);
                }}
                onDragEnd={() => {
                  setDragKey(null);
                  setDragOverKey(null);
                }}
                title="Drag to move card or section"
                className="mb-1.5 flex items-center justify-between gap-2 rounded-md border border-[#F3C5CD] bg-[#FFF1F2] px-2 py-1 text-[10px] font-bold text-[#881337] cursor-grab active:cursor-grabbing select-none"
              >
                <span className="inline-flex items-center gap-1 truncate">
                  <GripVertical className="h-3 w-3 text-[#9E1B32] shrink-0" />
                  <span className="truncate">{item.title || `Block ${idx + 1}`}</span>
                </span>
                <span className="inline-flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => nudge(layoutId, defaultKeys, key, -1)}
                    className="p-0.5 rounded border border-[#F3C5CD] bg-white text-[#881337] hover:bg-[#FFF1F2] disabled:opacity-30"
                    title="Move Backward"
                  >
                    <ArrowLeft className="h-2.5 w-2.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === orderedKeys.length - 1}
                    onClick={() => nudge(layoutId, defaultKeys, key, 1)}
                    className="p-0.5 rounded border border-[#F3C5CD] bg-white text-[#881337] hover:bg-[#FFF1F2] disabled:opacity-30"
                    title="Move Forward"
                  >
                    <ArrowRight className="h-2.5 w-2.5" />
                  </button>
                </span>
              </div>
            )}
            {item.render()}
          </div>
        );
      })}
    </div>
  );
};
