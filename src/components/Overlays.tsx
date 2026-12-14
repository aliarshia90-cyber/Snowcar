import React from 'react';
import { ArrowRight, Play, Volume2, VolumeX, Wrench, LogOut } from 'lucide-react';
import { getShiftConfig } from '../game/constants';
import { HudSnapshot } from '../game/types';

interface PauseModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onOpenShop: () => void;
  onToggleMute: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  hud,
  onResume,
  onOpenShop,
  onToggleMute,
  onReturnTitle,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/65">
      <div className="w-full max-w-sm bg-[#121c2a] border border-white/15 rounded-2xl p-6 shadow-2xl">
        <h2 className="font-display font-bold text-2xl text-slate-100 mb-1">
          Shift Paused
        </h2>
        <p className="text-xs text-slate-400 mb-5 font-mono-num">
          Shift {hud.shiftLevel} · {hud.snowClearedPct}% cleared · ${hud.money.toLocaleString()}
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full inline-flex items-center justify-center gap-2 py-3 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm cursor-pointer transition-colors"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume Plowing</span>
          </button>

          <button
            type="button"
            onClick={onOpenShop}
            className="w-full inline-flex items-center justify-center gap-2 py-3 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm cursor-pointer transition-colors"
          >
            <Wrench className="w-4 h-4 text-amber-400" />
            <span>Open Garage Shop</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="w-full inline-flex items-center justify-center gap-2 py-3 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm cursor-pointer transition-colors"
          >
            {hud.muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-sky-300" />}
            <span>{hud.muted ? 'Unmute Sound' : 'Mute Sound'}</span>
          </button>

          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full inline-flex items-center justify-center gap-2 py-3 min-h-[44px] rounded-xl bg-transparent hover:bg-slate-800/70 text-slate-300 border border-white/10 font-medium text-sm cursor-pointer transition-colors mt-1"
          >
            <LogOut className="w-4 h-4" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface ShiftCompleteModalProps {
  hud: HudSnapshot;
  onNextShift: () => void;
  onOpenShop: () => void;
}

export const ShiftCompleteModal: React.FC<ShiftCompleteModalProps> = ({
  hud,
  onNextShift,
  onOpenShop,
}) => {
  const cfg = getShiftConfig(hud.shiftLevel);
  const nextCfg = getShiftConfig(hud.shiftLevel + 1);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/65">
      <div className="w-full max-w-md bg-[#121c2a] border border-amber-400/35 rounded-2xl p-6 md:p-7 shadow-2xl">
        <div className="text-xs font-semibold text-amber-400 mb-1">
          Shift {hud.shiftLevel} Complete
        </div>
        <h2 className="font-display font-extrabold text-2xl md:text-3xl text-slate-100 mb-2">
          {cfg.name} Cleared!
        </h2>
        <p className="text-sm text-slate-300 mb-5">
          The mountain town streets are open for business. Ready your plow for the next incoming storm.
        </p>

        <div className="bg-[#182436] border border-white/10 rounded-xl p-4 space-y-2.5 mb-6 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Streets Cleared</span>
            <span className="font-mono-num font-bold text-sky-300">{hud.snowClearedPct}%</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Shift Completion Bonus</span>
            <span className="font-mono-num font-bold text-emerald-400">+${cfg.shiftBonus}</span>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-white/10">
            <span className="text-slate-200 font-semibold">Garage Balance</span>
            <span className="font-mono-num font-bold text-amber-400 text-base">
              ${hud.money.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onOpenShop}
            className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-white/10 font-display font-bold text-sm cursor-pointer transition-colors"
          >
            <Wrench className="w-4 h-4 text-amber-400" />
            <span>Upgrade Truck</span>
          </button>

          <button
            type="button"
            onClick={onNextShift}
            className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm cursor-pointer transition-colors"
          >
            <span>Next: {nextCfg.name}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
