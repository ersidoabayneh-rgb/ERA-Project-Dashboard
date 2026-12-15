import React, { useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';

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
  onSelectTab,
}) => {
  const [isVerticalCollapsed, setIsVerticalCollapsed] = useState(false);

  return (
    <aside
      className={`print:hidden shrink-0 w-full transition-all duration-150 ${
        isVerticalCollapsed ? 'md:w-14' : 'md:w-56 lg:w-60'
      } md:sticky md:top-3 self-start`}
      role="navigation"
      aria-label="Project pages vertical navigation"
    >
      <div className="bg-white dark:bg-slate-850 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs p-2 space-y-1.5">
        {/* Sidebar Header */}
        <div
          className={`flex items-center ${
            isVerticalCollapsed ? 'justify-center' : 'justify-between px-1'
          } pb-1.5 border-b border-slate-100 dark:border-slate-800`}
        >
          {!isVerticalCollapsed && (
            <div className="min-w-0 flex items-baseline gap-1.5">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                Pages
              </span>
              <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                · {tabs.length}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsVerticalCollapsed((prev) => !prev)}
            title={isVerticalCollapsed ? 'Expand page list' : 'Collapse page list'}
            aria-label={isVerticalCollapsed ? 'Expand page list' : 'Collapse page list'}
            className="hidden md:inline-flex items-center justify-center p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            {isVerticalCollapsed ? (
              <PanelLeftOpen className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftClose className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Stationary Vertical Page Selection List */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-1 gap-0.5">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const shortIcon = tab.label.split(' ')[0];
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                title={tab.label}
                className={`w-full flex items-center ${
                  isVerticalCollapsed ? 'md:justify-center md:px-1.5' : 'justify-between px-2.5'
                } gap-2 py-1.5 rounded-lg text-left text-[11.5px] leading-tight font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-blue-600 dark:bg-blue-500 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                }`}
              >
                <span className="truncate">
                  {isVerticalCollapsed ? (
                    <>
                      <span className="hidden md:inline">{shortIcon}</span>
                      <span className="md:hidden">{tab.label}</span>
                    </>
                  ) : (
                    tab.label
                  )}
                </span>
                {tab.badgeCount && tab.badgeCount > 0 ? (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.2 rounded-md tabular-nums shrink-0 ${
                      isActive ? 'bg-white/20 text-white' : 'bg-rose-600 text-white'
                    }`}
                  >
                    {tab.badgeCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
};

export default PageNavigationTabsBar;
