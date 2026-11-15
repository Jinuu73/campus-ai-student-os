import React, { useState } from 'react';
import { DayStudyData } from '../../utils/academic-logic';
import { Sparkles, TrendingUp } from 'lucide-react';

interface WeeklyChartProps {
  data: DayStudyData[];
  totalHours: number;
}

export const WeeklyChart: React.FC<WeeklyChartProps> = ({ data, totalHours }) => {
  const [hoveredDay, setHoveredDay] = useState<DayStudyData | null>(null);

  const maxHours = Math.max(...data.map((d) => d.hours), 8);

  return (
    <div className="p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] relative overflow-hidden group hover:border-white/[0.12] transition-all">
      {/* Subtle background glow */}
      <div className="absolute -top-12 -right-12 w-48 h-48 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-base font-bold text-white tracking-tight">
              Weekly Study Activity
            </h3>
            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full border border-purple-500/20">
              DEMO DATA
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Hours spent across focused study sessions, coding labs, and readings
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.06] text-xs">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-slate-300 font-medium">Total:</span>
            <span className="font-bold text-white">{totalHours}h</span>
            <span className="text-emerald-400 font-semibold">(+14% vs last wk)</span>
          </div>
        </div>
      </div>

      {/* Chart Canvas / Interactive Bar Area */}
      <div className="h-44 sm:h-52 flex items-end justify-between gap-2 sm:gap-4 pt-6 pb-2 px-1 relative">
        {/* Background grid lines */}
        <div className="absolute inset-x-0 top-6 bottom-8 flex flex-col justify-between pointer-events-none opacity-20">
          <div className="border-b border-dashed border-slate-600 w-full" />
          <div className="border-b border-dashed border-slate-600 w-full" />
          <div className="border-b border-dashed border-slate-600 w-full" />
        </div>

        {/* Floating Tooltip when hovering over a day */}
        {hoveredDay && (
          <div className="absolute top-1 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 rounded-xl bg-[#0F1424] border border-purple-500/40 shadow-xl shadow-purple-950/50 flex items-center gap-3 text-xs pointer-events-none animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-purple-400" />
              <span className="font-bold text-white">{hoveredDay.day}:</span>
              <span className="text-purple-300 font-semibold">{hoveredDay.hours} hrs</span>
            </div>
            <div className="h-3 w-[1px] bg-white/20" />
            <div className="flex items-center gap-1 text-[11px] text-slate-300">
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>{hoveredDay.focusScore}% Focus</span>
            </div>
          </div>
        )}

        {/* Bars */}
        {data.map((item) => {
          const heightPercent = Math.min(100, Math.round((item.hours / maxHours) * 100));
          const isHighest = item.hours === Math.max(...data.map((d) => d.hours));
          const isHovered = hoveredDay?.day === item.day;

          return (
            <div
              key={item.day}
              onMouseEnter={() => setHoveredDay(item)}
              onMouseLeave={() => setHoveredDay(null)}
              className="flex-1 flex flex-col items-center h-full justify-end cursor-pointer group/bar relative"
            >
              {/* Peak indicator */}
              {isHighest && (
                <div className="absolute -top-4 flex items-center justify-center">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-amber-300 bg-amber-500/20 px-1.5 py-0.2 rounded border border-amber-500/30">
                    Peak
                  </span>
                </div>
              )}

              {/* Bar element */}
              <div className="w-full max-w-[42px] h-[78%] flex items-end justify-center">
                <div
                  style={{ height: `${heightPercent}%` }}
                  className={`w-full rounded-t-xl transition-all duration-300 relative ${
                    isHovered
                      ? 'bg-gradient-to-t from-purple-600 via-indigo-500 to-sky-400 shadow-[0_0_20px_rgba(168,85,247,0.5)]'
                      : isHighest
                      ? 'bg-gradient-to-t from-purple-700/80 to-purple-400 shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                      : 'bg-gradient-to-t from-slate-800/80 to-indigo-500/60 group-hover/bar:from-indigo-700 group-hover/bar:to-purple-400'
                  }`}
                >
                  {/* Subtle top cap shine */}
                  <div className="absolute top-0 inset-x-0 h-1 rounded-t-xl bg-white/40" />
                </div>
              </div>

              {/* Day Label */}
              <span
                className={`mt-2 text-xs font-medium transition-colors ${
                  isHovered || isHighest ? 'text-purple-300 font-semibold' : 'text-slate-400'
                }`}
              >
                {item.shortDay}
              </span>

              {/* Hours subtle text under label */}
              <span className="text-[10px] text-slate-500 font-mono">
                {item.hours}h
              </span>
            </div>
          );
        })}
      </div>

      {/* Footer Legend */}
      <div className="flex items-center justify-between pt-3 mt-1 border-t border-white/[0.06] text-[11px] text-slate-400">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-purple-500" />
            <span>Target: 4.0h / day</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-slate-700" />
            <span>Logged Work</span>
          </div>
        </div>
        <span className="text-slate-500 hidden sm:inline">Hover over any bar to view details</span>
      </div>
    </div>
  );
};
