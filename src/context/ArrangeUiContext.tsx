import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ModuleKey } from '../types/erp';

const ARRANGE_STORAGE_KEY = 'mainetti_arrange_ui_v1';

export function mergeLayoutOrder<T extends string>(saved: unknown, defaults: readonly T[]): T[] {
  if (!Array.isArray(saved)) return [...defaults];
  const valid = saved.filter((item): item is T => typeof item === 'string' && defaults.includes(item as T));
  const missing = defaults.filter((d) => !valid.includes(d));
  return [...valid, ...missing];
}

export function reorderLayoutItems<T extends string>(list: readonly T[], fromKey: T, toKey: T): T[] {
  if (fromKey === toKey) return [...list];
  const next = [...list];
  const fromIdx = next.indexOf(fromKey);
  const toIdx = next.indexOf(toKey);
  if (fromIdx === -1 || toIdx === -1) return [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function nudgeLayoutItem<T extends string>(list: readonly T[], key: T, dir: -1 | 1): T[] {
  const idx = list.indexOf(key);
  const target = idx + dir;
  if (idx === -1 || target < 0 || target >= list.length) return [...list];
  const next = [...list];
  const [moved] = next.splice(idx, 1);
  next.splice(target, 0, moved);
  return next;
}

interface CustomResetRegistration {
  isCustomized: boolean;
  onReset: () => void;
}

interface ArrangeUiContextValue {
  activeModule: ModuleKey;
  arrangeMode: boolean;
  setArrangeMode: React.Dispatch<React.SetStateAction<boolean>>;
  fieldRulesMode: boolean;
  setFieldRulesMode: React.Dispatch<React.SetStateAction<boolean>>;
  getOrder: <T extends string>(layoutId: string, defaults: readonly T[]) => T[];
  reorder: <T extends string>(layoutId: string, defaults: readonly T[], fromKey: T, toKey: T) => void;
  nudge: <T extends string>(layoutId: string, defaults: readonly T[], key: T, dir: -1 | 1) => void;
  isLayoutCustomized: (layoutId: string, defaults: readonly string[]) => boolean;
  isCurrentModuleCustomized: boolean;
  resetCurrentModule: () => void;
  registerModuleReset: (module: ModuleKey, reg: CustomResetRegistration | null) => void;
}

const ArrangeUiContext = createContext<ArrangeUiContextValue | null>(null);

export const ArrangeUiProvider: React.FC<{
  activeModule: ModuleKey;
  children: React.ReactNode;
}> = ({ activeModule, children }) => {
  const [arrangeMode, setArrangeMode] = useState(false);
  const [fieldRulesMode, setFieldRulesMode] = useState(false);
  const [layouts, setLayouts] = useState<Record<string, string[]>>(() => {
    try {
      const raw = localStorage.getItem(ARRANGE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Ignore storage read errors
    }
    return {};
  });

  const [customResets, setCustomResets] = useState<Partial<Record<ModuleKey, CustomResetRegistration>>>({});

  useEffect(() => {
    try {
      localStorage.setItem(ARRANGE_STORAGE_KEY, JSON.stringify(layouts));
    } catch {
      // Ignore storage quota errors
    }
  }, [layouts]);

  const registerModuleReset = useCallback((module: ModuleKey, reg: CustomResetRegistration | null) => {
    setCustomResets((prev) => {
      const existing = prev[module];
      if (!reg && !existing) return prev;
      if (reg && existing && existing.isCustomized === reg.isCustomized && existing.onReset === reg.onReset) {
        return prev;
      }
      const next = { ...prev };
      if (reg) {
        next[module] = reg;
      } else {
        delete next[module];
      }
      return next;
    });
  }, []);

  const getOrder = useCallback(
    <T extends string>(layoutId: string, defaults: readonly T[]): T[] => {
      return mergeLayoutOrder(layouts[layoutId], defaults);
    },
    [layouts]
  );

  const reorder = useCallback(
    <T extends string>(layoutId: string, defaults: readonly T[], fromKey: T, toKey: T) => {
      setLayouts((prev) => {
        const current = mergeLayoutOrder(prev[layoutId], defaults);
        const updated = reorderLayoutItems(current, fromKey, toKey);
        return { ...prev, [layoutId]: updated };
      });
    },
    []
  );

  const nudge = useCallback(
    <T extends string>(layoutId: string, defaults: readonly T[], key: T, dir: -1 | 1) => {
      setLayouts((prev) => {
        const current = mergeLayoutOrder(prev[layoutId], defaults);
        const updated = nudgeLayoutItem(current, key, dir);
        return { ...prev, [layoutId]: updated };
      });
    },
    []
  );

  const isLayoutCustomized = useCallback(
    (layoutId: string, defaults: readonly string[]) => {
      const saved = layouts[layoutId];
      if (!saved) return false;
      const merged = mergeLayoutOrder(saved, defaults);
      return merged.some((k, idx) => k !== defaults[idx]);
    },
    [layouts]
  );

  const isCurrentModuleCustomized = useMemo(() => {
    const prefix = `${activeModule}:`;
    const hasPrefixLayouts = Object.keys(layouts).some((key) => key.startsWith(prefix));
    const hasCustom = Boolean(customResets[activeModule]?.isCustomized);
    return hasPrefixLayouts || hasCustom;
  }, [activeModule, layouts, customResets]);

  const resetCurrentModule = useCallback(() => {
    const prefix = `${activeModule}:`;
    setLayouts((prev) => {
      const next: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(prefix)) {
          next[k] = v;
        }
      }
      return next;
    });
    customResets[activeModule]?.onReset();
    setArrangeMode(false);
  }, [activeModule, customResets]);

  const value = useMemo<ArrangeUiContextValue>(
    () => ({
      activeModule,
      arrangeMode,
      setArrangeMode,
      fieldRulesMode,
      setFieldRulesMode,
      getOrder,
      reorder,
      nudge,
      isLayoutCustomized,
      isCurrentModuleCustomized,
      resetCurrentModule,
      registerModuleReset,
    }),
    [
      activeModule,
      arrangeMode,
      fieldRulesMode,
      getOrder,
      reorder,
      nudge,
      isLayoutCustomized,
      isCurrentModuleCustomized,
      resetCurrentModule,
      registerModuleReset,
    ]
  );

  return <ArrangeUiContext.Provider value={value}>{children}</ArrangeUiContext.Provider>;
};

export function useArrangeUiContext(): ArrangeUiContextValue {
  const ctx = useContext(ArrangeUiContext);
  if (!ctx) {
    throw new Error('useArrangeUiContext must be used inside ArrangeUiProvider');
  }
  return ctx;
}
