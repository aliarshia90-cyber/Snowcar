import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { PauseModal, ShiftCompleteModal } from './components/Overlays';
import { ShopModal } from './components/ShopModal';
import { TitleScreen } from './components/TitleScreen';
import { DEFAULT_UPGRADES } from './game/constants';
import { SnowPlowEngine } from './game/SnowPlowEngine';
import { HudSnapshot, PaintId, UpgradeKey } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  money: 0,
  totalEarned: 0,
  shiftLevel: 1,
  shiftName: 'Morning Flurry',
  snowClearedPct: 0,
  shiftTargetPct: 68,
  isDrifting: false,
  comboScore: 0,
  comboMultiplier: 1,
  comboTimerPct: 0,
  speedKmh: 0,
  turboCharge: 100,
  isTurboActive: false,
  nearGarage: false,
  activeZone: null,
  zones: [],
  lastBankEvent: null,
  muted: false,
  upgrades: { ...DEFAULT_UPGRADES },
  selectedPaint: 'crimson',
  unlockedPaints: ['crimson'],
  bestShift: 1,
  hasSavedProgress: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SnowPlowEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    try {
      const engine = new SnowPlowEngine(container, (snapshot) => {
        setHud(snapshot);
      });
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch {
      setWebglError(true);
    }
  }, []);

  const handleStart = (freshRun: boolean) => engineRef.current?.startGame(freshRun);
  const handleToggleMute = () => engineRef.current?.toggleMute();
  const handleOpenShop = () => engineRef.current?.openShop();
  const handleCloseShop = () => engineRef.current?.closeShop();
  const handlePause = () => engineRef.current?.setPhase('paused');
  const handleResume = () => engineRef.current?.setPhase('playing');
  const handleReturnTitle = () => engineRef.current?.setPhase('title');
  const handleNextShift = () => engineRef.current?.startNextShift();
  const handleBuyUpgrade = (key: UpgradeKey) => engineRef.current?.buyUpgrade(key);
  const handleSelectPaint = (id: PaintId) => engineRef.current?.selectOrBuyPaint(id);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0f1722]">
      {/* Isolated WebGL Canvas Mount Container */}
      <div
        ref={canvasMountRef}
        className="w-full h-full"
        aria-label="Alpine Plow 3D Town Viewport"
      />

      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[#0f1722]">
          <div className="max-w-md bg-[#182436] border border-white/15 rounded-2xl p-6 text-center">
            <h1 className="font-display font-bold text-2xl text-slate-100 mb-2">
              Alpine Plow
            </h1>
            <p className="text-sm text-slate-300">
              A WebGL-compatible browser or hardware acceleration is required to render the 3D mountain town.
            </p>
          </div>
        </div>
      )}

      {!webglError && hud.phase === 'title' && (
        <TitleScreen
          hud={hud}
          onStart={handleStart}
          onToggleMute={handleToggleMute}
        />
      )}

      {!webglError && hud.phase === 'playing' && (
        <GameHud
          hud={hud}
          onOpenShop={handleOpenShop}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
        />
      )}

      {!webglError && hud.phase === 'shop' && (
        <ShopModal
          hud={hud}
          onBuyUpgrade={handleBuyUpgrade}
          onSelectPaint={handleSelectPaint}
          onClose={handleCloseShop}
        />
      )}

      {!webglError && hud.phase === 'paused' && (
        <PauseModal
          hud={hud}
          onResume={handleResume}
          onOpenShop={handleOpenShop}
          onToggleMute={handleToggleMute}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {!webglError && hud.phase === 'shiftComplete' && (
        <ShiftCompleteModal
          hud={hud}
          onNextShift={handleNextShift}
          onOpenShop={handleOpenShop}
        />
      )}
    </main>
  );
}
