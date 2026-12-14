import React from 'react';
import { X, Wrench, Check, Palette } from 'lucide-react';
import { getUpgradeCost, PAINT_OPTIONS, UPGRADE_DEFS } from '../game/constants';
import { HudSnapshot, PaintId, UpgradeKey } from '../game/types';

interface ShopModalProps {
  hud: HudSnapshot;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onSelectPaint: (paintId: PaintId) => void;
  onClose: () => void;
}

export const ShopModal: React.FC<ShopModalProps> = ({
  hud,
  onBuyUpgrade,
  onSelectPaint,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-slate-950/65">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-[#121c2a] border border-white/15 rounded-2xl p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-400">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-xl text-slate-100">
                Alpine Plow Garage
              </h2>
              <p className="text-xs text-slate-400">
                Upgrade your snowplow hardware and customize cab finishes
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-[11px] text-slate-400">Available Funds</div>
              <div className="font-mono-num font-bold text-xl text-amber-400">
                ${hud.money.toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Garage"
              className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Upgrades Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mt-5">
          {UPGRADE_DEFS.map((def) => {
            const level = hud.upgrades[def.key];
            const isMax = level >= def.maxLevel;
            const cost = getUpgradeCost(def, level);
            const canAfford = !isMax && hud.money >= cost;

            return (
              <div
                key={def.key}
                className="bg-[#182436] border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h3 className="font-display font-bold text-base text-slate-100">
                      {def.name}
                    </h3>
                    <span className="font-mono-num text-xs text-sky-300 font-semibold">
                      Lv {level}/{def.maxLevel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed mb-2.5">
                    {def.description}
                  </p>

                  {/* Level Segments */}
                  <div className="flex items-center gap-1.5 mb-2">
                    {Array.from({ length: def.maxLevel }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`h-1.5 flex-1 rounded-full ${
                          idx < level ? 'bg-amber-400' : 'bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-mono-num text-xs text-slate-300">
                    {def.statLabel(level)}
                  </span>

                  <button
                    type="button"
                    disabled={isMax || !canAfford}
                    onClick={() => onBuyUpgrade(def.key)}
                    className={`px-3.5 py-2 min-h-[38px] rounded-lg font-display font-bold text-xs font-mono-num transition-colors whitespace-nowrap shrink-0 ${
                      isMax
                        ? 'bg-emerald-500/20 text-emerald-300 cursor-default'
                        : canAfford
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {isMax ? 'Max Level' : `Upgrade · $${cost}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Cab Paint Finishes */}
        <div className="mt-6 pt-5 border-t border-white/10">
          <div className="flex items-center gap-2 text-sm font-display font-bold text-slate-200 mb-3">
            <Palette className="w-4 h-4 text-sky-300" />
            <span>Truck Paint Finishes</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {PAINT_OPTIONS.map((p) => {
              const unlocked = hud.unlockedPaints.includes(p.id);
              const selected = hud.selectedPaint === p.id;
              const canBuy = hud.money >= p.cost;

              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={!unlocked && !canBuy}
                  onClick={() => onSelectPaint(p.id)}
                  className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-slate-800 border-amber-400'
                      : unlocked || canBuy
                      ? 'bg-[#182436] border-white/10 hover:border-white/25'
                      : 'bg-[#151f2e] border-white/5 opacity-55 cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className="w-6 h-6 rounded-md border border-white/20"
                      style={{ backgroundColor: p.hex }}
                    />
                    {selected && <Check className="w-4 h-4 text-amber-400" />}
                  </div>
                  <div className="text-xs font-semibold text-slate-100">{p.name}</div>
                  <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                    {selected ? 'Equipped' : unlocked ? 'Owned' : `$${p.cost}`}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 min-h-[42px] rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm cursor-pointer transition-colors"
          >
            Back to Streets (B)
          </button>
        </div>
      </div>
    </div>
  );
};
