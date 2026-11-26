import { useState, useEffect } from 'react';

export function useArrangeUi<T extends string>(storageKey: string, defaultOrder: T[]) {
  const [arrangeMode, setArrangeMode] = useState(false);
  const [fieldOrder, setFieldOrder] = useState<T[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const missing = defaultOrder.filter((k) => !parsed.includes(k));
          return [...parsed, ...missing];
        }
      }
    } catch {
      // fallback
    }
    return defaultOrder;
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(fieldOrder));
    } catch {
      // fallback
    }
  }, [storageKey, fieldOrder]);

  const isCustomized = JSON.stringify(fieldOrder) !== JSON.stringify(defaultOrder);

  const resetLayout = () => {
    setFieldOrder(defaultOrder);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // fallback
    }
  };

  const reorder = (dragKey: T, dropKey: T) => {
    setFieldOrder((prev) => {
      const copy = [...prev];
      const fromIdx = copy.indexOf(dragKey);
      const toIdx = copy.indexOf(dropKey);
      if (fromIdx !== -1 && toIdx !== -1) {
        copy.splice(fromIdx, 1);
        copy.splice(toIdx, 0, dragKey);
      }
      return copy;
    });
  };

  const nudge = (key: T, direction: -1 | 1) => {
    setFieldOrder((prev) => {
      const copy = [...prev];
      const idx = copy.indexOf(key);
      const targetIdx = idx + direction;
      if (idx !== -1 && targetIdx >= 0 && targetIdx < copy.length) {
        const temp = copy[idx];
        copy[idx] = copy[targetIdx];
        copy[targetIdx] = temp;
      }
      return copy;
    });
  };

  return {
    arrangeMode,
    setArrangeMode,
    fieldOrder,
    setFieldOrder,
    isCustomized,
    resetLayout,
    reorder,
    nudge,
  };
}
