import * as THREE from 'three';
import { PAINT_OPTIONS } from './constants';
import { PaintId } from './types';
import { TownTextures } from './textures';

export interface PlowTruckRig {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  bladeGroup: THREE.Group;
  beaconGroup: THREE.Group;
  frontWheels: THREE.Group[];
  allWheelMeshes: THREE.Mesh[];
  exhaustOriginLocal: THREE.Vector3;
  setPaint: (paintId: PaintId) => void;
  setBladeLevel: (level: number) => void;
  updateVisuals: (
    dt: number,
    speed: number,
    steerInput: number,
    isDrifting: boolean,
    isPlowing: boolean,
    isTurbo: boolean,
  ) => void;
  dispose: () => void;
}

export function createPlowTruck(textures: TownTextures): PlowTruckRig {
  const root = new THREE.Group();
  const chassisGroup = new THREE.Group(); // Tilts/rolls with acceleration & drifting
  root.add(chassisGroup);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // Materials with distinct roughness/metalness contrast
  const paintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xd93829,
      roughness: 0.26,
      metalness: 0.22,
      clearcoat: 0.8,
      clearcoatRoughness: 0.16,
    }),
  );
  const accentStripeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.35,
      metalness: 0.4,
    }),
  );
  const chassisDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.5,
      metalness: 0.72,
    }),
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.18,
      metalness: 0.92,
    }),
  );
  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x162233,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
    }),
  );
  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.88,
      metalness: 0.05,
    }),
  );
  const bladeYellowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.32,
      metalness: 0.48,
    }),
  );
  const saltBedMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );
  const headlightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffd269,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    }),
  );
  const tailLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xef4444,
      emissiveIntensity: 1.4,
      roughness: 0.25,
    }),
  );
  const beaconMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffaa00,
      emissive: 0xff8800,
      emissiveIntensity: 2.4,
      roughness: 0.12,
    }),
  );

  // Soft Contact Shadow beneath truck
  const shadowGeo = track(new THREE.PlaneGeometry(4.2, 5.4));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.05, 0.2);
  root.add(contactShadow);

  // 1. Heavy Chassis Frame & Bumpers (truck faces +Z)
  const frameGeo = track(new THREE.BoxGeometry(1.75, 0.34, 3.65));
  const frame = new THREE.Mesh(frameGeo, chassisDarkMat);
  frame.position.set(0, 0.56, -0.1);
  frame.castShadow = true;
  chassisGroup.add(frame);

  const rearBumper = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.98, 0.26, 0.24)),
    chromeMat,
  );
  rearBumper.position.set(0, 0.54, -1.96);
  rearBumper.castShadow = true;
  chassisGroup.add(rearBumper);

  // 2. Beveled Extruded Cozy Cab Profile (extruded along X, centered)
  const cabShape = new THREE.Shape();
  // Side profile in (z, y)
  cabShape.moveTo(-0.45, 0);
  cabShape.lineTo(1.55, 0);     // bottom sill to front nose
  cabShape.lineTo(1.62, 0.62);  // grille height
  cabShape.lineTo(0.96, 0.72);  // hood slope
  cabShape.lineTo(0.62, 1.44);  // windshield slope
  cabShape.lineTo(-0.38, 1.44); // roof
  cabShape.lineTo(-0.45, 0.72); // rear cab wall
  cabShape.closePath();

  const cabGeo = track(
    new THREE.ExtrudeGeometry(cabShape, {
      depth: 1.72,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.07,
      bevelSegments: 2,
    }),
  );
  cabGeo.rotateY(-Math.PI / 2);
  cabGeo.translate(0.86, 0.7, 0);
  const cabMesh = new THREE.Mesh(cabGeo, paintMat);
  cabMesh.castShadow = true;
  cabMesh.receiveShadow = true;
  chassisGroup.add(cabMesh);

  // Side accent stripe along cab
  const stripeGeo = track(new THREE.BoxGeometry(1.9, 0.14, 1.25));
  const stripeMesh = new THREE.Mesh(stripeGeo, accentStripeMat);
  stripeMesh.position.set(0, 1.04, 0.56);
  chassisGroup.add(stripeMesh);

  // 3. Windshield & Side Windows
  const windshield = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.54, 0.64, 0.1)),
    glassMat,
  );
  windshield.position.set(0, 1.76, 0.8);
  windshield.rotation.x = -0.44;
  chassisGroup.add(windshield);

  const sideWinGeo = track(new THREE.BoxGeometry(1.88, 0.54, 0.78));
  const sideWin = new THREE.Mesh(sideWinGeo, glassMat);
  sideWin.position.set(0, 1.78, 0.15);
  chassisGroup.add(sideWin);

  // Chrome Front Grille & Dual Warm Headlights
  const grille = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.22, 0.44, 0.12)),
    chromeMat,
  );
  grille.position.set(0, 1.0, 1.62);
  chassisGroup.add(grille);

  const hlGeo = track(new THREE.BoxGeometry(0.28, 0.2, 0.1));
  const hlLeft = new THREE.Mesh(hlGeo, headlightMat);
  hlLeft.position.set(-0.68, 1.02, 1.64);
  const hlRight = new THREE.Mesh(hlGeo, headlightMat);
  hlRight.position.set(0.68, 1.02, 1.64);
  chassisGroup.add(hlLeft, hlRight);

  // Subtle translucent headlight beam cones on road ahead
  const beamGeo = track(new THREE.ConeGeometry(1.6, 5.2, 16, 1, true));
  beamGeo.rotateX(-Math.PI / 2);
  const beamMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffe4a0,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const beamLeft = new THREE.Mesh(beamGeo, beamMat);
  beamLeft.position.set(-0.65, 0.65, 4.1);
  const beamRight = new THREE.Mesh(beamGeo, beamMat);
  beamRight.position.set(0.65, 0.65, 4.1);
  chassisGroup.add(beamLeft, beamRight);

  // 4. Rear Salt-Spreader Bed & Snow/Salt Load
  const bedWalls = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.84, 0.68, 1.48)),
    paintMat,
  );
  bedWalls.position.set(0, 1.06, -1.24);
  bedWalls.castShadow = true;
  bedWalls.receiveShadow = true;
  chassisGroup.add(bedWalls);

  const saltLoad = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.86, 0.48, 4)),
    saltBedMat,
  );
  saltLoad.rotation.y = Math.PI / 4;
  saltLoad.scale.set(1.25, 1, 1.1);
  saltLoad.position.set(0, 1.52, -1.24);
  chassisGroup.add(saltLoad);

  // Tail lights
  const tlGeo = track(new THREE.BoxGeometry(0.26, 0.18, 0.08));
  const tlL = new THREE.Mesh(tlGeo, tailLightMat);
  tlL.position.set(-0.7, 0.84, -1.98);
  const tlR = new THREE.Mesh(tlGeo, tailLightMat);
  tlR.position.set(0.7, 0.84, -1.98);
  chassisGroup.add(tlL, tlR);

  // 5. Roof Lightbar & Spinning Amber Beacon
  const beaconGroup = new THREE.Group();
  beaconGroup.position.set(0, 2.24, 0.18);
  const barBase = new THREE.Mesh(
    track(new THREE.BoxGeometry(1.15, 0.12, 0.34)),
    chassisDarkMat,
  );
  beaconGroup.add(barBase);
  const beaconDome = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.16, 0.2, 0.24, 14)),
    beaconMat,
  );
  beaconDome.position.y = 0.16;
  beaconGroup.add(beaconDome);
  chassisGroup.add(beaconGroup);

  // 6. Chrome Exhaust Stack
  const exhaustPipe = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.08, 0.09, 1.25, 10)),
    chromeMat,
  );
  exhaustPipe.position.set(-0.92, 1.65, -0.52);
  exhaustPipe.castShadow = true;
  chassisGroup.add(exhaustPipe);

  // 7. Four Chunky Winter Wheels with Hubcaps
  const wheelGeo = track(new THREE.CylinderGeometry(0.46, 0.46, 0.36, 18));
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = track(new THREE.CylinderGeometry(0.24, 0.24, 0.39, 12));
  hubGeo.rotateZ(Math.PI / 2);

  const frontWheels: THREE.Group[] = [];
  const allWheelMeshes: THREE.Mesh[] = [];

  const wheelCoords: { x: number; z: number; isFront: boolean }[] = [
    { x: -0.96, z: 1.05, isFront: true },
    { x: 0.96, z: 1.05, isFront: true },
    { x: -0.96, z: -1.18, isFront: false },
    { x: 0.96, z: -1.18, isFront: false },
  ];

  for (const wc of wheelCoords) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wc.x, 0.46, wc.z);

    const tireMesh = new THREE.Mesh(wheelGeo, rubberMat);
    tireMesh.castShadow = true;
    const hubMesh = new THREE.Mesh(hubGeo, chromeMat);
    tireMesh.add(hubMesh);

    steerPivot.add(tireMesh);
    root.add(steerPivot);

    allWheelMeshes.push(tireMesh);
    if (wc.isFront) frontWheels.push(steerPivot);
  }

  // 8. Articulated Curved Front Snowplow Blade
  const bladeGroup = new THREE.Group();
  bladeGroup.position.set(0, 0.14, 2.08);
  root.add(bladeGroup);

  // Hydraulic push arms connecting chassis to blade
  const armGeo = track(new THREE.BoxGeometry(0.16, 0.16, 0.75));
  const armL = new THREE.Mesh(armGeo, chassisDarkMat);
  armL.position.set(-0.52, 0.38, -0.32);
  const armR = new THREE.Mesh(armGeo, chassisDarkMat);
  armR.position.set(0.52, 0.38, -0.32);
  bladeGroup.add(armL, armR);

  // Curved C-profile Extruded Steel Blade (base width = 2.8m at level 1)
  const bladeCurve = new THREE.Shape();
  bladeCurve.moveTo(0, 0);
  bladeCurve.lineTo(0.22, 0);
  bladeCurve.quadraticCurveTo(0.42, 0.45, 0.14, 0.94);
  bladeCurve.lineTo(-0.04, 0.88);
  bladeCurve.quadraticCurveTo(0.22, 0.45, 0, 0);

  const bladeWidthBase = 2.8;
  const bladeGeo = track(
    new THREE.ExtrudeGeometry(bladeCurve, {
      depth: bladeWidthBase,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    }),
  );
  bladeGeo.rotateY(Math.PI / 2);
  bladeGeo.translate(-bladeWidthBase * 0.5, 0, 0);

  const bladeScalerGroup = new THREE.Group();
  bladeGroup.add(bladeScalerGroup);

  const bladeMesh = new THREE.Mesh(bladeGeo, bladeYellowMat);
  bladeMesh.castShadow = true;
  bladeMesh.receiveShadow = true;
  bladeScalerGroup.add(bladeMesh);

  // Rubber bottom scraper strip
  const scraper = new THREE.Mesh(
    track(new THREE.BoxGeometry(bladeWidthBase + 0.06, 0.12, 0.14)),
    rubberMat,
  );
  scraper.position.set(0, 0.04, 0.12);
  bladeScalerGroup.add(scraper);

  // Orange safety guide flags on blade tips
  const flagPoleGeo = track(new THREE.CylinderGeometry(0.03, 0.03, 0.65, 6));
  const flagTipMat = track(
    new THREE.MeshStandardMaterial({ color: 0xff5722, emissive: 0xff3d00, emissiveIntensity: 0.6 }),
  );
  const flagL = new THREE.Mesh(flagPoleGeo, flagTipMat);
  flagL.position.set(-bladeWidthBase * 0.5 + 0.05, 1.1, 0.14);
  const flagR = new THREE.Mesh(flagPoleGeo, flagTipMat);
  flagR.position.set(bladeWidthBase * 0.5 - 0.05, 1.1, 0.14);
  bladeScalerGroup.add(flagL, flagR);

  let beaconAngle = 0;

  const setPaint = (paintId: PaintId) => {
    const opt = PAINT_OPTIONS.find((p) => p.id === paintId) ?? PAINT_OPTIONS[0];
    paintMat.color.set(opt.hex);
    accentStripeMat.color.set(opt.accentHex);
  };

  const setBladeLevel = (level: number) => {
    // 2.8m base -> up to 5.0m wide at Lv 5
    const widthScale = (2.8 + (level - 1) * 0.55) / bladeWidthBase;
    bladeScalerGroup.scale.set(widthScale, 1 + (level - 1) * 0.04, 1);
  };

  const updateVisuals = (
    dt: number,
    speed: number,
    steerInput: number,
    isDrifting: boolean,
    isPlowing: boolean,
    isTurbo: boolean,
  ) => {
    // Spin wheels proportionally to forward velocity
    const wheelSpin = (speed / 0.46) * dt;
    for (const w of allWheelMeshes) {
      w.rotation.x += wheelSpin;
    }

    // Steer front wheels smoothly
    const targetSteerAngle = steerInput * 0.46;
    for (const fw of frontWheels) {
      fw.rotation.y = THREE.MathUtils.damp(fw.rotation.y, targetSteerAngle, 14, dt);
    }

    // Body roll & pitch for weight & momentum
    const targetRoll = -steerInput * Math.min(1, Math.abs(speed) / 14) * (isDrifting ? 0.13 : 0.07);
    const targetPitch = (isTurbo ? -0.055 : 0) + (isPlowing ? 0.025 : 0);
    chassisGroup.rotation.z = THREE.MathUtils.damp(chassisGroup.rotation.z, targetRoll, 10, dt);
    chassisGroup.rotation.x = THREE.MathUtils.damp(chassisGroup.rotation.x, targetPitch, 8, dt);

    // Subtle plow blade vibration & angle during turns/plowing
    const targetBladeYaw = steerInput * -0.14;
    bladeGroup.rotation.y = THREE.MathUtils.damp(bladeGroup.rotation.y, targetBladeYaw, 10, dt);
    const bladeBob = isPlowing ? Math.sin(performance.now() * 0.045) * 0.018 : 0;
    bladeGroup.position.y = 0.14 + bladeBob;

    // Spin & pulse warning beacon on roof
    beaconAngle += dt * (isPlowing || isTurbo ? 9 : 4);
    beaconGroup.rotation.y = beaconAngle;
    beaconMat.emissiveIntensity = 1.6 + Math.sin(beaconAngle * 2) * 0.9;
  };

  return {
    root,
    chassisGroup,
    bladeGroup,
    beaconGroup,
    frontWheels,
    allWheelMeshes,
    exhaustOriginLocal: new THREE.Vector3(-0.92, 2.3, -0.52),
    setPaint,
    setBladeLevel,
    updateVisuals,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
