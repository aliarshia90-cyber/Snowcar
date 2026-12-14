import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SoundEngine } from '../audio/soundEngine';
import {
  DEFAULT_UPGRADES,
  GARAGE_PAD,
  getShiftConfig,
  getUpgradeCost,
  HALF_WORLD,
  PAINT_OPTIONS,
  STORAGE_KEY,
  UPGRADE_DEFS,
} from './constants';
import { createPlowTruck, PlowTruckRig } from './plowTruck';
import { SnowSimulation } from './snowSim';
import { createTownTextures, TownTextures } from './textures';
import { buildCozyMountainTown, TownWorld } from './townBuilder';
import {
  BankEvent,
  GamePhase,
  HudSnapshot,
  PaintId,
  SavedProgress,
  UpgradeKey,
  UpgradeLevels,
  ZoneStatus,
} from './types';

// Pre-allocated scratch helpers (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _dummy = new THREE.Object3D();

interface SprayParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  scale: number;
  life: number;
  maxLife: number;
}

interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  life: number;
  maxLife: number;
}

interface SkidMark {
  x: number;
  z: number;
  yaw: number;
  age: number;
  active: boolean;
}

export class SnowPlowEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudSnapshot) => void;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private keyLight: THREE.DirectionalLight;
  private pmremEnv: THREE.Texture;

  private textures: TownTextures;
  private snowSim: SnowSimulation;
  private town: TownWorld;
  private truck: PlowTruckRig;
  private sound: SoundEngine;

  private isSoftwareGl: boolean;
  private disposed = false;
  private frameId = 0;
  private lastTimestamp = 0;
  private elapsedTime = 0;

  // Particle Pools (InstancedMesh)
  private sprayPool: SprayParticle[] = [];
  private sprayMesh: THREE.InstancedMesh;
  private sprayCursor = 0;

  private smokePool: SmokeParticle[] = [];
  private smokeMesh: THREE.InstancedMesh;
  private smokeCursor = 0;
  private chimneyTimer = 0;

  private skidPool: SkidMark[] = [];
  private skidMesh: THREE.InstancedMesh;
  private skidCursor = 0;
  private skidEmitTimer = 0;

  // Ambient falling snow Points
  private snowPoints: THREE.Points;
  private snowPositions: Float32Array;

  // Vehicle State
  private truckX = 0;
  private truckZ = 5.0;
  private truckYaw = 0; // 0 = facing +Z
  private velX = 0;
  private velZ = 0;
  private steerAngleVisual = 0;
  private turboCharge = 100;
  private isTurboActive = false;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private bumpCooldown = 0;

  // Drift Combo State
  private isDrifting = false;
  private comboScore = 0;
  private comboMultiplier = 1;
  private comboGraceTimer = 0;
  private comboGraceMax = 1.45;
  private lastComboTier = 1;
  private bankCounter = 0;
  private lastBankEvent: BankEvent | null = null;
  private bankBannerTimer = 0;

  // Camera State
  private camTargetX = 0;
  private camTargetZ = 5.0;
  private currentFov = 25;

  // Progression & Persistent Economy State
  private phase: GamePhase = 'title';
  private phaseBeforeShop: GamePhase = 'playing';
  private money = 0;
  private totalEarned = 0;
  private shiftLevel = 1;
  private bestShift = 1;
  private upgrades: UpgradeLevels = { ...DEFAULT_UPGRADES };
  private selectedPaint: PaintId = 'crimson';
  private unlockedPaints: PaintId[] = ['crimson'];
  private hasSavedProgress = false;

  // Zone & Hud throttling
  private cachedZones: ZoneStatus[] = [];
  private activeZone: ZoneStatus | null = null;
  private hudEmitTimer = 0;
  private snowSyncTimer = 0;

  // Input State
  private heldKeys = new Set<string>();
  private nearGarage = false;

  constructor(container: HTMLElement, onHudUpdate: (hud: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    this.loadProgress();

    // 1. Detect Software WebGL cleanly
    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // 2. Initialize Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 3. Scene, Sky, Horizon Fog & Studio RoomEnvironment Reflections
    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0xc5daee);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0xc5daee, 0.0076);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.pmremEnv = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.pmremEnv;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // 4. Isometric-style Camera
    this.camera = new THREE.PerspectiveCamera(25, width / height, 1, 240);
    this.camera.position.set(27, 26, 27);
    this.camera.lookAt(0, 0.5, 0);

    // 5. Three-Point Warm/Cool Alpine Lighting Rig
    const hemi = new THREE.HemisphereLight(0xa3cbf7, 0x3b485e, 0.85);
    this.scene.add(hemi);

    this.keyLight = new THREE.DirectionalLight(0xfff0d4, 1.75);
    this.keyLight.position.set(26, 38, 22);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 110;
    const d = 34;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    const rimLight = new THREE.DirectionalLight(0xb6daff, 0.55);
    rimLight.position.set(-28, 18, -24);
    this.scene.add(rimLight);

    // 6. Build Town, Snow Simulation & Snowplow Truck
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createTownTextures(maxAniso);
    this.snowSim = new SnowSimulation();
    const shiftCfg = getShiftConfig(this.shiftLevel);
    this.snowSim.resetSnow(shiftCfg.snowDepthScale);

    this.town = buildCozyMountainTown(this.textures, this.snowSim);
    this.scene.add(this.town.root);

    this.truck = createPlowTruck(this.textures);
    this.truck.setPaint(this.selectedPaint);
    this.truck.setBladeLevel(this.upgrades.bladeWidth);
    this.truck.root.position.set(this.truckX, 0, this.truckZ);
    this.scene.add(this.truck.root);

    // 7. Pooled Particle Meshes (InstancedMesh)
    const sprayGeo = new THREE.DodecahedronGeometry(0.18, 0);
    const sprayMat = new THREE.MeshStandardMaterial({
      color: 0xf8fbff,
      roughness: 0.9,
      metalness: 0,
    });
    const sprayCap = 180;
    this.sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayCap);
    this.sprayMesh.frustumCulled = false;
    for (let i = 0; i < sprayCap; i++) {
      this.sprayPool.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rotX: 0,
        rotY: 0,
        scale: 0,
        life: 0,
        maxLife: 1,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.scene.add(this.sprayMesh);

    const smokeGeo = new THREE.SphereGeometry(0.32, 8, 6);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 1.0,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const smokeCap = 72;
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCap);
    this.smokeMesh.frustumCulled = false;
    for (let i = 0; i < smokeCap; i++) {
      this.smokePool.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        scale: 0,
        life: 0,
        maxLife: 1,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.scene.add(this.smokeMesh);

    const skidGeo = new THREE.PlaneGeometry(0.42, 0.9);
    skidGeo.rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x3b495e,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    const skidCap = 140;
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, skidCap);
    this.skidMesh.frustumCulled = false;
    for (let i = 0; i < skidCap; i++) {
      this.skidPool.push({ x: 0, z: 0, yaw: 0, age: 0, active: false });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.skidMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.scene.add(this.skidMesh);

    // 8. Ambient Falling Snow Points
    const flakeCount = 650;
    this.snowPositions = new Float32Array(flakeCount * 3);
    for (let i = 0; i < flakeCount; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 90;
      this.snowPositions[i * 3 + 1] = Math.random() * 28;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const snowPtGeo = new THREE.BufferGeometry();
    snowPtGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    const snowPtMat = new THREE.PointsMaterial({
      map: this.textures.particleSprite,
      color: 0xffffff,
      size: 0.42,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(snowPtGeo, snowPtMat);
    this.scene.add(this.snowPoints);

    // 9. Sound Engine
    this.sound = new SoundEngine(false);
    this.loadMuteState();

    // 10. Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 11. Event Listeners
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.cachedZones = this.snowSim.getZoneStatuses().zones;
    this.emitHud();

    // Start Game Loop
    this.lastTimestamp = performance.now();
    this.scheduleNextFrame();
  }

  private loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<SavedProgress>;
      if (typeof saved.money === 'number') this.money = saved.money;
      if (typeof saved.totalEarned === 'number') this.totalEarned = saved.totalEarned;
      if (typeof saved.shiftLevel === 'number') this.shiftLevel = Math.max(1, saved.shiftLevel);
      if (typeof saved.bestShift === 'number') this.bestShift = Math.max(1, saved.bestShift);
      if (saved.upgrades) {
        this.upgrades = { ...DEFAULT_UPGRADES, ...saved.upgrades };
      }
      if (saved.selectedPaint) this.selectedPaint = saved.selectedPaint;
      if (Array.isArray(saved.unlockedPaints)) {
        this.unlockedPaints = saved.unlockedPaints;
      }
      this.hasSavedProgress =
        this.totalEarned > 0 || this.shiftLevel > 1 || this.upgrades.bladeWidth > 1;
    } catch {
      // Ignore corrupt storage
    }
  }

  private loadMuteState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<SavedProgress>;
      if (typeof saved.muted === 'boolean') {
        this.sound.setMuted(saved.muted);
      }
    } catch {
      // Ignore
    }
  }

  private saveProgress() {
    try {
      const data: SavedProgress = {
        money: Math.round(this.money),
        totalEarned: Math.round(this.totalEarned),
        shiftLevel: this.shiftLevel,
        bestShift: this.bestShift,
        upgrades: this.upgrades,
        selectedPaint: this.selectedPaint,
        unlockedPaints: this.unlockedPaints,
        muted: this.sound.isMuted(),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      this.hasSavedProgress = true;
    } catch {
      // Ignore storage quota errors
    }
  }

  // Public UI Actions
  startGame(freshRun = false) {
    this.sound.unlock();
    this.sound.playClick();
    if (freshRun) {
      this.money = 0;
      this.totalEarned = 0;
      this.shiftLevel = 1;
      this.upgrades = { ...DEFAULT_UPGRADES };
      this.selectedPaint = 'crimson';
      this.unlockedPaints = ['crimson'];
      this.truck.setPaint('crimson');
      this.truck.setBladeLevel(1);
      this.resetTruckPose();
      this.snowSim.resetSnow(getShiftConfig(1).snowDepthScale);
      this.cachedZones = this.snowSim.getZoneStatuses().zones;
      this.comboScore = 0;
      this.comboMultiplier = 1;
      this.comboGraceTimer = 0;
      this.isDrifting = false;
      this.turboCharge = 100;
      this.saveProgress();
    }
    this.phase = 'playing';
    this.heldKeys.clear();
    this.emitHud();
  }

  openShop() {
    if (this.phase !== 'shop') {
      this.phaseBeforeShop = this.phase === 'title' ? 'playing' : this.phase;
    }
    this.setPhase('shop');
  }

  closeShop() {
    const target = this.phaseBeforeShop === 'shiftComplete' ? 'shiftComplete' : 'playing';
    this.setPhase(target);
  }

  setPhase(next: GamePhase) {
    this.sound.unlock();
    this.sound.playClick();
    this.phase = next;
    this.heldKeys.clear();
    if (next !== 'playing') {
      this.sound.updateContinuous(false, 0, 0, 0, false);
    }
    this.emitHud();
  }

  toggleMute() {
    this.sound.unlock();
    const next = !this.sound.isMuted();
    this.sound.setMuted(next);
    if (!next) this.sound.playClick();
    this.saveProgress();
    this.emitHud();
  }

  buyUpgrade(key: UpgradeKey) {
    this.sound.unlock();
    const def = UPGRADE_DEFS.find((u) => u.key === key);
    if (!def) return;
    const currentLv = this.upgrades[key];
    const cost = getUpgradeCost(def, currentLv);
    if (currentLv >= def.maxLevel || this.money < cost) return;

    this.money -= cost;
    this.upgrades[key] = currentLv + 1;

    if (key === 'bladeWidth') {
      this.truck.setBladeLevel(this.upgrades.bladeWidth);
    }

    this.sound.playUpgrade();
    this.saveProgress();
    this.emitHud();
  }

  selectOrBuyPaint(paintId: PaintId) {
    this.sound.unlock();
    const opt = PAINT_OPTIONS.find((p) => p.id === paintId);
    if (!opt) return;

    if (!this.unlockedPaints.includes(paintId)) {
      if (this.money < opt.cost) return;
      this.money -= opt.cost;
      this.unlockedPaints.push(paintId);
      this.sound.playUpgrade();
    } else {
      this.sound.playClick();
    }

    this.selectedPaint = paintId;
    this.truck.setPaint(paintId);
    this.saveProgress();
    this.emitHud();
  }

  startNextShift() {
    this.sound.unlock();
    this.sound.playClick();
    this.shiftLevel += 1;
    this.bestShift = Math.max(this.bestShift, this.shiftLevel);
    const cfg = getShiftConfig(this.shiftLevel);
    this.snowSim.resetSnow(cfg.snowDepthScale);
    this.cachedZones = this.snowSim.getZoneStatuses().zones;
    this.comboScore = 0;
    this.comboMultiplier = 1;
    this.comboGraceTimer = 0;
    this.isDrifting = false;
    this.turboCharge = 100;
    this.resetTruckPose();
    this.phase = 'playing';
    this.saveProgress();
    this.emitHud();
  }

  private resetTruckPose() {
    this.truckX = 0;
    this.truckZ = 5.0;
    this.truckYaw = 0;
    this.velX = 0;
    this.velZ = 0;
    this.truck.root.position.set(0, 0, 5.0);
    this.truck.root.rotation.set(0, 0, 0);
  }

  private handleResize = () => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    this.sound.unlock();
    const code = e.code;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startGame(false);
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing') {
        this.setPhase('paused');
      } else if (this.phase === 'paused') {
        this.setPhase('playing');
      } else if (this.phase === 'shop') {
        this.closeShop();
      }
      return;
    }

    if (code === 'KeyB' || code === 'Tab') {
      e.preventDefault();
      if (this.phase === 'playing' || this.phase === 'shiftComplete') {
        this.openShop();
      } else if (this.phase === 'shop') {
        this.closeShop();
      }
      return;
    }

    if (this.phase === 'shiftComplete' && (code === 'Enter' || code === 'Space')) {
      this.startNextShift();
      return;
    }

    this.heldKeys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private handleBlur = () => {
    this.heldKeys.clear();
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => {
        this.frameId = requestAnimationFrame(this.tick);
      });
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (now: number) => {
    if (this.disposed) return;
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsedTime += dt;

    if (this.phase === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.stepGameplay(dt);
      }
    } else if (this.phase === 'title') {
      this.stepTitleOrbit(dt);
    }

    this.stepParticles(dt);
    this.town.updateVisuals(this.elapsedTime, dt);
    this.snowSim.syncTexture();

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  private stepTitleOrbit(dt: number) {
    const angle = this.elapsedTime * 0.14;
    const radius = 37;
    const tx = Math.sin(angle) * 6;
    const tz = Math.cos(angle) * 6;
    this.camera.position.set(
      tx + Math.cos(angle) * radius,
      25,
      tz + Math.sin(angle) * radius,
    );
    this.camera.lookAt(tx, 1.2, tz);
    this.truck.updateVisuals(dt, 0, 0, false, false, false);
  }

  private stepGameplay(dt: number) {
    const throttle =
      (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') ? 1 : 0) -
      (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') ? 1 : 0);
    const steerInput =
      (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') ? 1 : 0) -
      (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') ? 1 : 0);
    const handbrake = this.heldKeys.has('Space');
    const wantTurbo = this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight');

    // Upgrade-driven stats
    const engineLv = this.upgrades.enginePower;
    const gripLv = this.upgrades.winterGrip;
    const heatedLv = this.upgrades.heatedBlade;
    const turboLv = this.upgrades.turboBoost;
    const bladeLv = this.upgrades.bladeWidth;

    const maxSpeed = 14.5 + (engineLv - 1) * 2.4; // ~26..42 km/h feel
    const accelForce = 24 + (engineLv - 1) * 3.8;
    const maxComboCap = 3 + gripLv; // Lv1 = x4, Lv5 = x8!

    // Turbo logic
    const wasTurbo = this.isTurboActive;
    if (wantTurbo && throttle > 0 && this.turboCharge > 6) {
      this.isTurboActive = true;
      const drainRate = Math.max(16, 30 - (turboLv - 1) * 3);
      this.turboCharge = Math.max(0, this.turboCharge - drainRate * dt);
      if (!wasTurbo) this.sound.playTurbo();
    } else {
      this.isTurboActive = false;
      const regenRate = 8 + (turboLv - 1) * 3.5 + (this.isDrifting ? 14 : 0);
      this.turboCharge = Math.min(100, this.turboCharge + regenRate * dt);
    }

    const turboMult = this.isTurboActive ? 1.38 + (turboLv - 1) * 0.06 : 1.0;

    // Decompose current velocity into truck's local Forward & Right axes
    const sinY = Math.sin(this.truckYaw);
    const cosY = Math.cos(this.truckYaw);
    // Forward = (sinY, cosY), Right = (cosY, -sinY)
    let fwdSpeed = this.velX * sinY + this.velZ * cosY;
    let latSpeed = this.velX * cosY - this.velZ * sinY;

    // Steering responsiveness (can steer in reverse naturally)
    const speedFactor = THREE.MathUtils.clamp(Math.abs(fwdSpeed) / 4.2, 0.18, 1.0);
    const reverseSign = fwdSpeed < -0.5 ? -1 : 1;
    const turnRateBase = 2.45 + (gripLv - 1) * 0.16 + (handbrake ? 0.65 : 0);
    this.truckYaw += steerInput * turnRateBase * speedFactor * reverseSign * dt;

    // Update basis after yaw change
    const nSin = Math.sin(this.truckYaw);
    const nCos = Math.cos(this.truckYaw);

    // Sample snow depth ahead of blade for tactile snow resistance
    const bladeCenterX = this.truckX + nSin * 2.25;
    const bladeCenterZ = this.truckZ + nCos * 2.25;
    const snowSample = this.snowSim.sampleSnowAt(bladeCenterX, bladeCenterZ);
    const snowDrag = snowSample > 0.15 ? Math.max(0.03, (0.28 - heatedLv * 0.045) * snowSample) : 0;

    // Acceleration / Braking
    if (throttle > 0) {
      fwdSpeed += accelForce * turboMult * dt;
    } else if (throttle < 0) {
      if (fwdSpeed > 0.8) {
        fwdSpeed -= accelForce * 1.4 * dt; // Strong brakes
      } else {
        fwdSpeed -= accelForce * 0.6 * dt; // Reverse
      }
    } else {
      // Gentle rolling friction
      fwdSpeed *= Math.exp(-2.6 * dt);
    }

    // Apply snow resistance & top speed clamp
    fwdSpeed *= Math.exp(-snowDrag * dt);
    const capFwd = maxSpeed * turboMult;
    fwdSpeed = THREE.MathUtils.clamp(fwdSpeed, -maxSpeed * 0.48, capFwd);

    // Lateral Grip vs Drift Physics!
    const lateralGrip = handbrake
      ? 2.1 + (gripLv - 1) * 0.18 // Controlled juicy slide!
      : 7.4 + (gripLv - 1) * 0.55;
    latSpeed *= Math.exp(-lateralGrip * dt);

    // Reconstruct world velocity
    this.velX = nSin * fwdSpeed + nCos * latSpeed;
    this.velZ = nCos * fwdSpeed - nSin * latSpeed;

    // Integrate position
    const prevX = this.truckX;
    const prevZ = this.truckZ;
    this.truckX += this.velX * dt;
    this.truckZ += this.velZ * dt;

    // Town Perimeter Boundary (-43..+43)
    const bound = 43.0;
    let hitHardWall = false;
    if (this.truckX < -bound) {
      this.truckX = -bound;
      this.velX = Math.abs(this.velX) * 0.35;
      hitHardWall = true;
    } else if (this.truckX > bound) {
      this.truckX = bound;
      this.velX = -Math.abs(this.velX) * 0.35;
      hitHardWall = true;
    }
    if (this.truckZ < -bound) {
      this.truckZ = -bound;
      this.velZ = Math.abs(this.velZ) * 0.35;
      hitHardWall = true;
    } else if (this.truckZ > bound) {
      this.truckZ = bound;
      this.velZ = -Math.abs(this.velZ) * 0.35;
      hitHardWall = true;
    }

    // Building AABB Collisions (truck radius = 1.45)
    const truckR = 1.45;
    let impactSpeed = 0;
    for (const box of this.town.obstacles) {
      const closestX = THREE.MathUtils.clamp(this.truckX, box.minX, box.maxX);
      const closestZ = THREE.MathUtils.clamp(this.truckZ, box.minZ, box.maxZ);
      const dx = this.truckX - closestX;
      const dz = this.truckZ - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < truckR * truckR) {
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        const pen = truckR - dist;
        this.truckX += nx * pen;
        this.truckZ += nz * pen;

        const vDotN = this.velX * nx + this.velZ * nz;
        if (vDotN < 0) {
          impactSpeed = Math.max(impactSpeed, -vDotN);
          this.velX -= 1.35 * vDotN * nx;
          this.velZ -= 1.35 * vDotN * nz;
          this.velX *= 0.72;
          this.velZ *= 0.72;
        }
      }
    }

    // Playful Snowman Wobble Collisions
    for (const wp of this.town.wobbleProps) {
      const dx = this.truckX - wp.x;
      const dz = this.truckZ - wp.z;
      const minD = truckR + wp.radius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minD * minD) {
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        this.truckX += nx * (minD - dist);
        this.truckZ += nz * (minD - dist);
        if (wp.wobbleAmp < 0.15) {
          wp.wobbleAmp = 0.42;
          this.sound.playSnowmanBonk();
          this.spawnSnowSpray(wp.x, 1.1, wp.z, 10, 4.5);
        }
      }
    }

    // Handle hard crash impact feedback (shake + hitstop + drop unbanked drift)
    if (this.bumpCooldown > 0) this.bumpCooldown -= dt;
    if ((impactSpeed > 6.5 || (hitHardWall && Math.hypot(prevX - this.truckX, prevZ - this.truckZ) > 0.01)) && this.bumpCooldown <= 0) {
      this.bumpCooldown = 0.35;
      this.sound.playBump();
      this.shakeIntensity = Math.min(0.65, impactSpeed * 0.045);
      if (impactSpeed > 9.5) {
        this.hitstopTimer = 0.045;
      }
      if (this.comboScore > 0 && impactSpeed > 8.2) {
        // Lose unbanked combo on big crash
        this.comboScore = 0;
        this.comboMultiplier = 1;
        this.comboGraceTimer = 0;
        this.lastComboTier = 1;
      }
    }

    // Plow Snow along front blade!
    const bladeHalfWidth = (2.8 + (bladeLv - 1) * 0.55) * 0.54;
    const plowX = this.truckX + nSin * 2.2;
    const plowZ = this.truckZ + nCos * 2.2;
    const totalSpeed = Math.hypot(this.velX, this.velZ);

    let plowRes = { clearedCells: 0, snowVolumeCleared: 0, hitDeepDrift: false, sprayX: plowX, sprayZ: plowZ };
    if (totalSpeed > 0.8) {
      plowRes = this.snowSim.plowBlade(
        plowX,
        plowZ,
        this.truckYaw,
        bladeHalfWidth,
        1.15,
        heatedLv,
      );
    }

    // Drift Detection & Combo Scoring
    const slipRatio = totalSpeed > 3.5 ? Math.abs(latSpeed) / totalSpeed : 0;
    const activelyDrifting = totalSpeed > 5.0 && (slipRatio > 0.22 || (handbrake && Math.abs(steerInput) > 0.1));
    this.isDrifting = activelyDrifting;

    const shiftCfg = getShiftConfig(this.shiftLevel);
    const heatedCashMult = 1 + (heatedLv - 1) * 0.25;
    const baseSnowCash = plowRes.snowVolumeCleared * 1.45 * shiftCfg.payoutScale * heatedCashMult;

    if (activelyDrifting) {
      this.comboGraceTimer = this.comboGraceMax;
      // Earn continuous drift points + bonus for plowing while drifting
      const driftRate = (14 + totalSpeed * 1.2) * dt;
      const plowBonus = plowRes.snowVolumeCleared * 4.2;
      this.comboScore += driftRate + plowBonus;

      // Climb multiplier cleanly based on accumulated combo score
      const rawMult = 1 + Math.floor(this.comboScore / 55) * 0.5;
      this.comboMultiplier = Math.min(maxComboCap, Math.max(1, rawMult));

      const tier = Math.floor(this.comboMultiplier);
      if (tier > this.lastComboTier) {
        this.lastComboTier = tier;
        this.sound.playComboStep(tier);
      }

      // Emit drift skid marks & powder plume from rear wheels
      this.skidEmitTimer += dt;
      if (this.skidEmitTimer >= 0.045) {
        this.skidEmitTimer = 0;
        const rearX = this.truckX - nSin * 1.15;
        const rearZ = this.truckZ - nCos * 1.15;
        this.addSkidMark(rearX - nCos * 0.9, rearZ + nSin * 0.9, this.truckYaw);
        this.addSkidMark(rearX + nCos * 0.9, rearZ - nSin * 0.9, this.truckYaw);
        this.spawnSnowSpray(rearX, 0.25, rearZ, 2, 3.2);
      }
    } else {
      // Straight plowing goes straight into wallet
      if (baseSnowCash > 0) {
        this.money += baseSnowCash;
        this.totalEarned += baseSnowCash;
      }

      if (this.comboScore > 0) {
        this.comboGraceTimer -= dt;
        if (this.comboGraceTimer <= 0) {
          this.bankDriftCombo();
        }
      }
    }

    // Also award direct base cash during drift so progress always feels immediate
    if (activelyDrifting && baseSnowCash > 0) {
      this.money += baseSnowCash * 0.5;
      this.totalEarned += baseSnowCash * 0.5;
    }

    // Snow Spray Particles off the front blade
    if (plowRes.snowVolumeCleared > 0.15 && totalSpeed > 2.2) {
      const count = Math.min(7, Math.ceil(plowRes.snowVolumeCleared * 1.6));
      this.spawnSnowSpray(
        plowRes.sprayX,
        0.35,
        plowRes.sprayZ,
        count,
        3.5 + totalSpeed * 0.25,
      );
    }

    // Exhaust smoke puffs while accelerating/turbo
    if ((throttle > 0 || this.isTurboActive) && Math.random() < (this.isTurboActive ? 0.65 : 0.22)) {
      _v1.copy(this.truck.exhaustOriginLocal);
      _v1.applyAxisAngle(_v2.set(0, 1, 0), this.truckYaw);
      this.spawnSmoke(_v1.x + this.truckX, _v1.y, _v1.z + this.truckZ, this.isTurboActive ? 0.65 : 0.36);
    }

    // Update Bank Banner Timer
    if (this.bankBannerTimer > 0) {
      this.bankBannerTimer -= dt;
      if (this.bankBannerTimer <= 0) {
        this.lastBankEvent = null;
      }
    }

    // Check Garage Pad Proximity
    const distGarage = Math.hypot(this.truckX - GARAGE_PAD.x, this.truckZ - GARAGE_PAD.z);
    this.nearGarage = distGarage <= GARAGE_PAD.radius;

    // Check Zone Completion & Shift Progress (throttled slightly for zero overhead)
    this.snowSyncTimer += dt;
    if (this.snowSyncTimer >= 0.18) {
      this.snowSyncTimer = 0;
      const { zones, newlyCompleted } = this.snowSim.getZoneStatuses();
      this.cachedZones = zones;

      // Determine which zone truck is currently inside
      this.activeZone =
        zones.find((z) => {
          // Match closest incomplete or current zone
          if (z.id === 'square' && Math.abs(this.truckX) <= 10 && Math.abs(this.truckZ) <= 10) return true;
          if (z.id === 'bakery' && this.truckX <= -12 && this.truckZ <= -8) return true;
          if (z.id === 'garage' && this.truckX <= -12 && this.truckZ >= 9) return true;
          if (z.id === 'lodge' && this.truckX >= 12 && this.truckZ <= -8) return true;
          if (z.id === 'south' && this.truckX >= 12 && this.truckZ >= 8) return true;
          return false;
        }) ?? null;

      for (const doneZone of newlyCompleted) {
        const bonus = Math.round(doneZone.bonusCash * shiftCfg.payoutScale);
        this.money += bonus;
        this.totalEarned += bonus;
        this.sound.playZoneClear();
        this.bankCounter++;
        this.lastBankEvent = {
          id: this.bankCounter,
          amount: bonus,
          multiplier: 1,
          label: `${doneZone.name} Cleared!`,
        };
        this.bankBannerTimer = 2.6;
        this.saveProgress();
      }

      const clearedPct = this.snowSim.getClearedPercent();
      if (clearedPct >= shiftCfg.targetPct) {
        // Bank any active combo first
        if (this.comboScore > 8) this.bankDriftCombo();
        this.money += shiftCfg.shiftBonus;
        this.totalEarned += shiftCfg.shiftBonus;
        this.sound.playShiftComplete();
        this.sound.updateContinuous(false, 0, 0, 0, false);
        this.phase = 'shiftComplete';
        this.saveProgress();
        this.emitHud();
        return;
      }
    }

    // Update Truck Mesh Transform & Articulation
    this.steerAngleVisual = THREE.MathUtils.damp(this.steerAngleVisual, steerInput, 12, dt);
    this.truck.root.position.set(this.truckX, 0, this.truckZ);
    this.truck.root.rotation.y = this.truckYaw;
    this.truck.updateVisuals(
      dt,
      fwdSpeed,
      this.steerAngleVisual,
      activelyDrifting,
      plowRes.snowVolumeCleared > 0.1,
      this.isTurboActive,
    );

    // Update Continuous Procedural Audio
    const speedNorm = THREE.MathUtils.clamp(totalSpeed / maxSpeed, 0, 1.4);
    const snowIntensity = THREE.MathUtils.clamp(plowRes.snowVolumeCleared * 0.45, 0, 1);
    const driftIntensity = activelyDrifting ? THREE.MathUtils.clamp(slipRatio * 1.4, 0.25, 1) : 0;
    this.sound.updateContinuous(true, speedNorm, snowIntensity, driftIntensity, this.isTurboActive);

    // Damped Isometric Camera Follow + Speed Look-Ahead + Shake + Turbo FOV
    const lookAheadX = this.velX * 0.28;
    const lookAheadZ = this.velZ * 0.28;
    const dampK = 5.5;
    this.camTargetX = THREE.MathUtils.damp(this.camTargetX, this.truckX + lookAheadX, dampK, dt);
    this.camTargetZ = THREE.MathUtils.damp(this.camTargetZ, this.truckZ + lookAheadZ, dampK, dt);

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.005) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-10 * dt);
    }

    const targetFov = this.isTurboActive ? 27.6 : 25.0;
    this.currentFov = THREE.MathUtils.damp(this.currentFov, targetFov, 7, dt);
    if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(
      this.camTargetX + 27 + shakeX,
      26 + shakeY,
      this.camTargetZ + 27,
    );
    this.camera.lookAt(this.camTargetX, 0.6, this.camTargetZ);

    // Keep Directional Shadow Frustum centered near the truck for crisp shadows everywhere
    const qx = Math.round(this.camTargetX / 2) * 2;
    const qz = Math.round(this.camTargetZ / 2) * 2;
    this.keyLight.position.set(qx + 26, 38, qz + 22);
    this.keyLight.target.position.set(qx, 0, qz);
    this.keyLight.target.updateMatrixWorld();

    // Emit HUD snapshot smoothly (~15Hz)
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.065) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private bankDriftCombo() {
    const banked = Math.round(this.comboScore * this.comboMultiplier);
    if (banked >= 15) {
      this.money += banked;
      this.totalEarned += banked;
      this.sound.playBankCombo(banked);
      this.bankCounter++;
      this.lastBankEvent = {
        id: this.bankCounter,
        amount: banked,
        multiplier: this.comboMultiplier,
        label: `Drift Banked!`,
      };
      this.bankBannerTimer = 2.0;
      this.saveProgress();
    }
    this.comboScore = 0;
    this.comboMultiplier = 1;
    this.comboGraceTimer = 0;
    this.lastComboTier = 1;
  }

  private spawnSnowSpray(x: number, y: number, z: number, count: number, speedScale: number) {
    for (let i = 0; i < count; i++) {
      const p = this.sprayPool[this.sprayCursor];
      this.sprayCursor = (this.sprayCursor + 1) % this.sprayPool.length;
      const angle = Math.random() * Math.PI * 2;
      const spd = (0.4 + Math.random() * 0.8) * speedScale;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 1.4;
      p.y = y + Math.random() * 0.25;
      p.z = z + (Math.random() - 0.5) * 1.4;
      p.vx = Math.cos(angle) * spd;
      p.vy = 2.6 + Math.random() * 3.2;
      p.vz = Math.sin(angle) * spd;
      p.rotX = Math.random() * Math.PI;
      p.rotY = Math.random() * Math.PI;
      p.scale = 0.65 + Math.random() * 0.85;
      p.life = 0;
      p.maxLife = 0.45 + Math.random() * 0.35;
    }
  }

  private spawnSmoke(x: number, y: number, z: number, scale = 0.5) {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokePool.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = (Math.random() - 0.3) * 0.5;
    p.vy = 1.2 + Math.random() * 0.7;
    p.vz = (Math.random() - 0.5) * 0.5;
    p.scale = scale;
    p.life = 0;
    p.maxLife = 1.8 + Math.random() * 0.8;
  }

  private addSkidMark(x: number, z: number, yaw: number) {
    const s = this.skidPool[this.skidCursor];
    this.skidCursor = (this.skidCursor + 1) % this.skidPool.length;
    s.active = true;
    s.x = x;
    s.z = z;
    s.yaw = yaw;
    s.age = 0;
  }

  private stepParticles(dt: number) {
    // 1. Snow Spray
    let sprayDirty = false;
    for (let i = 0; i < this.sprayPool.length; i++) {
      const p = this.sprayPool[i];
      if (!p.active) continue;
      sprayDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife || p.y < 0) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.sprayMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 13.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rotX += dt * 6;
      p.rotY += dt * 5;
      const t = p.life / p.maxLife;
      const sc = p.scale * (1 - t * 0.7);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rotX, p.rotY, 0);
      _dummy.scale.setScalar(sc);
      _dummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (sprayDirty) this.sprayMesh.instanceMatrix.needsUpdate = true;

    // 2. Chimney & Exhaust Smoke
    this.chimneyTimer += dt;
    if (this.chimneyTimer >= 0.24) {
      this.chimneyTimer = 0;
      const chimneys = this.town.chimneys;
      if (chimneys.length > 0) {
        const ch = chimneys[Math.floor(Math.random() * chimneys.length)];
        this.spawnSmoke(ch.x, ch.y, ch.z, 0.55 + Math.random() * 0.3);
      }
    }

    let smokeDirty = false;
    for (let i = 0; i < this.smokePool.length; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      smokeDirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.x += (p.vx + 0.35) * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = p.life / p.maxLife;
      const sc = p.scale * (1 + t * 1.4) * (1 - t * 0.55);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(Math.max(0.01, sc));
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (smokeDirty) this.smokeMesh.instanceMatrix.needsUpdate = true;

    // 3. Drift Tire Marks
    let skidDirty = false;
    for (let i = 0; i < this.skidPool.length; i++) {
      const s = this.skidPool[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age > 6.5) {
        s.active = false;
        skidDirty = true;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.skidMesh.setMatrixAt(i, _dummy.matrix);
      } else if (s.age < dt * 2) {
        skidDirty = true;
        _dummy.position.set(s.x, 0.048, s.z);
        _dummy.rotation.set(0, s.yaw, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        this.skidMesh.setMatrixAt(i, _dummy.matrix);
      }
    }
    if (skidDirty) this.skidMesh.instanceMatrix.needsUpdate = true;

    // 4. Ambient Falling Snowflakes
    const count = this.snowPositions.length / 3;
    const cx = this.camTargetX;
    const cz = this.camTargetZ;
    for (let i = 0; i < count; i++) {
      const ix = i * 3;
      this.snowPositions[ix] += Math.sin(this.elapsedTime + i) * 0.6 * dt + 0.5 * dt;
      this.snowPositions[ix + 1] -= (2.1 + (i % 5) * 0.35) * dt;
      this.snowPositions[ix + 2] += Math.cos(this.elapsedTime * 0.8 + i) * 0.4 * dt;

      if (this.snowPositions[ix + 1] < 0) {
        this.snowPositions[ix] = cx + (Math.random() - 0.5) * 85;
        this.snowPositions[ix + 1] = 24 + Math.random() * 6;
        this.snowPositions[ix + 2] = cz + (Math.random() - 0.5) * 85;
      }
    }
    this.snowPoints.geometry.attributes.position.needsUpdate = true;
  }

  private emitHud() {
    const cfg = getShiftConfig(this.shiftLevel);
    const speedU = Math.hypot(this.velX, this.velZ);
    const speedKmh = Math.round(speedU * 1.9);

    this.onHudUpdate({
      phase: this.phase,
      money: Math.round(this.money),
      totalEarned: Math.round(this.totalEarned),
      shiftLevel: this.shiftLevel,
      shiftName: cfg.name,
      snowClearedPct: Math.round(this.snowSim.getClearedPercent()),
      shiftTargetPct: cfg.targetPct,
      isDrifting: this.isDrifting,
      comboScore: Math.round(this.comboScore),
      comboMultiplier: this.comboMultiplier,
      comboTimerPct: this.comboScore > 0 ? Math.round((this.comboGraceTimer / this.comboGraceMax) * 100) : 0,
      speedKmh,
      turboCharge: Math.round(this.turboCharge),
      isTurboActive: this.isTurboActive,
      nearGarage: this.nearGarage,
      activeZone: this.activeZone,
      zones: this.cachedZones,
      lastBankEvent: this.lastBankEvent,
      muted: this.sound.isMuted(),
      upgrades: { ...this.upgrades },
      selectedPaint: this.selectedPaint,
      unlockedPaints: [...this.unlockedPaints],
      bestShift: this.bestShift,
      hasSavedProgress: this.hasSavedProgress,
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.sound.dispose();
    this.truck.dispose();
    this.town.dispose();
    this.snowSim.dispose();
    this.textures.dispose();
    this.pmremEnv.dispose();
    this.sprayMesh.geometry.dispose();
    (this.sprayMesh.material as THREE.Material).dispose();
    this.smokeMesh.geometry.dispose();
    (this.smokeMesh.material as THREE.Material).dispose();
    this.skidMesh.geometry.dispose();
    (this.skidMesh.material as THREE.Material).dispose();
    this.snowPoints.geometry.dispose();
    (this.snowPoints.material as THREE.Material).dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
