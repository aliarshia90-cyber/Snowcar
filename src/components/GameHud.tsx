import React from 'react';
import { Pause, Volume2, VolumeX, Wrench, Flame, CheckCircle2 } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onOpenShop: () => void;
  onPause: () => void;
  onToggleMute: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  onOpenShop,
  onPause,
  onToggleMute,
}) => {
  const pctProgress = Math.min(100, Math.round((hud.snowClearedPct / hud.shiftTargetPct) * 100));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-5">
      {/* Top Row: Left Economy & Shift Progress, Right Utility Actions */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left Cluster */}
        <div className="bg-[#0f1722]/88 border border-white/15 rounded-xl px-4 py-3 min-w-[240px] md:min-w-[275px] shadow-lg">
          <div className="flex items-baseline justify-between gap-4 mb-1.5">
            <span className="font-display font-bold text-xl md:text-2xl text-amber-400 font-mono-num">
              ${hud.money.toLocaleString()}
            </span>
            <span className="text-xs text-slate-300 font-medium">
              Shift {hud.shiftLevel} · {hud.shiftName}
            </span>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
            <span>Streets Cleared</span>
            <span className="font-mono-num font-bold text-slate-100">
              {hud.snowClearedPct}% / {hud.shiftTargetPct}%
            </span>
          </div>

          <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-transform duration-150 origin-left"
              style={{ transform: `scaleX(${pctProgress / 100})` }}
            />
          </div>
        </div>

        {/* Top-Right Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenShop}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[42px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm transition-colors cursor-pointer shadow-md"
          >
            <Wrench className="w-4 h-4" />
            <span>Garage (B)</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={hud.muted ? 'Unmute Sound' : 'Mute Sound'}
            className="inline-flex items-center justify-center w-[42px] h-[42px] rounded-xl bg-[#0f1722]/88 hover:bg-slate-800 border border-white/15 text-slate-200 transition-colors cursor-pointer"
          >
            {hud.muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-sky-300" />}
          </button>

          <button
            type="button"
            onClick={onPause}
            aria-label="Pause Game"
            className="inline-flex items-center justify-center w-[42px] h-[42px] rounded-xl bg-[#0f1722]/88 hover:bg-slate-800 border border-white/15 text-slate-200 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center-Top Floating Notifications (Drift Combo or Bank Event) */}
      <div className="flex flex-col items-center justify-center gap-2 my-auto pointer-events-none">
        {hud.comboScore > 4 && (
          <div
            className={`px-5 py-2.5 rounded-xl border shadow-xl transition-transform duration-150 ${
              hud.isDrifting
                ? 'bg-amber-500 text-slate-950 border-amber-300 scale-105'
                : 'bg-[#0f1722]/92 text-amber-300 border-amber-400/50 scale-100'
            }`}
          >
            <div className="flex items-center gap-3 font-display font-extrabold">
              <span className="text-sm uppercase tracking-wider">
                {hud.isDrifting ? 'Snow Drift!' : 'Chain Drift'}
              </span>
              <span className="font-mono-num text-xl">
                {hud.comboScore} × {hud.comboMultiplier.toFixed(1)}
              </span>
            </div>
            {!hud.isDrifting && (
              <div className="mt-1 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-400 origin-left"
                  style={{ transform: `scaleX(${hud.comboTimerPct / 100})` }}
                />
              </div>
            )}
          </div>
        )}

        {hud.lastBankEvent && (
          <div
            key={hud.lastBankEvent.id}
            className="bg-emerald-500 text-slate-950 px-4 py-1.5 rounded-xl font-display font-bold text-sm shadow-lg"
          >
            {hud.lastBankEvent.label} +${hud.lastBankEvent.amount}
          </div>
        )}

        {hud.nearGarage && (
          <div className="pointer-events-auto bg-[#0f1722]/92 border border-amber-400/60 text-amber-200 px-4 py-2 rounded-xl text-xs md:text-sm font-semibold shadow-lg">
            Garage Service Bay · Press <span className="text-amber-400 font-mono-num font-bold">B</span> to upgrade truck
          </div>
        )}
      </div>

      {/* Bottom Row: Districts Checklist (Left), Speed & Turbo (Center), Controls Hint (Right) */}
      <div className="flex items-end justify-between gap-4">
        {/* Compact Town Districts Tracker */}
        <div className="hidden sm:block bg-[#0f1722]/85 border border-white/12 rounded-xl px-3.5 py-2.5 min-w-[205px]">
          <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
            Town Districts (Bonus Cash)
          </div>
          <div className="space-y-1">
            {hud.zones.map((z) => {
              const isHere = hud.activeZone?.id === z.id;
              return (
                <div
                  key={z.id}
                  className={`flex items-center justify-between gap-3 text-xs ${
                    z.completed
                      ? 'text-emerald-400'
                      : isHere
                      ? 'text-amber-300 font-semibold'
                      : 'text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {z.completed && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                    <span className="truncate">{z.name}</span>
                  </span>
                  <span className="font-mono-num shrink-0">
                    {z.completed ? `+$${z.bonusCash}` : `${z.clearedPct}%`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Speedometer & Turbo Gauge */}
        <div className="bg-[#0f1722]/88 border border-white/15 rounded-xl px-4 py-2.5 flex items-center gap-4 mx-auto sm:mx-0">
          <div className="text-right">
            <div className="font-mono-num font-bold text-lg text-slate-100 leading-none">
              {hud.speedKmh}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">km/h</div>
          </div>

          <div className="w-28 md:w-36">
            <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
              <span className="inline-flex items-center gap-1 font-medium">
                <Flame className={`w-3.5 h-3.5 ${hud.isTurboActive ? 'text-amber-400' : 'text-sky-300'}`} />
                Turbo
              </span>
              <span className="font-mono-num">{hud.turboCharge}%</span>
            </div>
            <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full origin-left transition-colors ${
                  hud.isTurboActive ? 'bg-amber-400' : 'bg-sky-400'
                }`}
                style={{ transform: `scaleX(${hud.turboCharge / 100})` }}
              />
            </div>
          </div>
        </div>

        {/* Subtle Single-Line Controls Reminder */}
        <div className="hidden lg:block bg-[#0f1722]/85 border border-white/12 rounded-xl px-3.5 py-2 text-xs text-slate-300">
          WASD Drive · Space Drift · Shift Turbo · B Garage
        </div>
      </div>
    </div>
  );
};
