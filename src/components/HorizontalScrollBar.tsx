import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalScrollBarProps {
  targetRef: React.RefObject<HTMLDivElement | null>;
  step?: number;
  label?: string;
}

export default function HorizontalScrollBar({
  targetRef,
  step = 320,
  label,
}: HorizontalScrollBarProps) {
  const [state, setState] = useState({
    canLeft: false,
    canRight: false,
    overflows: false,
    thumbLeftPct: 0,
    thumbWidthPct: 100,
  });

  const update = useCallback(() => {
    const el = targetRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const maxScroll = Math.max(0, scrollWidth - clientWidth);
    const overflows = maxScroll > 2;
    const thumbWidthPct = scrollWidth > 0 ? Math.min(100, Math.max(12, (clientWidth / scrollWidth) * 100)) : 100;
    const thumbLeftPct =
      maxScroll > 0 ? Math.min(100 - thumbWidthPct, (scrollLeft / maxScroll) * (100 - thumbWidthPct)) : 0;

    setState(prev => {
      const next = {
        canLeft: scrollLeft > 2,
        canRight: scrollLeft < maxScroll - 2,
        overflows,
        thumbLeftPct,
        thumbWidthPct,
      };
      if (
        prev.canLeft === next.canLeft &&
        prev.canRight === next.canRight &&
        prev.overflows === next.overflows &&
        Math.abs(prev.thumbLeftPct - next.thumbLeftPct) < 0.2 &&
        Math.abs(prev.thumbWidthPct - next.thumbWidthPct) < 0.2
      ) {
        return prev;
      }
      return next;
    });
  }, [targetRef]);

  useEffect(() => {
    const el = targetRef.current;
    if (!el) return;
    update();

    const scheduleUpdate = () => {
      update();
      window.requestAnimationFrame(update);
    };

    el.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    const vv = window.visualViewport;
    vv?.addEventListener('resize', scheduleUpdate);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleUpdate);
      resizeObserver.observe(el);
      if (el.firstElementChild) resizeObserver.observe(el.firstElementChild);
    }

    let mutationObserver: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(scheduleUpdate);
      mutationObserver.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    }

    const timer = window.setTimeout(update, 150);
    return () => {
      el.removeEventListener('scroll', update);
      window.removeEventListener('resize', scheduleUpdate);
      vv?.removeEventListener('resize', scheduleUpdate);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.clearTimeout(timer);
    };
  }, [targetRef, update]);

  const handleScroll = (delta: number) => {
    targetRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = targetRef.current;
    if (!el) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    el.scrollTo({ left: ratio * maxScroll, behavior: 'smooth' });
  };

  if (!state.overflows) {
    return null;
  }

  return (
    <div className="print:hidden flex items-center gap-2 px-2.5 py-1.5 border-t bg-slate-100/95 dark:bg-slate-800/90 border-slate-300 dark:border-slate-600 transition-colors">
      <button
        type="button"
        onClick={() => handleScroll(-step)}
        disabled={!state.canLeft}
        aria-label={`Scroll ${label ? `${label} ` : ''}left`}
        title="Scroll left"
        className="inline-flex items-center gap-0.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
        <span>Left</span>
      </button>

      <div
        role="presentation"
        onClick={handleTrackClick}
        title="Click anywhere on bar to jump horizontally"
        className="relative flex-1 h-2.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden cursor-pointer"
      >
        <div
          className="absolute top-0 bottom-0 rounded-full bg-blue-600 dark:bg-blue-500 transition-colors"
          style={{
            left: `${state.thumbLeftPct}%`,
            width: `${state.thumbWidthPct}%`,
          }}
        />
      </div>

      <button
        type="button"
        onClick={() => handleScroll(step)}
        disabled={!state.canRight}
        aria-label={`Scroll ${label ? `${label} ` : ''}right`}
        title="Scroll right"
        className="inline-flex items-center gap-0.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <span>Right</span>
        <ChevronRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
