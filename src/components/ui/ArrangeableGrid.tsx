import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  Unlock,
} from 'lucide-react';
import { useArrangeUiContext } from '../../context/ArrangeUiContext';
import { useErp } from '../../context/ErpContext';
import { getFieldRule, isAdminRole, stripTrailingAsterisk } from '../../utils/fieldConfig';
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
  const { arrangeMode, fieldRulesMode, getOrder, reorder, nudge } = useArrangeUiContext();
  const { state, currentUser, updateSettings, notify } = useErp();
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  const isAdminUser = isAdminRole(currentUser);
  const isFieldRulesActive = isAdminUser && fieldRulesMode;

  const defaultKeys = useMemo(() => items.map((i) => i.key), [items]);
  const orderedKeys = getOrder(layoutId, defaultKeys);
  const itemMap = useMemo(() => new Map(items.map((i) => [i.key, i])), [items]);

  const updateFieldRule = (
    fieldKey: string,
    cleanLabel: string,
    patch: { hidden?: boolean; readOnly?: boolean; mandatory?: boolean }
  ) => {
    const existing = state.settings.fieldCustomizations?.[fieldKey] || {};
    const nextRule = { ...existing, ...patch };
    updateSettings({
      ...state.settings,
      fieldCustomizations: {
        ...(state.settings.fieldCustomizations || {}),
        [fieldKey]: nextRule,
      },
    });
    if (typeof patch.hidden === 'boolean') {
      notify(
        patch.hidden
          ? `Field "${cleanLabel}" is now hidden across forms.`
          : `Field "${cleanLabel}" is now visible.`,
        'info'
      );
    } else if (typeof patch.readOnly === 'boolean') {
      notify(
        patch.readOnly
          ? `Field "${cleanLabel}" locked (View Only).`
          : `Field "${cleanLabel}" set to Full Access (Editable).`,
        'info'
      );
    } else if (typeof patch.mandatory === 'boolean') {
      notify(
        patch.mandatory
          ? `Field "${cleanLabel}" marked Mandatory (*).`
          : `Field "${cleanLabel}" set to Optional.`,
        'info'
      );
    }
  };

  return (
    <div className={gridClassName}>
      {orderedKeys.map((key, idx) => {
        const item = itemMap.get(key);
        if (!item) return null;

        const fieldKey = `${layoutId}:${key}`;
        const defaultMandatory = /\*\s*$/.test(item.label.trim());
        const rule = getFieldRule(state.settings, fieldKey, defaultMandatory);
        const cleanLabel = stripTrailingAsterisk(item.label);

        if (rule.hidden && !isFieldRulesActive) {
          return null;
        }

        const isLocked = rule.readOnly && !isFieldRulesActive;
        const isDropTarget = dragKey !== null && dragOverKey === key && dragKey !== key;

        return (
          <div
            key={key}
            data-field-key={fieldKey}
            data-field-label={cleanLabel}
            data-field-mandatory={rule.mandatory && !rule.hidden && !rule.readOnly ? 'true' : undefined}
            data-field-readonly={isLocked ? 'true' : undefined}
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
              isFieldRulesActive
                ? rule.hidden
                  ? 'rounded-md border border-dashed border-[#EF4444]/60 bg-[#FEF2F2]/70 p-1.5 opacity-75'
                  : 'rounded-md border border-dashed border-[#3B82F6]/60 bg-[#EFF6FF]/40 p-1.5'
                : arrangeMode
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
              className="group/label flex items-center justify-between gap-1.5 mb-1 cursor-grab active:cursor-grabbing select-none"
            >
              <div className="flex items-center gap-1 min-w-0">
                <GripVertical
                  className={`h-3 w-3 shrink-0 transition-all ${
                    arrangeMode
                      ? 'text-[#9E1B32] opacity-90 w-3'
                      : 'text-[#94A3B8] w-0 opacity-0 group-hover/label:w-3 group-hover/label:opacity-80'
                  }`}
                />
                <label className={`${item.labelClassName || FORM_LABEL_CLS} !mb-0 cursor-grab truncate`}>
                  {cleanLabel}
                  {rule.mandatory && !rule.hidden && (
                    <span className="text-[#DC2626] font-bold ml-0.5">*</span>
                  )}
                </label>
                {isLocked && (
                  <span
                    title="Locked by Admin (View Only)"
                    className="inline-flex items-center gap-0.5 rounded bg-[#F1F5F9] px-1 py-0.5 text-[9px] font-bold text-[#64748B] shrink-0"
                  >
                    <Lock className="h-2.5 w-2.5" />
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {!isLocked && item.extraLabelActions}
                {isFieldRulesActive && (
                  <div className="inline-flex items-center gap-0.5 ml-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateFieldRule(fieldKey, cleanLabel, { hidden: !rule.hidden })
                      }
                      title={rule.hidden ? 'Hidden — Click to Show Field' : 'Visible — Click to Hide Field'}
                      className={`inline-flex items-center gap-0.5 rounded border px-1 py-0.5 text-[9.5px] font-bold cursor-pointer ${
                        rule.hidden
                          ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]'
                          : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      {rule.hidden ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                      {rule.hidden && <span>HIDDEN</span>}
                    </button>
                    <button
                      type="button"
                      disabled={rule.hidden}
                      onClick={() =>
                        updateFieldRule(fieldKey, cleanLabel, { readOnly: !rule.readOnly })
                      }
                      title={
                        rule.readOnly
                          ? 'View Only (Locked) — Click to allow Edit Access'
                          : 'Full Access (Editable) — Click to Lock View Only'
                      }
                      className={`inline-flex items-center rounded border px-1 py-0.5 text-[9.5px] font-bold cursor-pointer disabled:opacity-40 ${
                        rule.readOnly
                          ? 'border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]'
                          : 'border-[#CBD5E1] bg-white text-[#047857] hover:bg-[#ECFDF5]'
                      }`}
                    >
                      {rule.readOnly ? (
                        <Lock className="h-2.5 w-2.5" />
                      ) : (
                        <Unlock className="h-2.5 w-2.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={rule.hidden}
                      onClick={() =>
                        updateFieldRule(fieldKey, cleanLabel, { mandatory: !rule.mandatory })
                      }
                      title={
                        rule.mandatory
                          ? 'Mandatory (*) — Click to make Optional'
                          : 'Optional — Click to mark Mandatory (*)'
                      }
                      className={`inline-flex items-center justify-center min-w-[18px] rounded border px-1 py-0.5 text-[10px] font-extrabold leading-none cursor-pointer disabled:opacity-40 ${
                        rule.mandatory
                          ? 'border-[#DC2626] bg-[#DC2626] text-white'
                          : 'border-[#CBD5E1] bg-white text-[#64748B] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      *
                    </button>
                  </div>
                )}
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
            <div
              className={
                isLocked
                  ? 'pointer-events-none opacity-75 select-none rounded bg-[#F8FAFC]'
                  : rule.hidden && isFieldRulesActive
                  ? 'pointer-events-none opacity-50'
                  : undefined
              }
              aria-disabled={isLocked ? true : undefined}
              onFocusCapture={(e) => {
                if (isLocked) {
                  (e.target as HTMLElement).blur();
                }
              }}
            >
              {item.render()}
            </div>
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
