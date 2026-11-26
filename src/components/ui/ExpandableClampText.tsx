import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface ExpandableClampTextProps {
  text: string;
  maxLines?: 1 | 2 | 3;
  className?: string;
}

export const ExpandableClampText: React.FC<ExpandableClampTextProps> = ({
  text,
  maxLines = 2,
  className = '',
}) => {
  const pRef = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [isOverflowing, setIsOverflowing] = useState(false);

  const clampClass =
    maxLines === 1 ? 'line-clamp-1' : maxLines === 3 ? 'line-clamp-3' : 'line-clamp-2';

  const measureOverflow = () => {
    const el = pRef.current;
    if (!el || expanded) return;
    setIsOverflowing(el.scrollHeight > el.clientHeight + 1);
  };

  useLayoutEffect(() => {
    measureOverflow();
  }, [text, maxLines, expanded]);

  useEffect(() => {
    const el = pRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!expanded && pRef.current) {
        setIsOverflowing(pRef.current.scrollHeight > pRef.current.clientHeight + 1);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded]);

  return (
    <div className="min-w-0 max-w-full sm:max-w-[460px]">
      <p
        ref={pRef}
        className={`${className} ${expanded ? 'whitespace-normal break-words' : `${clampClass} break-words`}`}
      >
        {text}
      </p>
      {(isOverflowing || expanded) && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((prev) => !prev);
          }}
          className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-[#9E1B32] hover:text-[#7D1527] hover:underline"
        >
          {expanded ? (
            <>
              <ChevronUp className="h-3 w-3" />
              <span>Hide</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3 w-3" />
              <span>Show more</span>
            </>
          )}
        </button>
      )}
    </div>
  );
};
