import * as THREE from 'three';
import { HALF_WORLD, TOWN_PLAZAS, TOWN_ROADS, WORLD_SIZE } from './constants';

export interface TownTextures {
  roadAlbedo: THREE.CanvasTexture;
  roadRoughness: THREE.CanvasTexture;
  snowNoise: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  particleSprite: THREE.CanvasTexture;
  dispose: () => void;
}

export function createTownTextures(maxAnisotropy: number): TownTextures {
  // 1. Road & Plaza Albedo + Roughness (1024x1024 covering -60..+60)
  const size = 1024;
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = size;
  roadCanvas.height = size;
  const rctx = roadCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rgctx = roughCanvas.getContext('2d')!;

  const toPx = (worldVal: number) => ((worldVal + HALF_WORLD) / WORLD_SIZE) * size;
  const scalePx = (worldSpan: number) => (worldSpan / WORLD_SIZE) * size;

  // Base off-road winter soil/stone dark underlayer
  rctx.fillStyle = '#2c3542';
  rctx.fillRect(0, 0, size, size);
  rgctx.fillStyle = '#d8d8d8';
  rgctx.fillRect(0, 0, size, size);

  // Draw plazas with warm alpine cobblestones
  for (const p of TOWN_PLAZAS) {
    const x = toPx(p.cx - p.halfW);
    const z = toPx(p.cz - p.halfD);
    const w = scalePx(p.halfW * 2);
    const h = scalePx(p.halfD * 2);

    rctx.fillStyle = '#47515e';
    rctx.fillRect(x, z, w, h);
    rgctx.fillStyle = '#b4b4b4';
    rgctx.fillRect(x, z, w, h);

    // Cobblestone grid pattern
    rctx.strokeStyle = '#38414e';
    rctx.lineWidth = 1.5;
    const step = 12;
    for (let gx = x; gx < x + w; gx += step) {
      rctx.beginPath();
      rctx.moveTo(gx, z);
      rctx.lineTo(gx, z + h);
      rctx.stroke();
    }
    for (let gz = z; gz < z + h; gz += step) {
      rctx.beginPath();
      rctx.moveTo(x, gz);
      rctx.lineTo(x + w, gz);
      rctx.stroke();
    }

    // Curb border
    rctx.strokeStyle = '#64748b';
    rctx.lineWidth = 3;
    rctx.strokeRect(x + 1.5, z + 1.5, w - 3, h - 3);
  }

  // Draw asphalt roads
  for (const seg of TOWN_ROADS) {
    const x1 = toPx(seg.x1);
    const z1 = toPx(seg.z1);
    const x2 = toPx(seg.x2);
    const z2 = toPx(seg.z2);
    const widthPx = scalePx(seg.halfWidth * 2);

    // Curb edge
    rctx.lineCap = 'square';
    rctx.strokeStyle = '#5c6878';
    rctx.lineWidth = widthPx + 6;
    rctx.beginPath();
    rctx.moveTo(x1, z1);
    rctx.lineTo(x2, z2);
    rctx.stroke();

    // Asphalt surface
    rctx.strokeStyle = '#313a47';
    rctx.lineWidth = widthPx;
    rctx.beginPath();
    rctx.moveTo(x1, z1);
    rctx.lineTo(x2, z2);
    rctx.stroke();

    rgctx.lineCap = 'square';
    rgctx.strokeStyle = '#a2a2a2';
    rgctx.lineWidth = widthPx;
    rgctx.beginPath();
    rgctx.moveTo(x1, z1);
    rgctx.lineTo(x2, z2);
    rgctx.stroke();
  }

  // Subtle asphalt grain speckle
  for (let i = 0; i < 6500; i++) {
    const sx = Math.random() * size;
    const sy = Math.random() * size;
    rctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    rctx.fillRect(sx, sy, 2, 2);
  }

  // Warm yellow dashed centerlines on roads
  rctx.save();
  rctx.strokeStyle = '#e5b84b';
  rctx.lineWidth = 2.5;
  rctx.setLineDash([12, 12]);
  for (const seg of TOWN_ROADS) {
    rctx.beginPath();
    rctx.moveTo(toPx(seg.x1), toPx(seg.z1));
    rctx.lineTo(toPx(seg.x2), toPx(seg.z2));
    rctx.stroke();
  }
  rctx.restore();

  // Town Square compass rose motif in center
  const cx = toPx(0);
  const cz = toPx(0);
  rctx.strokeStyle = '#cbd5e1';
  rctx.lineWidth = 3;
  rctx.beginPath();
  rctx.arc(cx, cz, scalePx(3.6), 0, Math.PI * 2);
  rctx.stroke();
  rctx.fillStyle = '#3d4756';
  rctx.beginPath();
  rctx.arc(cx, cz, scalePx(3.2), 0, Math.PI * 2);
  rctx.fill();

  const roadAlbedo = new THREE.CanvasTexture(roadCanvas);
  roadAlbedo.colorSpace = THREE.SRGBColorSpace;
  roadAlbedo.anisotropy = maxAnisotropy;

  const roadRoughness = new THREE.CanvasTexture(roughCanvas);
  roadRoughness.colorSpace = THREE.NoColorSpace;
  roadRoughness.anisotropy = maxAnisotropy;

  // 2. Snow sparkle / grain texture
  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 256;
  snowCanvas.height = 256;
  const sctx = snowCanvas.getContext('2d')!;
  sctx.fillStyle = '#e8f1fa';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const bright = Math.random() > 0.25;
    sctx.fillStyle = bright ? 'rgba(255,255,255,0.6)' : 'rgba(186,214,242,0.4)';
    sctx.fillRect(x, y, 2, 2);
  }
  const snowNoise = new THREE.CanvasTexture(snowCanvas);
  snowNoise.wrapS = THREE.RepeatWrapping;
  snowNoise.wrapT = THREE.RepeatWrapping;
  snowNoise.repeat.set(16, 16);
  snowNoise.colorSpace = THREE.SRGBColorSpace;
  snowNoise.anisotropy = maxAnisotropy;

  // 3. Soft radial contact shadow
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const shCtx = shCanvas.getContext('2d')!;
  const grad = shCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(12, 20, 35, 0.72)');
  grad.addColorStop(0.55, 'rgba(12, 20, 35, 0.32)');
  grad.addColorStop(1, 'rgba(12, 20, 35, 0)');
  shCtx.fillStyle = grad;
  shCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 4. Soft snowflake sprite
  const pCanvas = document.createElement('canvas');
  pCanvas.width = 64;
  pCanvas.height = 64;
  const pCtx = pCanvas.getContext('2d')!;
  const pGrad = pCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
  pGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  pGrad.addColorStop(0.45, 'rgba(240, 248, 255, 0.85)');
  pGrad.addColorStop(1, 'rgba(240, 248, 255, 0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 64, 64);
  const particleSprite = new THREE.CanvasTexture(pCanvas);
  particleSprite.colorSpace = THREE.SRGBColorSpace;

  return {
    roadAlbedo,
    roadRoughness,
    snowNoise,
    contactShadow,
    particleSprite,
    dispose: () => {
      roadAlbedo.dispose();
      roadRoughness.dispose();
      snowNoise.dispose();
      contactShadow.dispose();
      particleSprite.dispose();
    },
  };
}
