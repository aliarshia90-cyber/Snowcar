import * as THREE from 'three';
import {
  BuildingDef,
  GARAGE_PAD,
  HALF_WORLD,
  TOWN_BUILDINGS,
  TOWN_PLAZAS,
  TOWN_ROADS,
  WORLD_SIZE,
} from './constants';
import { SnowSimulation } from './snowSim';
import { TownTextures } from './textures';

export interface ObstacleBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  kind: 'building' | 'prop';
}

export interface WobbleProp {
  mesh: THREE.Group;
  x: number;
  z: number;
  radius: number;
  wobbleAmp: number;
  wobblePhase: number;
}

export interface TownWorld {
  root: THREE.Group;
  snowMaterial: THREE.MeshStandardMaterial;
  garageBeaconRing: THREE.Mesh;
  obstacles: ObstacleBox[];
  wobbleProps: WobbleProp[];
  chimneys: THREE.Vector3[];
  updateVisuals: (time: number, dt: number) => void;
  dispose: () => void;
}

export function groundHeightAt(x: number, z: number): number {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const distFromTown = Math.max(ax - 44, az - 44, 0);
  if (distFromTown <= 0) return 0;

  const t = Math.min(1, distFromTown / 55);
  const ridge =
    Math.sin(x * 0.08 + 0.5) * Math.cos(z * 0.07) * 5.5 +
    Math.sin(x * 0.16 - z * 0.13) * 2.4 +
    6.5;
  return t * t * (10.5 + Math.max(0, ridge));
}

function isNearRoadOrBuilding(x: number, z: number, margin: number): boolean {
  for (const p of TOWN_PLAZAS) {
    if (Math.abs(x - p.cx) <= p.halfW + margin && Math.abs(z - p.cz) <= p.halfD + margin) {
      return true;
    }
  }
  for (const seg of TOWN_ROADS) {
    const minX = Math.min(seg.x1, seg.x2) - seg.halfWidth - margin;
    const maxX = Math.max(seg.x1, seg.x2) + seg.halfWidth + margin;
    const minZ = Math.min(seg.z1, seg.z2) - seg.halfWidth - margin;
    const maxZ = Math.max(seg.z1, seg.z2) + seg.halfWidth + margin;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) return true;
  }
  for (const b of TOWN_BUILDINGS) {
    const hw = (Math.abs(Math.cos(b.rotationY)) * b.width + Math.abs(Math.sin(b.rotationY)) * b.depth) * 0.5;
    const hd = (Math.abs(Math.sin(b.rotationY)) * b.width + Math.abs(Math.cos(b.rotationY)) * b.depth) * 0.5;
    if (Math.abs(x - b.x) <= hw + margin + 0.8 && Math.abs(z - b.z) <= hd + margin + 0.8) {
      return true;
    }
  }
  return false;
}

export function buildCozyMountainTown(
  textures: TownTextures,
  snowSim: SnowSimulation,
): TownWorld {
  const root = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const obstacles: ObstacleBox[] = [];
  const wobbleProps: WobbleProp[] = [];
  const chimneys: THREE.Vector3[] = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // 1. Extended Rolling Alpine Terrain (240x240 so world never ends in a void rectangle)
  const terrainGeo = track(new THREE.PlaneGeometry(240, 240, 96, 96));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, groundHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6f0fa,
      map: textures.snowNoise,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // 2. Town Road & Plaza Asphalt Surface (offset +0.025 above terrain base)
  const roadGeo = track(new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE));
  roadGeo.rotateX(-Math.PI / 2);
  const roadMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.roadAlbedo,
      roughnessMap: textures.roadRoughness,
      roughness: 0.82,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.position.y = 0.025;
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  // 3. Interactive 3D Snow Blanket Mesh with real-time DataTexture displacement
  const snowGeo = track(new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 144, 144));
  snowGeo.rotateX(-Math.PI / 2);

  const snowUniforms = {
    uSnowMap: { value: snowSim.dataTexture },
    uTexelSize: { value: 1.0 / snowSim.res },
  };

  const snowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      map: textures.snowNoise,
      roughness: 0.86,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  snowMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSnowMap = snowUniforms.uSnowMap;
    shader.uniforms.uTexelSize = snowUniforms.uTexelSize;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uSnowMap;
        uniform float uTexelSize;
        varying float vSnowHeight;
        varying float vRoadMask;
        varying float vBerm;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vec2 sUv = vec2(uv.x, 1.0 - uv.y);
        float hL = texture2D(uSnowMap, sUv - vec2(uTexelSize, 0.0)).r;
        float hR = texture2D(uSnowMap, sUv + vec2(uTexelSize, 0.0)).r;
        float hD = texture2D(uSnowMap, sUv - vec2(0.0, uTexelSize)).r;
        float hU = texture2D(uSnowMap, sUv + vec2(0.0, uTexelSize)).r;
        objectNormal = normalize(vec3((hL - hR) * 1.6, 1.0, (hD - hU) * 1.6));`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 sSample = texture2D(uSnowMap, vec2(uv.x, 1.0 - uv.y));
        vSnowHeight = sSample.r;
        vRoadMask = sSample.g;
        vBerm = sSample.b;
        // Plane was rotated -PI/2 around X into world XZ, so local Y is world Y
        float roadFactor = mix(0.28, 0.44, sSample.g);
        transformed.y += sSample.r * roadFactor + sSample.b * 0.22;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vSnowHeight;
        varying float vRoadMask;
        varying float vBerm;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vRoadMask > 0.4 && vSnowHeight < 0.085) {
          discard;
        }
        // Subtle cool alpine shadow tint in freshly carved edges & deep drifts
        float edgeShade = smoothstep(0.085, 0.42, vSnowHeight);
        vec3 troughTint = vec3(0.76, 0.86, 0.96);
        vec3 crestTint = vec3(1.0, 1.0, 1.0);
        diffuseColor.rgb *= mix(troughTint, crestTint, edgeShade);
        if (vSnowHeight > 0.72) {
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0), 0.25);
        }`,
      );
  };

  const snowMesh = new THREE.Mesh(snowGeo, snowMat);
  snowMesh.position.y = 0.04;
  snowMesh.receiveShadow = true;
  root.add(snowMesh);

  // 4. Shared Building Materials
  const stoneMat = track(
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92, metalness: 0.05 }),
  );
  const darkTimberMat = track(
    new THREE.MeshStandardMaterial({ color: 0x4b3222, roughness: 0.85, metalness: 0.02 }),
  );
  const snowRoofMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4f9ff,
      map: textures.snowNoise,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );
  const warmWindowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffd27d,
      emissive: 0xff9f2e,
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.1,
    }),
  );
  const brickMat = track(
    new THREE.MeshStandardMaterial({ color: 0x8f3f33, roughness: 0.88, metalness: 0.04 }),
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.28, metalness: 0.85 }),
  );
  const metalDarkMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.72 }),
  );

  const buildCompositeBuilding = (b: BuildingDef) => {
    const group = new THREE.Group();
    group.position.set(b.x, 0, b.z);
    group.rotation.y = b.rotationY;

    const w = b.width;
    const d = b.depth;
    const h = b.height;

    const wallMat = track(
      new THREE.MeshStandardMaterial({
        color: b.wallColor,
        roughness: 0.78,
        metalness: 0.02,
      }),
    );
    const roofMat = track(
      new THREE.MeshStandardMaterial({
        color: b.roofColor,
        roughness: 0.65,
        metalness: 0.08,
      }),
    );

    // Contact shadow pad
    const shadowGeo = track(new THREE.PlaneGeometry(w + 2.4, d + 2.4));
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.45,
      }),
    );
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.y = 0.03;
    group.add(shadowPlane);

    // Part 1: Stone Foundation Plinth (bottom-center pivot)
    const plinthH = 0.55;
    const plinthGeo = track(new THREE.BoxGeometry(w + 0.25, plinthH, d + 0.25));
    const plinth = new THREE.Mesh(plinthGeo, stoneMat);
    plinth.position.y = plinthH * 0.5;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    if (b.kind === 'clocktower') {
      // Tall Town Hall Base + Tower Shaft + Belfry + Spire + Clock Faces
      const baseH = 4.2;
      const baseGeo = track(new THREE.BoxGeometry(w, baseH, d));
      const base = new THREE.Mesh(baseGeo, wallMat);
      base.position.y = plinthH + baseH * 0.5;
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      // Upper Tower Shaft
      const shaftW = w * 0.62;
      const shaftH = 4.8;
      const shaftGeo = track(new THREE.BoxGeometry(shaftW, shaftH, shaftW));
      const shaft = new THREE.Mesh(shaftGeo, wallMat);
      shaft.position.y = plinthH + baseH + shaftH * 0.5;
      shaft.castShadow = true;
      group.add(shaft);

      // Glowing Clock Faces on all 4 sides
      const faceGeo = track(new THREE.CylinderGeometry(0.95, 0.95, 0.14, 24));
      const rimGeo = track(new THREE.TorusGeometry(0.96, 0.1, 8, 24));
      const dirs = [
        { x: 0, z: shaftW * 0.5 + 0.05, ry: 0 },
        { x: 0, z: -shaftW * 0.5 - 0.05, ry: Math.PI },
        { x: shaftW * 0.5 + 0.05, z: 0, ry: Math.PI / 2 },
        { x: -shaftW * 0.5 - 0.05, z: 0, ry: -Math.PI / 2 },
      ];
      for (const dir of dirs) {
        const face = new THREE.Mesh(faceGeo, warmWindowMat);
        face.rotation.x = Math.PI / 2;
        face.rotation.z = dir.ry;
        face.position.set(dir.x, plinthH + baseH + shaftH * 0.65, dir.z);
        group.add(face);

        const rim = new THREE.Mesh(rimGeo, brassMat);
        rim.rotation.y = dir.ry;
        rim.position.set(dir.x, plinthH + baseH + shaftH * 0.65, dir.z);
        group.add(rim);
      }

      // Spire Pyramid Roof + Snow Cap
      const spireH = 3.2;
      const spireGeo = track(new THREE.ConeGeometry(shaftW * 0.82, spireH, 4));
      spireGeo.rotateY(Math.PI / 4);
      const spire = new THREE.Mesh(spireGeo, roofMat);
      spire.position.y = plinthH + baseH + shaftH + spireH * 0.5;
      spire.castShadow = true;
      group.add(spire);

      const capGeo = track(new THREE.ConeGeometry(shaftW * 0.54, spireH * 0.65, 4));
      capGeo.rotateY(Math.PI / 4);
      const cap = new THREE.Mesh(capGeo, snowRoofMat);
      cap.position.y = plinthH + baseH + shaftH + spireH * 0.68;
      group.add(cap);

      // Warm Town Hall Door
      const doorGeo = track(new THREE.BoxGeometry(1.5, 2.2, 0.25));
      const door = new THREE.Mesh(doorGeo, darkTimberMat);
      door.position.set(0, plinthH + 1.1, d * 0.5 + 0.06);
      group.add(door);
    } else {
      // Standard & Special Alpine Buildings (Bakery, Garage, Lodge, Market, Chalets)
      const bodyH = h - plinthH - 1.6;
      const bodyGeo = track(new THREE.BoxGeometry(w, bodyH, d));
      const body = new THREE.Mesh(bodyGeo, wallMat);
      body.position.y = plinthH + bodyH * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      // Timber Corner Beams
      const postGeo = track(new THREE.BoxGeometry(0.28, bodyH, 0.28));
      const corners = [
        [-w * 0.5, -d * 0.5],
        [w * 0.5, -d * 0.5],
        [-w * 0.5, d * 0.5],
        [w * 0.5, d * 0.5],
      ];
      for (const [cx, cz] of corners) {
        const post = new THREE.Mesh(postGeo, darkTimberMat);
        post.position.set(cx, plinthH + bodyH * 0.5, cz);
        group.add(post);
      }

      // Gabled Roof via ExtrudeGeometry with bevels
      const roofShape = new THREE.Shape();
      const overW = w * 0.5 + 0.55;
      const roofPeak = b.kind === 'lodge' ? 2.6 : 2.1;
      roofShape.moveTo(-overW, 0);
      roofShape.lineTo(0, roofPeak);
      roofShape.lineTo(overW, 0);
      roofShape.closePath();

      const roofGeo = track(
        new THREE.ExtrudeGeometry(roofShape, {
          depth: d + 0.9,
          bevelEnabled: true,
          bevelThickness: 0.08,
          bevelSize: 0.08,
          bevelSegments: 2,
        }),
      );
      roofGeo.translate(0, 0, -(d + 0.9) * 0.5);
      const roof = new THREE.Mesh(roofGeo, roofMat);
      roof.position.y = plinthH + bodyH - 0.05;
      roof.castShadow = true;
      roof.receiveShadow = true;
      group.add(roof);

      // Cozy Snow Blanket on Roof
      const snowCapShape = new THREE.Shape();
      snowCapShape.moveTo(-overW - 0.06, 0.08);
      snowCapShape.lineTo(0, roofPeak + 0.24);
      snowCapShape.lineTo(overW + 0.06, 0.08);
      snowCapShape.lineTo(overW - 0.25, -0.05);
      snowCapShape.lineTo(0, roofPeak - 0.08);
      snowCapShape.lineTo(-overW + 0.25, -0.05);
      snowCapShape.closePath();
      const snowCapGeo = track(
        new THREE.ExtrudeGeometry(snowCapShape, {
          depth: d + 0.98,
          bevelEnabled: true,
          bevelThickness: 0.06,
          bevelSize: 0.06,
          bevelSegments: 2,
        }),
      );
      snowCapGeo.translate(0, 0, -(d + 0.98) * 0.5);
      const snowCap = new THREE.Mesh(snowCapGeo, snowRoofMat);
      snowCap.position.y = plinthH + bodyH + 0.04;
      snowCap.castShadow = true;
      group.add(snowCap);

      // Warm Glowing Windows along front and sides
      const winGeo = track(new THREE.BoxGeometry(0.95, 1.05, 0.14));
      const frameGeo = track(new THREE.BoxGeometry(1.12, 1.22, 0.08));
      const winCount = Math.max(2, Math.floor(w / 2.6));
      for (let i = 0; i < winCount; i++) {
        const wx = ((i + 0.5) / winCount - 0.5) * (w - 1.6);
        const wy = plinthH + bodyH * 0.55;

        const frame = new THREE.Mesh(frameGeo, darkTimberMat);
        frame.position.set(wx, wy, d * 0.5 + 0.03);
        group.add(frame);

        const win = new THREE.Mesh(winGeo, warmWindowMat);
        win.position.set(wx, wy, d * 0.5 + 0.06);
        group.add(win);

        // Back windows too so isometric angles always see cozy light
        const winBack = new THREE.Mesh(winGeo, warmWindowMat);
        winBack.position.set(wx, wy, -d * 0.5 - 0.06);
        group.add(winBack);
      }

      // Special Building Details
      if (b.kind === 'garage') {
        // Large illuminated open service bay door facing East (+Z in local rotated coords)
        const bayFrame = new THREE.Mesh(
          track(new THREE.BoxGeometry(4.2, 2.7, 0.3)),
          metalDarkMat,
        );
        bayFrame.position.set(0, plinthH + 1.35, d * 0.5 + 0.05);
        group.add(bayFrame);

        const bayGlow = new THREE.Mesh(
          track(new THREE.BoxGeometry(3.6, 2.3, 0.16)),
          warmWindowMat,
        );
        bayGlow.position.set(0, plinthH + 1.2, d * 0.5 + 0.14);
        group.add(bayGlow);

        // Safety amber sign beam above garage door
        const signBeam = new THREE.Mesh(
          track(new THREE.BoxGeometry(4.6, 0.45, 0.35)),
          brassMat,
        );
        signBeam.position.set(0, plinthH + 2.85, d * 0.5 + 0.18);
        group.add(signBeam);
      } else if (b.kind === 'bakery' || b.kind === 'market') {
        // Striped Cozy Awning
        const awningMat = track(
          new THREE.MeshStandardMaterial({
            color: b.kind === 'bakery' ? 0xd9483b : 0x2f7a5f,
            roughness: 0.7,
            metalness: 0.05,
          }),
        );
        const awning = new THREE.Mesh(
          track(new THREE.BoxGeometry(w * 0.74, 0.2, 1.3)),
          awningMat,
        );
        awning.position.set(0, plinthH + 1.9, d * 0.5 + 0.55);
        awning.rotation.x = 0.25;
        awning.castShadow = true;
        group.add(awning);
      }

      // Brick Chimney + World Position for Smoke Puffs
      const chimH = 1.8;
      const chim = new THREE.Mesh(
        track(new THREE.BoxGeometry(0.75, chimH, 0.75)),
        brickMat,
      );
      const chimLocalX = w * 0.28;
      const chimLocalY = plinthH + bodyH + roofPeak * 0.6 + chimH * 0.5;
      const chimLocalZ = -d * 0.18;
      chim.position.set(chimLocalX, chimLocalY, chimLocalZ);
      chim.castShadow = true;
      group.add(chim);

      const chimTopWorld = new THREE.Vector3(chimLocalX, chimLocalY + chimH * 0.55, chimLocalZ);
      chimTopWorld.applyAxisAngle(new THREE.Vector3(0, 1, 0), b.rotationY);
      chimTopWorld.add(new THREE.Vector3(b.x, 0, b.z));
      chimneys.push(chimTopWorld);
    }

    root.add(group);

    // Register AABB obstacle collider
    const hw = (Math.abs(Math.cos(b.rotationY)) * w + Math.abs(Math.sin(b.rotationY)) * d) * 0.5;
    const hd = (Math.abs(Math.sin(b.rotationY)) * w + Math.abs(Math.cos(b.rotationY)) * d) * 0.5;
    obstacles.push({
      id: b.id,
      minX: b.x - hw - 0.15,
      maxX: b.x + hw + 0.15,
      minZ: b.z - hd - 0.15,
      maxZ: b.z + hd + 0.15,
      kind: 'building',
    });
  };

  for (const b of TOWN_BUILDINGS) {
    buildCompositeBuilding(b);
  }

  // 5. Glowing Garage Upgrade Pad
  const ringGeo = track(new THREE.RingGeometry(GARAGE_PAD.radius - 0.45, GARAGE_PAD.radius, 36));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    }),
  );
  const garageBeaconRing = new THREE.Mesh(ringGeo, ringMat);
  garageBeaconRing.position.set(GARAGE_PAD.x, 0.06, GARAGE_PAD.z);
  root.add(garageBeaconRing);

  const innerPadGeo = track(new THREE.CircleGeometry(GARAGE_PAD.radius - 0.55, 32));
  innerPadGeo.rotateX(-Math.PI / 2);
  const innerPadMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
  );
  const innerPad = new THREE.Mesh(innerPadGeo, innerPadMat);
  innerPad.position.set(GARAGE_PAD.x, 0.055, GARAGE_PAD.z);
  root.add(innerPad);

  // 6. Cozy Warm Streetlamps (along plazas & Town Square)
  const lampPositions: [number, number][] = [
    [-6.8, -6.8],
    [6.8, -6.8],
    [-6.8, 6.8],
    [6.8, 6.8],
    [-12.8, -16],
    [-12.8, 16.5],
    [12.8, -16],
    [12.8, 16.5],
    [0, -26.5],
    [0, 26.5],
  ];

  const poleGeo = track(new THREE.CylinderGeometry(0.1, 0.14, 3.6, 8));
  const lampHeadGeo = track(new THREE.SphereGeometry(0.28, 12, 10));
  const lampCapGeo = track(new THREE.ConeGeometry(0.42, 0.28, 8));
  const glowDiscGeo = track(new THREE.CircleGeometry(2.8, 24));
  glowDiscGeo.rotateX(-Math.PI / 2);
  const glowDiscMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );

  for (let i = 0; i < lampPositions.length; i++) {
    const [lx, lz] = lampPositions[i];
    const lampGroup = new THREE.Group();
    lampGroup.position.set(lx, 0, lz);

    const pole = new THREE.Mesh(poleGeo, metalDarkMat);
    pole.position.y = 1.8;
    pole.castShadow = true;
    lampGroup.add(pole);

    const bulb = new THREE.Mesh(lampHeadGeo, warmWindowMat);
    bulb.position.y = 3.75;
    lampGroup.add(bulb);

    const cap = new THREE.Mesh(lampCapGeo, metalDarkMat);
    cap.position.y = 4.02;
    lampGroup.add(cap);

    const disc = new THREE.Mesh(glowDiscGeo, glowDiscMat);
    disc.position.y = 0.05;
    lampGroup.add(disc);

    root.add(lampGroup);

    // Add 2 real warm PointLights at Town Square & Bakery/Garage hubs (within light budget)
    if (i === 0 || i === 5) {
      const pt = new THREE.PointLight(0xffb55a, 6.5, 22, 1.8);
      pt.position.set(lx, 3.8, lz);
      root.add(pt);
    }
  }

  // 7. Cute 5-part Snowmen (wobble playfully if bumped!)
  const snowmanSpots: [number, number][] = [
    [-5.4, -8.5],
    [5.8, -5.8],
    [-13.5, -10.5],
    [13.5, 10.5],
    [5.5, 25.0],
  ];
  const snowBodyMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85, metalness: 0 }),
  );
  const scarfMat = track(
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.75, metalness: 0 }),
  );
  const carrotMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55, metalness: 0 }),
  );

  const smBotGeo = track(new THREE.SphereGeometry(0.62, 14, 12));
  const smMidGeo = track(new THREE.SphereGeometry(0.45, 14, 12));
  const smHeadGeo = track(new THREE.SphereGeometry(0.32, 14, 12));
  const smScarfGeo = track(new THREE.TorusGeometry(0.34, 0.08, 8, 16));
  const smNoseGeo = track(new THREE.ConeGeometry(0.07, 0.34, 8));
  const smHatBrimGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.06, 12));
  const smHatTopGeo = track(new THREE.CylinderGeometry(0.24, 0.24, 0.36, 12));

  for (const [sx, sz] of snowmanSpots) {
    const sm = new THREE.Group();
    sm.position.set(sx, 0, sz);

    const bot = new THREE.Mesh(smBotGeo, snowBodyMat);
    bot.position.y = 0.52;
    bot.castShadow = true;
    sm.add(bot);

    const mid = new THREE.Mesh(smMidGeo, snowBodyMat);
    mid.position.y = 1.28;
    mid.castShadow = true;
    sm.add(mid);

    const scarf = new THREE.Mesh(smScarfGeo, scarfMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.66;
    sm.add(scarf);

    const head = new THREE.Mesh(smHeadGeo, snowBodyMat);
    head.position.y = 1.9;
    head.castShadow = true;
    sm.add(head);

    const nose = new THREE.Mesh(smNoseGeo, carrotMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.9, 0.36);
    sm.add(nose);

    const hatBrim = new THREE.Mesh(smHatBrimGeo, metalDarkMat);
    hatBrim.position.y = 2.18;
    sm.add(hatBrim);

    const hatTop = new THREE.Mesh(smHatTopGeo, metalDarkMat);
    hatTop.position.y = 2.38;
    sm.add(hatTop);

    root.add(sm);
    wobbleProps.push({ mesh: sm, x: sx, z: sz, radius: 0.72, wobbleAmp: 0, wobblePhase: 0 });
  }

  // 8. InstancedMesh Snow-Dusted Pine Groves (210 composite pines around town & mountain slopes!)
  const treePositions: { x: number; y: number; z: number; scale: number; rot: number }[] = [];
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let attempt = 0; attempt < 950 && treePositions.length < 210; attempt++) {
    const tx = (rand() - 0.5) * 180;
    const tz = (rand() - 0.5) * 180;
    const distCenter = Math.max(Math.abs(tx), Math.abs(tz));
    if (distCenter < 42) {
      // Keep town core clean except occasional small block corner pine
      if (isNearRoadOrBuilding(tx, tz, 2.1)) continue;
      if (rand() > 0.35) continue;
    }
    const ty = groundHeightAt(tx, tz);
    if (ty > 17) continue; // Keep extreme rocky peaks clear
    const scale = 0.85 + rand() * 0.45; // +-15-25% variation
    treePositions.push({ x: tx, y: ty, z: tz, scale, rot: rand() * Math.PI * 2 });
  }

  const treeCount = treePositions.length;
  const trunkGeo = track(new THREE.CylinderGeometry(0.22, 0.32, 1.6, 7));
  trunkGeo.translate(0, 0.8, 0);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, darkTimberMat, treeCount);
  trunkInst.castShadow = true;

  const tier1Geo = track(new THREE.ConeGeometry(1.55, 2.5, 8));
  tier1Geo.translate(0, 2.25, 0);
  const pineGreenMat = track(
    new THREE.MeshStandardMaterial({ color: 0x265947, roughness: 0.88, metalness: 0.02 }),
  );
  const tier1Inst = new THREE.InstancedMesh(tier1Geo, pineGreenMat, treeCount);
  tier1Inst.castShadow = true;
  tier1Inst.receiveShadow = true;

  const tier2Geo = track(new THREE.ConeGeometry(1.18, 2.2, 8));
  tier2Geo.translate(0, 3.65, 0);
  const tier2Inst = new THREE.InstancedMesh(tier2Geo, pineGreenMat, treeCount);
  tier2Inst.castShadow = true;

  const tierSnowGeo = track(new THREE.ConeGeometry(0.84, 1.35, 8));
  tierSnowGeo.translate(0, 4.75, 0);
  const tierSnowInst = new THREE.InstancedMesh(tierSnowGeo, snowRoofMat, treeCount);
  tierSnowInst.castShadow = true;

  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();
  for (let i = 0; i < treeCount; i++) {
    const tp = treePositions[i];
    dummy.position.set(tp.x, tp.y, tp.z);
    dummy.rotation.set(0, tp.rot, 0);
    dummy.scale.setScalar(tp.scale);
    dummy.updateMatrix();

    trunkInst.setMatrixAt(i, dummy.matrix);
    tier1Inst.setMatrixAt(i, dummy.matrix);
    tier2Inst.setMatrixAt(i, dummy.matrix);
    tierSnowInst.setMatrixAt(i, dummy.matrix);

    const gShift = 0.86 + (i % 7) * 0.04;
    tintColor.setRGB(0.9 * gShift, gShift, 0.95 * gShift);
    tier1Inst.setColorAt(i, tintColor);
    tier2Inst.setColorAt(i, tintColor);
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  tier1Inst.instanceMatrix.needsUpdate = true;
  tier2Inst.instanceMatrix.needsUpdate = true;
  tierSnowInst.instanceMatrix.needsUpdate = true;
  if (tier1Inst.instanceColor) tier1Inst.instanceColor.needsUpdate = true;
  if (tier2Inst.instanceColor) tier2Inst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  tier1Inst.computeBoundingSphere();
  tier2Inst.computeBoundingSphere();
  tierSnowInst.computeBoundingSphere();

  root.add(trunkInst, tier1Inst, tier2Inst, tierSnowInst);

  // 9. Instanced Alpine Boulders along outer town perimeter
  const rockGeo = track(new THREE.DodecahedronGeometry(1.1, 0));
  const rockMat = track(
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, metalness: 0.08 }),
  );
  const rockCount = 46;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + rand() * 0.15;
    const rad = 44 + rand() * 14;
    const rx = Math.cos(angle) * rad;
    const rz = Math.sin(angle) * rad;
    const ry = groundHeightAt(rx, rz);
    dummy.position.set(rx, ry + 0.3, rz);
    dummy.rotation.set(rand() * 2, rand() * 2, rand() * 2);
    dummy.scale.set(0.7 + rand() * 0.9, 0.5 + rand() * 0.6, 0.7 + rand() * 0.9);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  root.add(rockInst);

  const updateVisuals = (time: number, dt: number) => {
    // Gentle pulse on Garage Pad ring
    const pulse = 1 + Math.sin(time * 3.2) * 0.04;
    garageBeaconRing.scale.set(pulse, 1, pulse);

    // Update snowmen wobbles
    for (const wp of wobbleProps) {
      if (wp.wobbleAmp > 0.002) {
        wp.wobblePhase += dt * 15;
        wp.wobbleAmp *= Math.exp(-3.8 * dt);
        wp.mesh.rotation.z = Math.sin(wp.wobblePhase) * wp.wobbleAmp;
        wp.mesh.rotation.x = Math.cos(wp.wobblePhase * 0.8) * wp.wobbleAmp * 0.5;
      } else {
        wp.mesh.rotation.z = 0;
        wp.mesh.rotation.x = 0;
      }
    }
  };

  return {
    root,
    snowMaterial: snowMat,
    garageBeaconRing,
    obstacles,
    wobbleProps,
    chimneys,
    updateVisuals,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
