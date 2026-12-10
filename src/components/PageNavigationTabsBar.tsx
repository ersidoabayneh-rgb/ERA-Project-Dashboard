import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface PageNavTab {
  id: string;
  label: string;
  badgeCount?: number;
}

interface PageNavigationTabsBarProps {
  tabs: PageNavTab[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
}

export const PageNavigationTabsBar: React.FC<PageNavigationTabsBarProps> = ({
  tabs,
  activeTab,
  onSelectTab
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [hasOverflow, setHasOverflow] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    const overflowing = maxScrollLeft > 2;
    setHasOverflow(overflowing);
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > 2);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollContainerRef.current;
    if (!el) return;

    const handleScroll = () => updateScrollState();
    el.addEventListener('scroll', handleScroll, { passive: true });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => updateScrollState()) : null;
    if (resizeObserver) {
      resizeObserver.observe(el);
    }
    window.addEventListener('resize', updateScrollState);

    return () => {
      el.removeEventListener('scroll', handleScroll);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [updateScrollState, tabs.length]);

  // Translate vertical mouse-wheel scrolling into horizontal scrolling when hovering over the tab strip
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 2) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  // Automatically bring newly selected tab into view horizontally
  useEffect(() => {
    const activeBtn = tabButtonRefs.current[activeTab];
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activeTab]);

  const scrollTabsBy = (direction: 'left' | 'right') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(el.clientWidth * 0.55));
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth'
    });
  };

  return (
    <div
      className="flex items-center gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-1 print:hidden"
      role="navigation"
      aria-label="Project pages navigation"
    >
      {hasOverflow && (
        <button
          type="button"
          onClick={() => scrollTabsBy('left')}
          disabled={!canScrollLeft}
          aria-label="Scroll page tabs left"
          title="Scroll tabs left"
          className={`shrink-0 p-1.5 rounded-xl border transition ${
            canScrollLeft
              ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer shadow-2xs'
              : 'bg-slate-50 dark:bg-slate-900 border-slate-200/60 dark:border-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed'
          }`}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      )}

      <div
        ref={scrollContainerRef}
        className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto tab-strip-horizontal-scroll py-1.5 text-xs font-bold font-mono"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={(node) => {
              tabButtonRefs.current[tab.id] = node;
            }}
            type="button"
            onClick={() => onSelectTab(tab.id)}
            className={`px-3 py-2 rounded-xl transition duration-150 whitespace-nowrap relative shrink-0 cursor-pointer ${
              activeTab === tab.id
                ? 'bg-blue-600 dark:bg-blue-500 text-white shadow-sm'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            {tab.label}
            {tab.badgeCount && tab.badgeCount > 0 ? (
              <span className="absolute -top-1 -right-1 bg-rose-600 text-white text-[9px] font-black w-4 h-4 rounded-full flex items-center justify-center animate-pulse">
                {tab.badgeCount}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {hasOverflow && (
        <button
          type="button"
          onClick={() => scrollTabsBy('right')}
          disabled={!canScrollRight}
          aria-label="Scroll page tabs right"
          title="Scroll tabs right"
          className={`shrink-0 p-1.5 rounded-xl border transition ${
            canScrollRight
              ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer shadow-2xs'
              : 'bg-slate-50 dark:bg-slate-900 border-slate-200/60 dark:border-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed'
          }`}
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

export default PageNavigationTabsBar;
