import * as THREE from 'three';
import {
  GRID_RES,
  HALF_WORLD,
  TOWN_PLAZAS,
  TOWN_ROADS,
  TOWN_ZONES,
  WORLD_SIZE,
} from './constants';
import { ZoneStatus } from './types';

export interface PlowResult {
  clearedCells: number;
  snowVolumeCleared: number;
  hitDeepDrift: boolean;
  sprayX: number;
  sprayZ: number;
}

/**
 * Simulates the interactive 120x120 snow grid covering the mountain town.
 * Channels stored in RGBA DataTexture:
 * R = current snow height (0..255 -> 0..1.5m visual)
 * G = road mask (255 = plowable street/plaza, 0 = off-road curb/lawn)
 * B = drift berm / bonus pile intensity
 * A = 255
 */
export class SnowSimulation {
  readonly res = GRID_RES;
  readonly snowData: Float32Array;
  readonly initialRoadSnow: Float32Array;
  readonly roadMask: Uint8Array;
  readonly bermData: Float32Array;
  readonly texBytes: Uint8Array;
  readonly dataTexture: THREE.DataTexture;

  private totalRoadCells = 0;
  private clearedRoadCells = 0;
  private dirty = true;
  private zoneCellLists: Map<string, number[]> = new Map();
  private zoneCompletedFlags: Map<string, boolean> = new Map();

  constructor() {
    const count = this.res * this.res;
    this.snowData = new Float32Array(count);
    this.initialRoadSnow = new Float32Array(count);
    this.roadMask = new Uint8Array(count);
    this.bermData = new Float32Array(count);
    this.texBytes = new Uint8Array(count * 4);

    this.dataTexture = new THREE.DataTexture(
      this.texBytes,
      this.res,
      this.res,
      THREE.RGBAFormat,
      THREE.UnsignedByteType,
    );
    this.dataTexture.magFilter = THREE.LinearFilter;
    this.dataTexture.minFilter = THREE.LinearFilter;
    this.dataTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.dataTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.dataTexture.colorSpace = THREE.NoColorSpace;

    this.buildRoadMask();
    this.resetSnow(0.95);
  }

  private worldToCell(v: number): number {
    return Math.floor(((v + HALF_WORLD) / WORLD_SIZE) * this.res);
  }

  private cellToWorld(c: number): number {
    return ((c + 0.5) / this.res) * WORLD_SIZE - HALF_WORLD;
  }

  private isOnRoadOrPlaza(wx: number, wz: number): boolean {
    for (const p of TOWN_PLAZAS) {
      if (Math.abs(wx - p.cx) <= p.halfW && Math.abs(wz - p.cz) <= p.halfD) {
        return true;
      }
    }
    for (const seg of TOWN_ROADS) {
      const minX = Math.min(seg.x1, seg.x2) - seg.halfWidth;
      const maxX = Math.max(seg.x1, seg.x2) + seg.halfWidth;
      const minZ = Math.min(seg.z1, seg.z2) - seg.halfWidth;
      const maxZ = Math.max(seg.z1, seg.z2) + seg.halfWidth;
      if (wx >= minX && wx <= maxX && wz >= minZ && wz <= maxZ) {
        return true;
      }
    }
    return false;
  }

  private buildRoadMask() {
    this.totalRoadCells = 0;
    this.zoneCellLists.clear();
    for (const z of TOWN_ZONES) {
      this.zoneCellLists.set(z.id, []);
    }

    for (let gz = 0; gz < this.res; gz++) {
      const wz = this.cellToWorld(gz);
      for (let gx = 0; gx < this.res; gx++) {
        const wx = this.cellToWorld(gx);
        const idx = gz * this.res + gx;
        const onRoad = this.isOnRoadOrPlaza(wx, wz);
        this.roadMask[idx] = onRoad ? 1 : 0;
        if (onRoad) {
          this.totalRoadCells++;
          for (const zone of TOWN_ZONES) {
            if (
              wx >= zone.xMin &&
              wx <= zone.xMax &&
              wz >= zone.zMin &&
              wz <= zone.zMax
            ) {
              this.zoneCellLists.get(zone.id)!.push(idx);
            }
          }
        }
      }
    }
  }

  resetSnow(depthScale = 1.0) {
    this.clearedRoadCells = 0;
    this.zoneCompletedFlags.clear();
    for (const z of TOWN_ZONES) {
      this.zoneCompletedFlags.set(z.id, false);
    }

    for (let gz = 0; gz < this.res; gz++) {
      const wz = this.cellToWorld(gz);
      for (let gx = 0; gx < this.res; gx++) {
        const wx = this.cellToWorld(gx);
        const idx = gz * this.res + gx;
        this.bermData[idx] = 0;

        // Smooth organic noise for snow drifts
        const wave =
          Math.sin(wx * 0.22 + wz * 0.14) * 0.14 +
          Math.cos(wx * 0.09 - wz * 0.24) * 0.12 +
          Math.sin((wx + wz) * 0.45) * 0.06;

        if (this.roadMask[idx] === 1) {
          // Keep starting spawn pad (around 0, 5) lightly dusted so truck starts visible
          const distSpawn = Math.hypot(wx - 0, wz - 5);
          if (distSpawn < 2.2) {
            this.snowData[idx] = 0;
            this.initialRoadSnow[idx] = 0.5;
            this.clearedRoadCells++;
          } else {
            // Deep drifts near corners and intersections
            const driftSpot = Math.max(0, Math.sin(wx * 0.17) * Math.cos(wz * 0.17));
            const h = THREE.MathUtils.clamp((0.52 + wave + driftSpot * 0.35) * depthScale, 0.35, 1.0);
            this.snowData[idx] = h;
            this.initialRoadSnow[idx] = h;
          }
        } else {
          // Off-road lawns & mountain base have lush deeper snow
          const distTown = Math.max(Math.abs(wx), Math.abs(wz));
          const edgeBoost = distTown > 42 ? 0.25 : 0;
          this.snowData[idx] = THREE.MathUtils.clamp(0.68 + wave + edgeBoost, 0.45, 1.0);
          this.initialRoadSnow[idx] = this.snowData[idx];
        }
      }
    }

    this.dirty = true;
    this.syncTexture();
  }

  /**
   * Sample snow depth at world coordinates (0..1)
   */
  sampleSnowAt(wx: number, wz: number): number {
    const gx = THREE.MathUtils.clamp(this.worldToCell(wx), 0, this.res - 1);
    const gz = THREE.MathUtils.clamp(this.worldToCell(wz), 0, this.res - 1);
    return this.snowData[gz * this.res + gx];
  }

  isRoadAt(wx: number, wz: number): boolean {
    const gx = this.worldToCell(wx);
    const gz = this.worldToCell(wz);
    if (gx < 0 || gx >= this.res || gz < 0 || gz >= this.res) return false;
    return this.roadMask[gz * this.res + gx] === 1;
  }

  /**
   * Plow snow along the truck's front blade rectangle & push displaced snow to the right/left berms.
   */
  plowBlade(
    bladeCenterX: number,
    bladeCenterZ: number,
    heading: number,
    bladeHalfWidth: number,
    bladeDepth: number,
    heatedLevel: number,
  ): PlowResult {
    const sinH = Math.sin(heading);
    const cosH = Math.cos(heading);

    const searchRadius = Math.ceil(bladeHalfWidth + bladeDepth + 1.5);
    const minGx = THREE.MathUtils.clamp(this.worldToCell(bladeCenterX - searchRadius), 0, this.res - 1);
    const maxGx = THREE.MathUtils.clamp(this.worldToCell(bladeCenterX + searchRadius), 0, this.res - 1);
    const minGz = THREE.MathUtils.clamp(this.worldToCell(bladeCenterZ - searchRadius), 0, this.res - 1);
    const maxGz = THREE.MathUtils.clamp(this.worldToCell(bladeCenterZ + searchRadius), 0, this.res - 1);

    let clearedCells = 0;
    let snowVolumeCleared = 0;
    let hitDeepDrift = false;
    let sprayAccumX = 0;
    let sprayAccumZ = 0;

    // Heated blade clears cleanly in one pass even through thick drifts
    const clearEfficiency = 0.85 + heatedLevel * 0.05;

    for (let gz = minGz; gz <= maxGz; gz++) {
      const wz = this.cellToWorld(gz);
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wx = this.cellToWorld(gx);
        const dx = wx - bladeCenterX;
        const dz = wz - bladeCenterZ;

        // Project onto truck's local forward (+sinH, +cosH) and right (+cosH, -sinH)
        const localFwd = dx * sinH + dz * cosH;
        const localRight = dx * cosH - dz * sinH;

        if (Math.abs(localRight) <= bladeHalfWidth && Math.abs(localFwd) <= bladeDepth) {
          const idx = gz * this.res + gx;
          const prev = this.snowData[idx];
          if (prev > 0.06) {
            const removed = prev * Math.min(1, clearEfficiency);
            const nextVal = prev - removed < 0.08 ? 0 : prev - removed;
            this.snowData[idx] = nextVal;

            if (prev > 0.72) hitDeepDrift = true;

            if (this.roadMask[idx] === 1) {
              snowVolumeCleared += removed;
              if (nextVal === 0) {
                this.clearedRoadCells++;
                clearedCells++;
              }
            } else {
              // Off-road snow still gives slight feedback
              snowVolumeCleared += removed * 0.25;
            }

            sprayAccumX += wx;
            sprayAccumZ += wz;

            // Push a little snow sideways to build soft berms just outside the blade
            const pushSide = localRight >= 0 ? 1 : -1;
            const bermWorldX = wx + cosH * pushSide * 1.4;
            const bermWorldZ = wz - sinH * pushSide * 1.4;
            const bgx = this.worldToCell(bermWorldX);
            const bgz = this.worldToCell(bermWorldZ);
            if (bgx >= 0 && bgx < this.res && bgz >= 0 && bgz < this.res) {
              const bIdx = bgz * this.res + bgx;
              if (this.roadMask[bIdx] === 0) {
                this.bermData[bIdx] = Math.min(1, this.bermData[bIdx] + removed * 0.22);
                this.snowData[bIdx] = Math.min(1.0, this.snowData[bIdx] + removed * 0.14);
              }
            }

            this.dirty = true;
          }
        }
      }
    }

    const hitCount = Math.max(1, clearedCells);
    return {
      clearedCells,
      snowVolumeCleared,
      hitDeepDrift,
      sprayX: clearedCells > 0 ? sprayAccumX / hitCount : bladeCenterX,
      sprayZ: clearedCells > 0 ? sprayAccumZ / hitCount : bladeCenterZ,
    };
  }

  getClearedPercent(): number {
    if (this.totalRoadCells === 0) return 0;
    return Math.min(100, (this.clearedRoadCells / this.totalRoadCells) * 100);
  }

  getZoneStatuses(): { zones: ZoneStatus[]; newlyCompleted: ZoneStatus[] } {
    const zones: ZoneStatus[] = [];
    const newlyCompleted: ZoneStatus[] = [];

    for (const zDef of TOWN_ZONES) {
      const cells = this.zoneCellLists.get(zDef.id) || [];
      let cleared = 0;
      for (let i = 0; i < cells.length; i++) {
        if (this.snowData[cells[i]] <= 0.08) cleared++;
      }
      const pct = cells.length > 0 ? Math.min(100, (cleared / cells.length) * 100) : 0;
      const wasDone = this.zoneCompletedFlags.get(zDef.id) ?? false;
      const isDone = wasDone || pct >= 86; // 86% of a zone feels crisp & generous!
      let bonusAwarded = false;

      if (isDone && !wasDone) {
        this.zoneCompletedFlags.set(zDef.id, true);
        bonusAwarded = true;
      }

      const status: ZoneStatus = {
        id: zDef.id,
        name: zDef.name,
        clearedPct: isDone ? 100 : Math.round(pct),
        completed: isDone,
        bonusAwarded,
        bonusCash: zDef.bonusCash,
      };
      zones.push(status);
      if (bonusAwarded) newlyCompleted.push(status);
    }

    return { zones, newlyCompleted };
  }

  syncTexture() {
    if (!this.dirty) return;
    this.dirty = false;

    const count = this.res * this.res;
    for (let i = 0; i < count; i++) {
      const p = i * 4;
      this.texBytes[p] = Math.round(THREE.MathUtils.clamp(this.snowData[i], 0, 1) * 255);
      this.texBytes[p + 1] = this.roadMask[i] * 255;
      this.texBytes[p + 2] = Math.round(THREE.MathUtils.clamp(this.bermData[i], 0, 1) * 255);
      this.texBytes[p + 3] = 255;
    }
    this.dataTexture.needsUpdate = true;
  }

  dispose() {
    this.dataTexture.dispose();
  }
}
