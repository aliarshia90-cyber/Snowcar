import { PaintOption, UpgradeDef, UpgradeLevels } from './types';

export const WORLD_SIZE = 120; // -60 to +60 on X and Z
export const HALF_WORLD = WORLD_SIZE / 2;
export const GRID_RES = 120; // 1.0 unit per cell

export const STORAGE_KEY = 'alpine_plow_save_v1';

export const DEFAULT_UPGRADES: UpgradeLevels = {
  bladeWidth: 1,
  enginePower: 1,
  winterGrip: 1,
  heatedBlade: 1,
  turboBoost: 1,
};

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    key: 'bladeWidth',
    name: 'Wide Plow Blade',
    description: 'Extends the front steel blade to carve wider swaths through deep drifts.',
    maxLevel: 5,
    baseCost: 120,
    costMultiplier: 1.75,
    statLabel: (lv) => `${(2.8 + (lv - 1) * 0.55).toFixed(1)}m blade`,
  },
  {
    key: 'enginePower',
    name: 'V8 Snow Engine',
    description: 'Boosts top speed and pushing torque through heavy alpine snow.',
    maxLevel: 5,
    baseCost: 100,
    costMultiplier: 1.7,
    statLabel: (lv) => `${26 + (lv - 1) * 4} km/h max`,
  },
  {
    key: 'winterGrip',
    name: 'Studded Drift Tires',
    description: 'Sharper steering response and higher drift combo multiplier cap.',
    maxLevel: 5,
    baseCost: 110,
    costMultiplier: 1.7,
    statLabel: (lv) => `Max x${3 + lv} combo`,
  },
  {
    key: 'heatedBlade',
    name: 'Heated Melt Edge',
    description: 'Clears packed snow faster with zero slowdown and earns bonus Snow Bucks.',
    maxLevel: 5,
    baseCost: 140,
    costMultiplier: 1.8,
    statLabel: (lv) => `+${(lv - 1) * 25}% payout`,
  },
  {
    key: 'turboBoost',
    name: 'Turbo Exhaust',
    description: 'Faster Shift-boost recharge and wider snow-blasting speed bursts.',
    maxLevel: 5,
    baseCost: 130,
    costMultiplier: 1.75,
    statLabel: (lv) => `+${35 + (lv - 1) * 12}% boost`,
  },
];

export const PAINT_OPTIONS: PaintOption[] = [
  { id: 'crimson', name: 'Alpine Red', hex: '#d93829', accentHex: '#f59e0b', cost: 0 },
  { id: 'mint', name: 'Glacier Mint', hex: '#14b8a6', accentHex: '#fde047', cost: 160 },
  { id: 'sunburst', name: 'Timber Gold', hex: '#eab308', accentHex: '#1e293b', cost: 240 },
  { id: 'cocoa', name: 'Midnight Cocoa', hex: '#475569', accentHex: '#38bdf8', cost: 320 },
];

export function getUpgradeCost(def: UpgradeDef, currentLevel: number): number {
  if (currentLevel >= def.maxLevel) return Infinity;
  return Math.round((def.baseCost * Math.pow(def.costMultiplier, currentLevel - 1)) / 10) * 10;
}

export interface RoadSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  halfWidth: number;
}

export interface PlazaRect {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
}

// Cozy mountain town road layout (coordinates within -40..+40; perimeter has alpine meadows & mountains)
export const TOWN_ROADS: RoadSegment[] = [
  // Outer Alpine Ring Road
  { x1: -36, z1: -32, x2: 36, z2: -32, halfWidth: 4.0 }, // North Ridge Ave
  { x1: 36, z1: -32, x2: 36, z2: 32, halfWidth: 4.0 },  // East Timber Rd
  { x1: 36, z1: 32, x2: -36, z2: 32, halfWidth: 4.0 },  // South Valley Blvd
  { x1: -36, z1: 32, x2: -36, z2: -32, halfWidth: 4.0 }, // West Chalet Way

  // Central Main Street (East-West)
  { x1: -36, z1: 0, x2: 36, z2: 0, halfWidth: 4.4 },

  // North-South Clocktower Avenue
  { x1: 0, z1: -32, x2: 0, z2: 32, halfWidth: 4.4 },

  // West & East Side Avenues
  { x1: -18, z1: -32, x2: -18, z2: 32, halfWidth: 3.4 },
  { x1: 18, z1: -32, x2: 18, z2: 32, halfWidth: 3.4 },
];

export const TOWN_PLAZAS: PlazaRect[] = [
  // Central Town Square
  { cx: 0, cz: 0, halfW: 8.5, halfD: 8.5 },
  // Bakery & Cocoa Plaza (West Avenue North)
  { cx: -18, cz: -16, halfW: 5.8, halfD: 6.5 },
  // Plow Garage Forecourt (West Avenue South)
  { cx: -18, cz: 16.5, halfW: 5.8, halfD: 6.5 },
  // Ski Lodge Courtyard (East Avenue North)
  { cx: 18, cz: -16, halfW: 5.8, halfD: 6.5 },
  // South Market Turnaround (East Avenue South)
  { cx: 18, cz: 16.5, halfW: 5.8, halfD: 6.5 },
];

export interface ZoneDef {
  id: string;
  name: string;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
  bonusCash: number;
}

export const TOWN_ZONES: ZoneDef[] = [
  { id: 'square', name: 'Town Square', xMin: -10, xMax: 10, zMin: -10, zMax: 10, bonusCash: 150 },
  { id: 'bakery', name: 'Bakery Plaza', xMin: -24, xMax: -12, zMin: -24, zMax: -8, bonusCash: 130 },
  { id: 'garage', name: 'Garage Yard', xMin: -24, xMax: -12, zMin: 9, zMax: 24, bonusCash: 120 },
  { id: 'lodge', name: 'Ski Lodge Loop', xMin: 12, xMax: 40, zMin: -36, zMax: -8, bonusCash: 160 },
  { id: 'south', name: 'South Market', xMin: 12, xMax: 40, zMin: 8, zMax: 36, bonusCash: 150 },
];

// Garage trigger pad world coordinates (right in front of Alpine Plow Garage bay)
export const GARAGE_PAD = { x: -20.6, z: 16.5, radius: 3.8 };

export interface BuildingDef {
  id: string;
  kind: 'bakery' | 'garage' | 'clocktower' | 'lodge' | 'chalet' | 'market';
  x: number;
  z: number;
  rotationY: number;
  width: number;
  depth: number;
  height: number;
  wallColor: string;
  roofColor: string;
}

export const TOWN_BUILDINGS: BuildingDef[] = [
  // Town Hall Clocktower (NW Inner Block corner facing Town Square)
  {
    id: 'clocktower',
    kind: 'clocktower',
    x: -9.5,
    z: -11.5,
    rotationY: 0,
    width: 5.6,
    depth: 5.6,
    height: 11.5,
    wallColor: '#cbd5e1',
    roofColor: '#334155',
  },
  // Bakery & Cocoa Cafe (NW Outer Block facing East onto Bakery Plaza)
  {
    id: 'bakery',
    kind: 'bakery',
    x: -27.2,
    z: -16.0,
    rotationY: Math.PI / 2,
    width: 8.6,
    depth: 5.4,
    height: 5.0,
    wallColor: '#f5e6d3',
    roofColor: '#9f3a2b',
  },
  // Alpine Plow Garage (SW Outer Block facing East onto Garage Forecourt)
  {
    id: 'garage',
    kind: 'garage',
    x: -27.2,
    z: 16.5,
    rotationY: Math.PI / 2,
    width: 9.0,
    depth: 5.8,
    height: 5.2,
    wallColor: '#e2e8f0',
    roofColor: '#b45309',
  },
  // Grand Ski Lodge (NE Outer Block facing West onto Ski Lodge Courtyard)
  {
    id: 'lodge',
    kind: 'lodge',
    x: 27.2,
    z: -16.0,
    rotationY: -Math.PI / 2,
    width: 10.6,
    depth: 6.0,
    height: 6.8,
    wallColor: '#9a6b49',
    roofColor: '#1e3a5f',
  },
  // South Market Hall (SE Outer Block facing West onto South Market)
  {
    id: 'market',
    kind: 'market',
    x: 27.2,
    z: 16.5,
    rotationY: -Math.PI / 2,
    width: 8.6,
    depth: 5.6,
    height: 4.8,
    wallColor: '#eddcc9',
    roofColor: '#2f5e4e',
  },
  // Cozy Chalets tucked neatly inside blocks
  {
    id: 'chalet_nw_inner',
    kind: 'chalet',
    x: -9.5,
    z: -22.5,
    rotationY: Math.PI / 2,
    width: 5.2,
    depth: 4.8,
    height: 4.2,
    wallColor: '#b07d56',
    roofColor: '#475569',
  },
  {
    id: 'chalet_sw1',
    kind: 'chalet',
    x: -9.5,
    z: 11.5,
    rotationY: Math.PI / 2,
    width: 5.2,
    depth: 4.8,
    height: 4.4,
    wallColor: '#e7d5c0',
    roofColor: '#7c2d12',
  },
  {
    id: 'chalet_sw2',
    kind: 'chalet',
    x: -9.5,
    z: 22.0,
    rotationY: -Math.PI / 2,
    width: 5.2,
    depth: 4.8,
    height: 4.0,
    wallColor: '#94a3b8',
    roofColor: '#1e293b',
  },
  {
    id: 'chalet_se1',
    kind: 'chalet',
    x: 9.5,
    z: 11.5,
    rotationY: -Math.PI / 2,
    width: 5.2,
    depth: 4.8,
    height: 4.3,
    wallColor: '#a67652',
    roofColor: '#3f6212',
  },
  {
    id: 'chalet_se2',
    kind: 'chalet',
    x: 9.5,
    z: 22.0,
    rotationY: Math.PI / 2,
    width: 5.2,
    depth: 4.8,
    height: 4.1,
    wallColor: '#f1e5d6',
    roofColor: '#881337',
  },
  {
    id: 'chalet_ne1',
    kind: 'chalet',
    x: 9.5,
    z: -11.5,
    rotationY: -Math.PI / 2,
    width: 5.2,
    depth: 4.8,
    height: 4.5,
    wallColor: '#d6c5b3',
    roofColor: '#334155',
  },
  {
    id: 'chalet_ne2',
    kind: 'chalet',
    x: 9.5,
    z: -22.5,
    rotationY: Math.PI / 2,
    width: 5.2,
    depth: 4.8,
    height: 4.2,
    wallColor: '#b07d56',
    roofColor: '#7c2d12',
  },
];

export const SHIFT_NAMES = [
  'Morning Flurry',
  'Timberline Squall',
  'Alpine Whiteout',
  'Blizzard Blitz',
  'Midnight Nor’easter',
];

export function getShiftConfig(level: number) {
  const name = SHIFT_NAMES[(level - 1) % SHIFT_NAMES.length] + (level > SHIFT_NAMES.length ? ` ${Math.ceil(level / SHIFT_NAMES.length)}` : '');
  const targetPct = Math.min(90, 68 + (level - 1) * 5);
  const snowDepthScale = Math.min(1.45, 0.9 + (level - 1) * 0.12);
  const payoutScale = 1 + (level - 1) * 0.25;
  const shiftBonus = 200 + (level - 1) * 120;
  return { name, targetPct, snowDepthScale, payoutScale, shiftBonus };
}
