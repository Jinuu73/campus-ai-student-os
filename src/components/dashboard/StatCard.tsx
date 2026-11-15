import React from 'react';
import { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle: string;
  change?: string;
  changePositive?: boolean;
  icon: LucideIcon;
  colorScheme: 'purple' | 'blue' | 'emerald' | 'amber';
  badge?: string;
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  change,
  changePositive = true,
  icon: Icon,
  colorScheme,
  badge,
  onClick,
}) => {
  const schemeStyles = {
    purple: {
      border: 'hover:border-purple-500/40',
      iconBg: 'bg-purple-500/15 text-purple-400 group-hover:bg-purple-500/25',
      glow: 'group-hover:shadow-[0_0_25px_rgba(168,85,247,0.15)]',
      accent: 'text-purple-400',
    },
    blue: {
      border: 'hover:border-sky-500/40',
      iconBg: 'bg-sky-500/15 text-sky-400 group-hover:bg-sky-500/25',
      glow: 'group-hover:shadow-[0_0_25px_rgba(56,189,248,0.15)]',
      accent: 'text-sky-400',
    },
    emerald: {
      border: 'hover:border-emerald-500/40',
      iconBg: 'bg-emerald-500/15 text-emerald-400 group-hover:bg-emerald-500/25',
      glow: 'group-hover:shadow-[0_0_25px_rgba(16,185,129,0.15)]',
      accent: 'text-emerald-400',
    },
    amber: {
      border: 'hover:border-amber-500/40',
      iconBg: 'bg-amber-500/15 text-amber-400 group-hover:bg-amber-500/25',
      glow: 'group-hover:shadow-[0_0_25px_rgba(245,158,11,0.15)]',
      accent: 'text-amber-400',
    },
  }[colorScheme];

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      className={`p-5 rounded-2xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.08] transition-all duration-300 relative group overflow-hidden ${
        schemeStyles.border
      } ${schemeStyles.glow} ${onClick ? 'cursor-pointer' : ''}`}
    >
      {/* Background radial accent */}
      <div className="absolute -top-10 -right-10 w-24 h-24 bg-white/[0.02] rounded-full blur-2xl group-hover:scale-150 transition-transform duration-500 pointer-events-none" />

      <div className="flex items-start justify-between mb-3">
        <span className="text-xs font-semibold text-slate-400 tracking-wide uppercase">
          {title}
        </span>
        <div
          className={`flex items-center justify-center w-9 h-9 rounded-xl transition-all duration-300 ${schemeStyles.iconBg}`}
        >
          <Icon className="w-4 h-4" />
        </div>
      </div>

      <div className="flex items-baseline gap-2 mb-1.5">
        <span className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
          {value}
        </span>
        {badge && (
          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] text-slate-300">
            {badge}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400 truncate">{subtitle}</span>
        {change && (
          <span
            className={`font-semibold shrink-0 ${
              changePositive ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {change}
          </span>
        )}
      </div>
    </div>
  );
};
