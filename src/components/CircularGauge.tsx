import React from 'react';
import { motion } from 'motion/react';

interface CircularGaugeProps {
  value: number;
  label: string;
  max?: number;
  isCost?: boolean;
  isElapsed?: boolean;
  kpiCode?: string;       // e.g. 'G1'
  kpiScore?: number;      // e.g. 84.5
  onKpiClick?: () => void; // cross-navigation function
  variant?: 'default' | 'compact' | 'master';
}

export default function CircularGauge({
  value,
  label,
  max = 100,
  isCost = false,
  isElapsed = false,
  kpiCode,
  kpiScore,
  onKpiClick,
  variant = 'default',
}: CircularGaugeProps) {
  const displayValue = Math.max(0, value !== null && value !== undefined && !isNaN(value) ? value : 0);
  const arcClamped = Math.min(max, displayValue);
  const percent = max > 0 ? (arcClamped / max) : 0;
  
  // SVG Arc configuration
  const radius = 50;
  const strokeWidth = 8;
  const circumference = 2 * Math.PI * radius;
  
  // We draw a semi-circle or full arc (270 degree arc)
  const arcLength = circumference * 0.75;
  const strokeDashoffset = arcLength - percent * arcLength;
  
  // Decide the color based on EVM or status type
  let color = 'stroke-emerald-500 text-emerald-500';
  if (isCost) {
    if (displayValue < 10) {
      color = 'stroke-emerald-500 text-emerald-500';
    } else if (displayValue < 25) {
      color = 'stroke-amber-500 text-amber-500';
    } else {
      color = 'stroke-rose-500 text-rose-500';
    }
  } else if (isElapsed) {
    if (displayValue < 50) {
      color = 'stroke-emerald-400 text-emerald-400';
    } else if (displayValue < 75) {
      color = 'stroke-amber-500 text-amber-500';
    } else if (displayValue <= 100) {
      color = 'stroke-rose-600 text-rose-600';
    } else {
      color = 'stroke-rose-600 text-rose-600';
    }
  } else if (kpiCode === 'G8') {
    if (displayValue <= 50) {
      color = 'stroke-emerald-500 text-emerald-500';
    } else if (displayValue <= 75) {
      color = 'stroke-amber-500 text-amber-500';
    } else {
      color = 'stroke-rose-500 text-rose-500';
    }
  } else {
    // Normal progress: high is good, low is bad
    if (displayValue >= 75) {
      color = 'stroke-emerald-500 text-emerald-500';
    } else if (displayValue >= 50) {
      color = 'stroke-amber-500 text-amber-500';
    } else {
      color = 'stroke-rose-500 text-rose-500';
    }
  }

  const isYellow = color.includes('amber-500');
  const strokeStyle = isYellow ? { stroke: '#ffff00' } : {};
  
  const isCompact = variant === 'compact';
  const isMaster = variant === 'master';
  
  const valueStr = displayValue.toFixed(2);

  // SVG viewBox proportional typography (SVG units out of 120)
  const baseFontSize = valueStr.length > 6 ? 13.5 : (valueStr.length > 5 ? 15.5 : (valueStr.length > 4 ? 18.5 : 21));
  const symbolFontSize = baseFontSize * 0.58;

  return (
    <div 
      onClick={onKpiClick}
      className={isCompact 
        ? `flex flex-col items-center justify-center w-full group relative ${onKpiClick ? 'cursor-pointer' : ''}`
        : isMaster
          ? `flex flex-col items-center justify-between bg-white dark:bg-slate-800 p-4 sm:p-5 rounded-2xl border border-slate-100 dark:border-slate-700/50 shadow-sm hover:shadow-md transition-all duration-300 w-full h-[195px] sm:h-[225px] group relative overflow-hidden ${onKpiClick ? 'cursor-pointer hover:border-blue-400 dark:hover:border-blue-500' : ''}`
          : `flex flex-col items-center justify-between bg-white dark:bg-slate-800 p-3 sm:p-3.5 rounded-xl border border-slate-100 dark:border-slate-700/50 shadow-2xs hover:shadow-xs transition-all duration-300 w-full h-[160px] sm:h-[185px] group relative overflow-hidden ${onKpiClick ? 'cursor-pointer hover:border-blue-400 dark:hover:border-blue-500' : ''}`
      }
    >
      {!isCompact && (
        <div className="absolute inset-0 bg-gradient-to-br from-slate-50/50 to-transparent dark:from-slate-700/10 dark:to-transparent pointer-events-none" />
      )}

      <div className={`relative w-full aspect-square flex items-center justify-center my-auto ${
        isMaster ? 'max-w-[135px] sm:max-w-[160px]' : 'max-w-[108px] sm:max-w-[128px]'
      }`}>
        <svg className="w-full h-full" viewBox="0 0 120 120">
          <g transform="rotate(-225 60 60)">
            {/* Background circle track */}
            <circle
              cx="60"
              cy="60"
              r={radius}
              className="stroke-slate-100 dark:stroke-slate-700/50 fill-none"
              strokeWidth={strokeWidth}
              strokeDasharray={`${arcLength} ${circumference}`}
              strokeLinecap="round"
            />
            {/* Active colored arc with smooth entrance animation */}
            <motion.circle
              cx="60"
              cy="60"
              r={radius}
              className={`fill-none ${isYellow ? '' : color}`}
              style={{
                ...strokeStyle,
                transition: 'stroke 0.6s ease-in-out'
              }}
              strokeWidth={strokeWidth + 0.5}
              strokeDasharray={`${arcLength} ${circumference}`}
              initial={{ strokeDashoffset: arcLength }}
              animate={{ strokeDashoffset }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
              strokeLinecap="round"
            />
          </g>

          {/* SVG-based dynamic, perfectly proportional percentage text */}
          <text
            x="60"
            y="64"
            textAnchor="middle"
            dominantBaseline="middle"
            className="font-black font-mono fill-slate-800 dark:fill-slate-100"
            style={{
              fontSize: `${baseFontSize}px`,
              letterSpacing: '-0.03em',
              fontWeight: 900,
              ...(isYellow ? { fill: '#eab308' } : {})
            }}
          >
            {valueStr}
            <tspan
              className="font-semibold fill-slate-400 dark:fill-slate-500"
              style={{
                fontSize: `${symbolFontSize}px`,
                ...(isYellow ? { fill: '#eab308' } : {})
              }}
              dx="1"
            >
              %
            </tspan>
          </text>
        </svg>
      </div>
      
      {/* Label outside arc */}
      {!isCompact && label && (
        <span className={`font-bold text-slate-700 dark:text-slate-200 text-center tracking-tight group-hover:text-amber-500 dark:group-hover:text-amber-400 transition-colors duration-200 line-clamp-1 px-1 mt-auto pt-1 ${
          isMaster ? 'text-xs sm:text-sm font-extrabold' : 'text-[10.5px] sm:text-[12px]'
        }`}>
          {label}
        </span>
      )}
    </div>
  );
}
