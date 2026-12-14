export type GamePhase = 'title' | 'playing' | 'paused' | 'shop' | 'shiftComplete';

export type UpgradeKey =
  | 'bladeWidth'
  | 'enginePower'
  | 'winterGrip'
  | 'heatedBlade'
  | 'turboBoost';

export type PaintId = 'crimson' | 'mint' | 'sunburst' | 'cocoa';

export interface UpgradeLevels {
  bladeWidth: number;
  enginePower: number;
  winterGrip: number;
  heatedBlade: number;
  turboBoost: number;
}

export interface UpgradeDef {
  key: UpgradeKey;
  name: string;
  description: string;
  maxLevel: number;
  baseCost: number;
  costMultiplier: number;
  statLabel: (level: number) => string;
}

export interface PaintOption {
  id: PaintId;
  name: string;
  hex: string;
  accentHex: string;
  cost: number;
}

export interface ZoneStatus {
  id: string;
  name: string;
  clearedPct: number;
  completed: boolean;
  bonusAwarded: boolean;
  bonusCash: number;
}

export interface BankEvent {
  id: number;
  amount: number;
  multiplier: number;
  label: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  money: number;
  totalEarned: number;
  shiftLevel: number;
  shiftName: string;
  snowClearedPct: number;
  shiftTargetPct: number;
  isDrifting: boolean;
  comboScore: number;
  comboMultiplier: number;
  comboTimerPct: number;
  speedKmh: number;
  turboCharge: number; // 0..100
  isTurboActive: boolean;
  nearGarage: boolean;
  activeZone: ZoneStatus | null;
  zones: ZoneStatus[];
  lastBankEvent: BankEvent | null;
  muted: boolean;
  upgrades: UpgradeLevels;
  selectedPaint: PaintId;
  unlockedPaints: PaintId[];
  bestShift: number;
  hasSavedProgress: boolean;
}

export interface SavedProgress {
  money: number;
  totalEarned: number;
  shiftLevel: number;
  bestShift: number;
  upgrades: UpgradeLevels;
  selectedPaint: PaintId;
  unlockedPaints: PaintId[];
  muted: boolean;
}
