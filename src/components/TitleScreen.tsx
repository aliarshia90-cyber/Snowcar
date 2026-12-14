import React from 'react';
import { Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface TitleScreenProps {
  hud: HudSnapshot;
  onStart: (freshRun: boolean) => void;
  onToggleMute: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hud,
  onStart,
  onToggleMute,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Subtle Top-Left Atmospheric Scrim for crisp text contrast without blocking the 3D town */}
      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto max-w-lg bg-[#0f1722]/88 border border-white/15 rounded-2xl p-6 md:p-8 shadow-2xl">
          {/* Bespoke Inline SVG Title Lockup */}
          <div className="mb-4">
            <svg
              viewBox="0 0 380 86"
              className="w-full max-w-[330px] h-auto"
              role="img"
              aria-label="Alpine Plow"
            >
              {/* Stylized Snowplow Blade Crest */}
              <path
                d="M10 56 L26 24 L54 24 L44 48 L62 56 Z"
                fill="#f59e0b"
              />
              <path
                d="M14 58 L64 58 L60 64 L10 64 Z"
                fill="#e2e8f0"
              />
              <rect x="30" y="16" width="12" height="6" rx="2" fill="#ef4444" />

              {/* Title Wordmark */}
              <text
                x="76"
                y="45"
                fill="#f8fafc"
                fontFamily="Outfit, sans-serif"
                fontWeight="800"
                fontSize="36"
                letterSpacing="-0.5"
              >
                ALPINE PLOW
              </text>
              <text
                x="78"
                y="68"
                fill="#93c5fd"
                fontFamily="Plus Jakarta Sans, sans-serif"
                fontWeight="600"
                fontSize="13.5"
                letterSpacing="1.6"
              >
                COZY MOUNTAIN TOWN
              </text>
            </svg>
          </div>

          <p className="text-slate-300 text-sm md:text-base leading-relaxed mb-6">
            Clear drifted alpine streets, chain sideways snow-drifts for combo payouts, and upgrade your rig at the town garage.
          </p>

          {hud.hasSavedProgress && (
            <div className="flex items-center gap-3 text-xs text-slate-300 mb-5 font-mono-num">
              <span>Shift {hud.shiftLevel}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>${hud.money.toLocaleString()} Snow Bucks</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>Best Shift {hud.bestShift}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onStart(false)}
              className="inline-flex items-center gap-2.5 px-6 py-3 min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-display font-bold text-base transition-all cursor-pointer shadow-lg focus-visible:outline-2 focus-visible:outline-amber-300"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{hud.hasSavedProgress ? 'Continue Plowing' : 'Start Plowing'}</span>
            </button>

            {hud.hasSavedProgress && (
              <button
                type="button"
                onClick={() => onStart(true)}
                className="inline-flex items-center gap-2 px-4 py-3 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 font-medium text-sm transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>New Career</span>
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={hud.muted ? 'Unmute Sound' : 'Mute Sound'}
          className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#0f1722]/88 hover:bg-slate-800 border border-white/15 text-slate-200 text-sm font-medium transition-colors cursor-pointer"
        >
          {hud.muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
          <span>{hud.muted ? 'Sound Off' : 'Sound On'}</span>
        </button>
      </div>

      {/* Single flat control-hint line at bottom */}
      <div className="flex justify-center">
        <div className="bg-[#0f1722]/88 border border-white/12 rounded-xl px-5 py-2.5 text-xs md:text-sm text-slate-300 font-medium tracking-wide">
          WASD / Arrows Drive <span className="text-slate-500 mx-1.5">·</span> Space Drift{' '}
          <span className="text-slate-500 mx-1.5">·</span> Shift Boost{' '}
          <span className="text-slate-500 mx-1.5">·</span> B Garage{' '}
          <span className="text-slate-500 mx-1.5">·</span> Enter Start
        </div>
      </div>
    </div>
  );
};
