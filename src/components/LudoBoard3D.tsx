import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GameState, getBoardGeometry, getAbsoluteTrackTile } from '../../shared/ludoEngine.js';
import { PawnModelStyle, GameTheme } from './GameSidebar';

interface LudoBoard3DProps {
  gameState: GameState;
  canInteract: boolean;
  isRollingAnim: boolean;
  onSelectToken: (tokenIndex: number) => void;
  onRollDice?: () => void;
  pawnStyle: PawnModelStyle;
  gameTheme: GameTheme;
  boardRotationDeg: number;
}

const THEME_CONFIGS: Record<
  GameTheme,
  {
    bg: number;
    frame: number;
    trim: number;
    deck: number;
    tile: number;
    podium: number;
    centerRing: number;
    centerRingEmissive?: number;
  }
> = {
  normal: {
    bg: 0x0e131d,
    frame: 0x020100,
    trim: 0xd4af37,
    deck: 0x262c33,
    tile: 0xf6f8f9,
    podium: 0x1e293b,
    centerRing: 0xd4af37,
  },
  spiderman: {
    bg: 0x0b1228,
    frame: 0x991b1b,
    trim: 0x1d4ed8,
    deck: 0x16203a,
    tile: 0xf8fafc,
    podium: 0x1e3a8a,
    centerRing: 0xef4444,
  },
  batman: {
    bg: 0x07080c,
    frame: 0x111318,
    trim: 0xfacc15,
    deck: 0x1c1f26,
    tile: 0xcbd5e1,
    podium: 0x0f172a,
    centerRing: 0xfacc15,
    centerRingEmissive: 0xca8a04,
  },
  ironman: {
    bg: 0x16080b,
    frame: 0x7f1d1d,
    trim: 0xf59e0b,
    deck: 0x26171a,
    tile: 0xfef3c7,
    podium: 0x450a0a,
    centerRing: 0x38bdf8,
    centerRingEmissive: 0x0ea5e9,
  },
};

function createLiquidGlassPawnMaterial(color: THREE.Color): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.12,
    metalness: 0.1,
    ior: 1.54,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
    envMapIntensity: 1.4,
  });
}

function createLiquidGlassTrimMaterial(colorHex: number): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.16,
    metalness: 0.88,
    clearcoat: 0.9,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.4,
  });
}

function createLiquidGlassTileMaterial(color: THREE.ColorRepresentation, isNeutral = false): THREE.MeshPhysicalMaterial {
  const c = new THREE.Color(color);
  return new THREE.MeshPhysicalMaterial({
    color: c,
    roughness: isNeutral ? 0.18 : 0.14,
    metalness: isNeutral ? 0.05 : 0.08,
    ior: 1.5,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 0.95,
    envMapIntensity: isNeutral ? 1.05 : 1.25,
  });
}

function createDarkLiquidGlassEnvMap(renderer: THREE.WebGLRenderer): {
  envRT: THREE.WebGLRenderTarget;
  pmremGenerator: THREE.PMREMGenerator;
} {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1e293b);

  const addLightStrip = (
    color: number,
    intensity: number,
    pos: [number, number, number],
    size: [number, number, number],
    lookAtZero = true
  ) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.position.set(...pos);
    if (lookAtZero) mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  // Balanced studio softboxes for bright, crisp optical glass reflections
  addLightStrip(0xffffff, 4.6, [0, 14, 4], [16, 0.4, 3.6]);
  addLightStrip(0xf1f5f9, 3.0, [-10, 11, -8], [12, 0.4, 2.8]);
  addLightStrip(0xe0f2fe, 2.2, [12, 8, -6], [8, 0.35, 2.2]);
  addLightStrip(0xf5d0fe, 1.6, [-12, 7, 8], [8, 0.35, 2.2]);

  const envRT = pmremGenerator.fromScene(envScene, 0.02);
  return { envRT, pmremGenerator };
}

interface TokenMeshEntry {
  group: THREE.Group;
  pawnVisual: THREE.Group;
  ring: THREE.Mesh;
  playerIndex: number;
  tokenIndex: number;
  lastStep: number;
  currentPos: THREE.Vector3;
  animStartPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  waypoints: THREE.Vector3[];
  animProgress: number;
  hopHeight: number;
  stepSpeed: number;
}

const DICE_FACE_ROTATIONS: Record<number, [number, number, number]> = {
  1: [0, 0, 0],
  2: [-Math.PI / 2, 0, 0],
  3: [0, 0, -Math.PI / 2],
  4: [0, 0, Math.PI / 2],
  5: [Math.PI / 2, 0, 0],
  6: [Math.PI, 0, 0],
};

function createDiceMesh(): THREE.Group {
  const group = new THREE.Group();
  const geo = new RoundedBoxGeometry(0.95, 0.95, 0.95, 4, 0.14);
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.16,
    metalness: 0.02,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
  });
  const cube = new THREE.Mesh(geo, mat);
  cube.castShadow = true;
  cube.receiveShadow = true;
  group.add(cube);

  const pipGeo = new THREE.SphereGeometry(0.085, 16, 12);
  const blackPipMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 });
  const redPipMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.3 });

  const addPips = (normal: [number, number, number], coords: Array<[number, number]>, isRed = false) => {
    const [nx, ny, nz] = normal;
    const pipMat = isRed ? redPipMat : blackPipMat;
    coords.forEach(([u, v]) => {
      const pip = new THREE.Mesh(pipGeo, pipMat);
      pip.scale.set(1, 0.45, 1);
      if (ny !== 0) {
        pip.position.set(u * 0.25, ny * 0.465, v * 0.25);
      } else if (nz !== 0) {
        pip.position.set(u * 0.25, v * 0.25, nz * 0.465);
        pip.rotation.x = Math.PI / 2;
      } else {
        pip.position.set(nx * 0.465, v * 0.25, u * 0.25);
        pip.rotation.z = Math.PI / 2;
      }
      group.add(pip);
    });
  };

  addPips([0, 1, 0], [[0, 0]], true);
  addPips([0, -1, 0], [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]);
  addPips([0, 0, 1], [[-1, -1], [1, 1]]);
  addPips([0, 0, -1], [[-1, -1], [-1, 1], [0, 0], [1, -1], [1, 1]]);
  addPips([-1, 0, 0], [[-1, -1], [0, 0], [1, 1]]);
  addPips([1, 0, 0], [[-1, -1], [-1, 1], [1, -1], [1, 1]]);

  return group;
}

function createSpiderMaskTexture(baseHex = '#dc2626'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 5;
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 48; y < 512; y += 72) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSpiderEyeMesh(side: -1 | 1, mat: THREE.Material, scale = 1): THREE.Mesh {
  const shape = new THREE.Shape();
  // Classic Ditko/MCU swept almond Spider-Man lens
  shape.moveTo(0, -0.02);
  shape.quadraticCurveTo(0.055 * side, 0.01, 0.095 * side, 0.065);
  shape.quadraticCurveTo(0.045 * side, 0.045, 0.015 * side, -0.035);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.setScalar(scale);
  return mesh;
}

function buildPawnVisual(
  style: PawnModelStyle,
  pawnMat: THREE.MeshStandardMaterial,
  brassMat: THREE.Material,
  playerIndex: number,
  tokenIndex: number,
  theme: GameTheme = 'normal'
): THREE.Group {
  const visual = new THREE.Group();
  const tagMesh = (m: THREE.Object3D) => {
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData = { playerIndex, tokenIndex };
    visual.add(m);
  };

  const addThemeAccent = () => {
    const playerHex = `#${pawnMat.color.getHexString()}`;

    if (theme === 'spiderman') {
      // Spider-Man: player-colored webbed headcover + iconic black-rimmed white almond eyes + suit collar
      const maskMat = new THREE.MeshStandardMaterial({
        map: createSpiderMaskTexture(playerHex),
        roughness: 0.36,
        metalness: 0.08,
      });
      const headcover = new THREE.Mesh(new THREE.SphereGeometry(0.228, 22, 16), maskMat);
      headcover.position.y = 0.72;
      tagMesh(headcover);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.032, 8, 20), brassMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = 0.5;
      tagMesh(collar);

      const blackMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.35 });
      const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

      ([-1, 1] as const).forEach((side) => {
        const rim = createSpiderEyeMesh(side, blackMat, 1.28);
        rim.position.set(side * 0.02, 0.71, 0.21);
        rim.rotation.y = side * 0.22;
        tagMesh(rim);

        const lens = createSpiderEyeMesh(side, whiteMat, 1.0);
        lens.position.set(side * 0.026, 0.715, 0.222);
        lens.rotation.y = side * 0.22;
        tagMesh(lens);
      });

      const spiderCore = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), blackMat);
      spiderCore.scale.set(0.8, 1.3, 0.6);
      spiderCore.position.set(0, 0.36, 0.145);
      tagMesh(spiderCore);
    } else if (theme === 'batman') {
      // Batman: matte black cowl helmet with swept-back ears + dark cape + Bat-Gold belt + player-colored suit
      const cowlMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.48, metalness: 0.25 });
      const batGold = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.28, metalness: 0.75 });

      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 22, 16), cowlMat);
      helmet.position.y = 0.72;
      tagMesh(helmet);

      const neckCowl = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.16, 16), cowlMat);
      neckCowl.position.y = 0.54;
      tagMesh(neckCowl);

      const earGeo = new THREE.ConeGeometry(0.052, 0.26, 4);
      ([-1, 1] as const).forEach((side) => {
        const ear = new THREE.Mesh(earGeo, cowlMat);
        ear.position.set(side * 0.125, 0.96, -0.03);
        ear.rotation.z = -side * 0.16;
        ear.rotation.x = -0.18;
        tagMesh(ear);
      });

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.08), cowlMat);
      brow.position.set(0, 0.77, 0.19);
      tagMesh(brow);

      ([-1, 1] as const).forEach((side) => {
        const eye = new THREE.Mesh(
          new THREE.BoxGeometry(0.065, 0.024, 0.03),
          new THREE.MeshBasicMaterial({ color: 0xfef9c3 })
        );
        eye.position.set(side * 0.068, 0.73, 0.215);
        eye.rotation.z = side * 0.18;
        tagMesh(eye);
      });

      const belt = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.034, 8, 20), batGold);
      belt.rotation.x = Math.PI / 2;
      belt.position.y = 0.32;
      tagMesh(belt);

      const cape = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.3, 0.44, 14, 1, false, Math.PI * 0.62, Math.PI * 0.76),
        cowlMat
      );
      cape.position.set(0, 0.34, -0.05);
      tagMesh(cape);
    } else if (theme === 'ironman') {
      // Iron Man Mark 85: player-colored helmet & armored chest suit + gold faceplate & pauldrons + cyan Arc Reactor
      const goldArmor = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.85 });
      const cyanGlow = new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.15,
        roughness: 0.12,
      });

      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 22, 16), pawnMat);
      helmet.position.y = 0.72;
      tagMesh(helmet);

      const faceplate = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.19, 0.075), goldArmor);
      faceplate.position.set(0, 0.71, 0.185);
      tagMesh(faceplate);

      ([-1, 1] as const).forEach((side) => {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.022, 0.03), cyanGlow);
        eye.position.set(side * 0.052, 0.74, 0.218);
        eye.rotation.z = side * 0.12;
        tagMesh(eye);
      });

      const chestPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.26, 12), pawnMat);
      chestPlate.position.y = 0.42;
      tagMesh(chestPlate);

      const goldCollar = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 8, 20), goldArmor);
      goldCollar.rotation.x = Math.PI / 2;
      goldCollar.position.y = 0.54;
      tagMesh(goldCollar);

      ([-1, 1] as const).forEach((side) => {
        const pad = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), goldArmor);
        pad.scale.set(1.15, 0.72, 1.05);
        pad.position.set(side * 0.185, 0.5, 0);
        tagMesh(pad);
      });

      const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.035, 3), goldArmor);
      bezel.rotation.x = Math.PI / 2;
      bezel.rotation.y = Math.PI;
      bezel.position.set(0, 0.43, 0.185);
      tagMesh(bezel);

      const arc = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.045, 3), cyanGlow);
      arc.rotation.x = Math.PI / 2;
      arc.rotation.y = Math.PI;
      arc.position.set(0, 0.43, 0.192);
      tagMesh(arc);
    }
  };

  if (style === 'crown') {
    // King Crown on the Pawn Head
    const pawnPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.32, 0.0),
      new THREE.Vector2(0.32, 0.07),
      new THREE.Vector2(0.25, 0.14),
      new THREE.Vector2(0.14, 0.24),
      new THREE.Vector2(0.11, 0.45),
      new THREE.Vector2(0.17, 0.51),
      new THREE.Vector2(0.12, 0.56),
      new THREE.Vector2(0.2, 0.68),
      new THREE.Vector2(0.17, 0.78),
      new THREE.Vector2(0.0, 0.8),
    ];
    tagMesh(new THREE.Mesh(new THREE.LatheGeometry(pawnPts, 48), pawnMat));

    const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 10, 24), brassMat);
    crownBand.rotation.x = Math.PI / 2;
    crownBand.position.y = 0.78;
    tagMesh(crownBand);

    const crownRim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.155, 0.12, 16), brassMat);
    crownRim.position.y = 0.85;
    tagMesh(crownRim);

    const spikeGeo = new THREE.ConeGeometry(0.045, 0.15, 6);
    const tipGeo = new THREE.SphereGeometry(0.028, 10, 8);
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5;
      const r = 0.165;
      const spike = new THREE.Mesh(spikeGeo, brassMat);
      spike.position.set(Math.cos(a) * r, 0.96, Math.sin(a) * r);
      spike.rotation.z = -Math.cos(a) * 0.15;
      spike.rotation.x = Math.sin(a) * 0.15;
      tagMesh(spike);

      const tip = new THREE.Mesh(tipGeo, pawnMat);
      tip.position.set(Math.cos(a) * (r + 0.012), 1.04, Math.sin(a) * (r + 0.012));
      tagMesh(tip);
    }

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), pawnMat);
    cap.scale.set(1, 0.75, 1);
    cap.position.y = 0.9;
    tagMesh(cap);

    const centerOrb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), brassMat);
    centerOrb.position.y = 1.02;
    tagMesh(centerOrb);

    addThemeAccent();
    return visual;
  }

  if (style === 'crystal') {
    const bodyPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.31, 0.0),
      new THREE.Vector2(0.31, 0.07),
      new THREE.Vector2(0.24, 0.14),
      new THREE.Vector2(0.14, 0.26),
      new THREE.Vector2(0.11, 0.5),
      new THREE.Vector2(0.19, 0.58),
      new THREE.Vector2(0.0, 0.6),
    ];
    tagMesh(new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 48), pawnMat));

    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 10, 20), brassMat);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.y = 0.6;
    tagMesh(bezel);

    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), pawnMat);
    gem.scale.set(0.95, 1.35, 0.95);
    gem.position.y = 0.82;
    tagMesh(gem);

    addThemeAccent();
    return visual;
  }

  if (style === 'totem') {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.54), pawnMat);
    plinth.position.y = 0.07;
    tagMesh(plinth);

    const lowerBody = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.24, 8), pawnMat);
    lowerBody.position.y = 0.26;
    tagMesh(lowerBody);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.07, 0.42), brassMat);
    belt.position.y = 0.4;
    tagMesh(belt);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.26, 0.34), pawnMat);
    chest.position.y = 0.56;
    tagMesh(chest);

    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.14), pawnMat);
    wingL.position.set(-0.24, 0.58, 0);
    wingL.rotation.z = 0.22;
    tagMesh(wingL);

    const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.14), pawnMat);
    wingR.position.set(0.24, 0.58, 0);
    wingR.rotation.z = -0.22;
    tagMesh(wingR);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.3), pawnMat);
    head.position.y = 0.81;
    tagMesh(head);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.34), brassMat);
    brow.position.y = 0.94;
    tagMesh(brow);

    addThemeAccent();
    return visual;
  }

  const points = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.32, 0.0),
    new THREE.Vector2(0.32, 0.07),
    new THREE.Vector2(0.26, 0.14),
    new THREE.Vector2(0.15, 0.24),
    new THREE.Vector2(0.11, 0.48),
    new THREE.Vector2(0.18, 0.54),
    new THREE.Vector2(0.12, 0.59),
    new THREE.Vector2(0.21, 0.72),
    new THREE.Vector2(0.19, 0.84),
    new THREE.Vector2(0.09, 0.92),
    new THREE.Vector2(0.0, 0.94),
  ];
  tagMesh(new THREE.Mesh(new THREE.LatheGeometry(points, 48), pawnMat));
  addThemeAccent();
  return visual;
}

function createNameplateMesh(name: string, colorHex: string, worldWidth: number): THREE.Mesh {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 1024, 192);

  // Optical Liquid Glass dark capsule gradient
  const glassGrad = ctx.createLinearGradient(0, 12, 0, 180);
  glassGrad.addColorStop(0, 'rgba(38, 44, 51, 0.94)');
  glassGrad.addColorStop(0.35, 'rgba(18, 22, 28, 0.96)');
  glassGrad.addColorStop(1, 'rgba(2, 1, 0, 0.98)');
  ctx.fillStyle = glassGrad;
  ctx.beginPath();
  ctx.roundRect(8, 12, 1008, 168, 32);
  ctx.fill();

  // Stroke outer capsule with player color
  ctx.lineWidth = 8;
  ctx.strokeStyle = colorHex;
  ctx.stroke();

  // Top specular rim highlight (no stroke)
  const topHighlight = ctx.createLinearGradient(0, 16, 0, 52);
  topHighlight.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
  topHighlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topHighlight;
  ctx.beginPath();
  ctx.roundRect(14, 16, 996, 36, [26, 26, 8, 8]);
  ctx.fill();

  const label = name.length > 16 ? name.slice(0, 15) + '…' : name;
  ctx.font = 'bold 72px Inter, system-ui, -apple-system, sans-serif';
  const textWidth = ctx.measureText(label).width;
  const totalWidth = 48 + 26 + textWidth;
  const startX = Math.max(54, (1024 - totalWidth) / 2);

  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.arc(startX + 24, 96, 20, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#f6f8f9';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(label, startX + 68, 98);

  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 16;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const worldHeight = worldWidth * (192 / 1024);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(worldWidth, worldHeight), mat);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function createThemeDeckTexture(theme: GameTheme): THREE.CanvasTexture | null {
  if (theme === 'normal') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(2, 2);
  const cx = 512;
  const cy = 512;

  if (theme === 'spiderman') {
    const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 540);
    grad.addColorStop(0, '#1e3a8a');
    grad.addColorStop(0.55, '#131d3b');
    grad.addColorStop(1, '#2b0b12');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 1024);

    // Concentric curved spider-web strands
    ctx.strokeStyle = 'rgba(147, 197, 253, 0.34)';
    ctx.lineWidth = 3;
    const spokes = 16;
    for (let i = 0; i < spokes; i++) {
      const a = (i * 2 * Math.PI) / spokes;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * 560, cy + Math.sin(a) * 560);
      ctx.stroke();
    }
    for (let r = 80; r <= 500; r += 65) {
      for (let i = 0; i < spokes; i++) {
        const a1 = (i * 2 * Math.PI) / spokes;
        const a2 = ((i + 1) * 2 * Math.PI) / spokes;
        const midA = (a1 + a2) / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
        ctx.quadraticCurveTo(
          cx + Math.cos(midA) * (r * 0.88),
          cy + Math.sin(midA) * (r * 0.88),
          cx + Math.cos(a2) * r,
          cy + Math.sin(a2) * r
        );
        ctx.stroke();
      }
    }
  } else if (theme === 'batman') {
    const grad = ctx.createRadialGradient(cx, cy, 30, cx, cy, 520);
    grad.addColorStop(0, '#2b2a18');
    grad.addColorStop(0.4, '#1b1f27');
    grad.addColorStop(1, '#0d0f14');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 1024);

    // Gotham tactical armor grid + diagonal bevels
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.16)';
    ctx.lineWidth = 2;
    for (let p = 64; p < 1024; p += 64) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 1024);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(1024, p);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 240, 0, Math.PI * 2);
    ctx.stroke();
  } else if (theme === 'ironman') {
    const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 540);
    grad.addColorStop(0, '#164e63');
    grad.addColorStop(0.32, '#3b1016');
    grad.addColorStop(1, '#1c0a0d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 1024);

    // Stark Industries gold circuit rings & hex-tech radial traces
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.32)';
    ctx.lineWidth = 3;
    [160, 290, 420].forEach((r) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 110, cy + Math.sin(a) * 110);
      ctx.lineTo(cx + Math.cos(a) * 480, cy + Math.sin(a) * 480);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createThemeCenterEmblem(theme: GameTheme): THREE.Group | null {
  if (theme === 'normal') return null;
  const g = new THREE.Group();

  if (theme === 'spiderman') {
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.35 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), blackMat);
    body.scale.set(0.75, 0.3, 1.35);
    g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), blackMat);
    head.position.set(0, 0, -0.26);
    head.scale.set(1, 0.4, 1);
    g.add(head);
    for (let side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.045), blackMat);
        const angle = (i - 1.5) * 0.35;
        leg.position.set(side * 0.32, 0.01, (i - 1.5) * 0.14);
        leg.rotation.y = side * angle;
        g.add(leg);
      }
    }
  } else if (theme === 'batman') {
    // Glowing Bat-Signal disc + 3D Bat-Wing silhouette
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.74, 0.74, 0.03, 32),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.45 })
    );
    g.add(disc);

    const batShape = new THREE.Shape();
    batShape.moveTo(0, -0.22);
    batShape.lineTo(0.12, -0.1);
    batShape.lineTo(0.52, -0.18);
    batShape.lineTo(0.36, 0.04);
    batShape.lineTo(0.58, 0.2);
    batShape.lineTo(0.2, 0.14);
    batShape.lineTo(0.08, 0.28);
    batShape.lineTo(0.03, 0.16);
    batShape.lineTo(-0.03, 0.16);
    batShape.lineTo(-0.08, 0.28);
    batShape.lineTo(-0.2, 0.14);
    batShape.lineTo(-0.58, 0.2);
    batShape.lineTo(-0.36, 0.04);
    batShape.lineTo(-0.52, -0.18);
    batShape.lineTo(-0.12, -0.1);
    batShape.closePath();

    const batMesh = new THREE.Mesh(
      new THREE.ExtrudeGeometry(batShape, { depth: 0.04, bevelEnabled: false }),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.35 })
    );
    batMesh.rotation.x = -Math.PI / 2;
    batMesh.position.y = 0.02;
    g.add(batMesh);
  } else if (theme === 'ironman') {
    // Multi-ring Stark Arc Reactor in center podium
    const cyan = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.95,
    });
    const gold = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.25, metalness: 0.85 });
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 24), cyan);
    g.add(core);
    for (let i = 0; i < 10; i++) {
      const a = (i * 2 * Math.PI) / 10;
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.18), gold);
      coil.position.set(Math.cos(a) * 0.52, 0.01, Math.sin(a) * 0.52);
      coil.rotation.y = -a;
      g.add(coil);
    }
  }
  return g;
}

function createStarMesh(color = 0xd97706): THREE.Mesh {
  const shape = new THREE.Shape();
  const outer = 0.26;
  const inner = 0.11;
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.18,
    metalness: 0.72,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    emissive: color,
    emissiveIntensity: 0.16,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

export const LudoBoard3D: React.FC<LudoBoard3DProps> = ({
  gameState,
  canInteract,
  isRollingAnim,
  onSelectToken,
  onRollDice,
  pawnStyle,
  gameTheme,
  boardRotationDeg,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const worldPivotRef = useRef<THREE.Group | null>(null);
  const targetRotYRef = useRef<number>(0);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const tokensRef = useRef<TokenMeshEntry[]>([]);
  const nameplateHalosRef = useRef<Array<{ mesh: THREE.Mesh; playerIndex: number }>>([]);
  const diceRef = useRef<THREE.Group | null>(null);
  const rollAnimRef = useRef<{ active: boolean; elapsed: number; targetValue: number }>({
    active: false,
    elapsed: 0,
    targetValue: 1,
  });
  const lastDiceValueRef = useRef<number>(1);
  const propsRef = useRef({ gameState, canInteract, onSelectToken, onRollDice });
  propsRef.current = { gameState, canInteract, onSelectToken, onRollDice };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const armCount = gameState.armCount;
    const geometry = getBoardGeometry(armCount);
    const themeCfg = THEME_CONFIGS[gameTheme];

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(themeCfg.bg);
    sceneRef.current = scene;

    const getFittedDistance = (w: number, h: number) => {
      const aspect = w / Math.max(1, h);
      const vFov = (24 * Math.PI) / 180 / 2;
      const hFov = Math.atan(Math.tan(vFov) * aspect);
      const boardHalfSpan = armCount <= 4 ? 10.2 : geometry.boardRadius + 2.0;
      const padding = aspect < 1 ? 1.08 : 1.06;
      const distV = (boardHalfSpan * padding) / Math.tan(vFov);
      const distH = (boardHalfSpan * padding) / Math.tan(hFov);
      return Math.max(distV, distH);
    };

    // Full-screen scalable Semi-3D (2.5D) camera
    const camera = new THREE.PerspectiveCamera(
      24,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      260
    );
    const camDist = getFittedDistance(container.clientWidth, container.clientHeight);
    camera.position.set(0, camDist * 0.92, camDist * 0.38);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 2), 3));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 16);
    const { envRT, pmremGenerator } = createDarkLiquidGlassEnvMap(renderer);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.05;

    // Balanced Semi-3D Studio Lighting (bright, crisp contrast + specular highlights)
    const ambient = new THREE.AmbientLight(0xffffff, 0.36);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0x334155, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.7);
    keyLight.position.set(8, 26, 10);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(4096, 4096);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 60;
    const shadowBound = armCount <= 4 ? 12 : 14;
    keyLight.shadow.camera.left = -shadowBound;
    keyLight.shadow.camera.right = shadowBound;
    keyLight.shadow.camera.top = shadowBound;
    keyLight.shadow.camera.bottom = -shadowBound;
    keyLight.shadow.bias = -0.00015;
    keyLight.shadow.normalBias = 0.015;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe0e7ff, 0.78);
    fillLight.position.set(-12, 16, -10);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.55);
    rimLight.position.set(-6, 10, -14);
    scene.add(rimLight);

    // Semi-3D Controls: locked full-screen size (no zoom, rotate, or pan via fingers or scroll)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enableRotate = false;
    controls.enableZoom = false;
    controls.enablePan = false;
    controlsRef.current = controls;

    const tableGeo = new THREE.CylinderGeometry(30, 30, 0.4, 64);
    const tableMat = new THREE.MeshStandardMaterial({ color: themeCfg.bg, roughness: 0.75, metalness: 0.12 });
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.position.y = -0.55;
    table.receiveShadow = true;
    scene.add(table);

    const worldPivot = new THREE.Group();
    worldPivot.rotation.y = targetRotYRef.current;
    scene.add(worldPivot);
    worldPivotRef.current = worldPivot;

    // Semi-3D Optical Liquid Glass Board Slab themed to Normal / Spider-Man / Batman / Iron Man
    const boardGroup = new THREE.Group();
    const frameMat = new THREE.MeshPhysicalMaterial({
      color: themeCfg.frame,
      roughness: 0.16,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.15,
    });
    const brassMat = createLiquidGlassTrimMaterial(themeCfg.trim);
    const deckTex = createThemeDeckTexture(gameTheme);
    if (deckTex) {
      deckTex.anisotropy = maxAnisotropy;
      deckTex.colorSpace = THREE.SRGBColorSpace;
    }
    const deckMat = new THREE.MeshPhysicalMaterial({
      color: deckTex ? 0xffffff : themeCfg.deck,
      map: deckTex || undefined,
      roughness: 0.28,
      metalness: 0.1,
      clearcoat: 0.78,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.22,
    });
    const tileBaseMat = createLiquidGlassTileMaterial(themeCfg.tile, true);

    if (armCount <= 4) {
      const frame = new THREE.Mesh(new RoundedBoxGeometry(19.2, 0.28, 19.2, 4, 0.14), frameMat);
      frame.position.y = -0.14;
      frame.receiveShadow = true;
      frame.castShadow = true;
      boardGroup.add(frame);

      const trim = new THREE.Mesh(new RoundedBoxGeometry(18.1, 0.05, 18.1, 4, 0.04), brassMat);
      trim.position.y = -0.01;
      boardGroup.add(trim);

      const deck = new THREE.Mesh(new RoundedBoxGeometry(17.7, 0.06, 17.7, 4, 0.04), deckMat);
      deck.position.y = 0.0;
      deck.receiveShadow = true;
      boardGroup.add(deck);
    } else {
      const polyR = geometry.boardRadius + 1.5;
      const polyRotY = Math.PI / armCount;
      const frame = new THREE.Mesh(new THREE.CylinderGeometry(polyR, polyR + 0.25, 0.3, armCount), frameMat);
      frame.rotation.y = polyRotY;
      frame.position.y = -0.15;
      frame.receiveShadow = true;
      frame.castShadow = true;
      boardGroup.add(frame);

      const trim = new THREE.Mesh(new THREE.CylinderGeometry(polyR - 0.65, polyR - 0.6, 0.06, armCount), brassMat);
      trim.rotation.y = polyRotY;
      trim.position.y = -0.01;
      boardGroup.add(trim);

      const deck = new THREE.Mesh(new THREE.CylinderGeometry(polyR - 0.9, polyR - 0.9, 0.07, armCount), deckMat);
      deck.rotation.y = polyRotY;
      deck.position.y = 0.01;
      deck.receiveShadow = true;
      boardGroup.add(deck);
    }

    const tileSize = armCount <= 4 ? 0.86 : 0.63;
    const tilePlinthGeo = new RoundedBoxGeometry(tileSize * 1.06, 0.035, tileSize * 1.06, 3, 0.06);
    const tilePlinthMat = new THREE.MeshPhysicalMaterial({
      color: 0x090d14,
      roughness: 0.25,
      metalness: 0.35,
      clearcoat: 0.8,
      clearcoatRoughness: 0.1,
    });
    const tileGeo = new RoundedBoxGeometry(tileSize, 0.058, tileSize, 4, 0.075);

    if (armCount > 4) {
      const angleStep = (2 * Math.PI) / armCount;
      const innerRingR = 3.8 + (armCount - 5) * 0.46;
      const inlayMat = new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.6, metalness: 0.1 });
      const ringBed = new THREE.Mesh(
        new THREE.RingGeometry(innerRingR - 0.46, innerRingR + 0.46, 48),
        new THREE.MeshStandardMaterial({ color: 0x1a1f24, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide })
      );
      ringBed.rotation.x = -Math.PI / 2;
      ringBed.position.y = 0.056;
      ringBed.receiveShadow = true;
      boardGroup.add(ringBed);

      for (let k = 0; k < armCount; k++) {
        const theta = k * angleStep - Math.PI / 2;
        const armBed = new THREE.Mesh(new RoundedBoxGeometry(2.26, 0.04, 3.85, 2, 0.06), inlayMat);
        armBed.position.set(Math.cos(theta) * (innerRingR + 1.5), 0.045, Math.sin(theta) * (innerRingR + 1.5));
        armBed.rotation.y = -theta + Math.PI / 2;
        armBed.receiveShadow = true;
        boardGroup.add(armBed);
      }
    }

    geometry.track.forEach((pt, idx) => {
      let mat = tileBaseMat;
      const armOwner = gameState.players.find((p) => geometry.arms[p.armIndex].startTile === idx);
      if (armOwner) {
        mat = createLiquidGlassTileMaterial(armOwner.colorHex, false);
      }
      const tilePlinth = new THREE.Mesh(tilePlinthGeo, tilePlinthMat);
      tilePlinth.position.set(pt.x, 0.036, pt.z);
      const tile = new THREE.Mesh(tileGeo, mat);
      tile.position.set(pt.x, 0.066, pt.z);
      if (armCount > 4) {
        const angleStep = (2 * Math.PI) / armCount;
        const armIdx = Math.floor(idx / 13);
        const localIdx = idx % 13;
        const baseTheta = armIdx * angleStep - Math.PI / 2;
        const tileTheta =
          localIdx === 11
            ? baseTheta + angleStep * 0.4
            : localIdx === 12
              ? baseTheta + angleStep * 0.6
              : baseTheta;
        tile.rotation.y = -tileTheta + Math.PI / 2;
        tilePlinth.rotation.y = tile.rotation.y;
      }
      tile.receiveShadow = true;
      boardGroup.add(tilePlinth);
      boardGroup.add(tile);

      if (geometry.safeTiles.includes(idx)) {
        const isStartStop = geometry.arms.some((a) => a.startTile === idx);
        const star = createStarMesh(isStartStop ? 0xf8fafc : 0xd97706);
        star.position.set(pt.x, 0.105, pt.z);
        boardGroup.add(star);
      }
    });

    const creamPadMat = createLiquidGlassTileMaterial(0xf6f8f9, true);
    const neutralArmMat = createLiquidGlassTileMaterial(0x64748b, true);
    const createdHalos: Array<{ mesh: THREE.Mesh; playerIndex: number }> = [];

    geometry.arms.forEach((arm, armIdx) => {
      const playerIndex = gameState.players.findIndex((p) => p.armIndex === armIdx);
      const player = playerIndex >= 0 ? gameState.players[playerIndex] : undefined;
      const pMat = player
        ? createLiquidGlassTileMaterial(player.colorHex, false)
        : neutralArmMat;

      const yardWidth = armCount <= 4 ? 5.35 : 2.45;
      const yard = new THREE.Mesh(new RoundedBoxGeometry(yardWidth, 0.13, yardWidth, 4, 0.18), pMat);
      yard.position.set(arm.yardCenter.x, 0.08, arm.yardCenter.z);
      const angleStep = (2 * Math.PI) / armCount;
      const yardTheta = armIdx * angleStep - Math.PI / 2 + angleStep / 2;
      const yardRotY = armCount > 4 ? -yardTheta + Math.PI / 2 : 0;
      if (armCount > 4) yard.rotation.y = yardRotY;
      yard.receiveShadow = true;
      yard.castShadow = true;
      boardGroup.add(yard);

      const innerPadWidth = yardWidth * 0.76;
      const innerRim = new THREE.Mesh(
        new RoundedBoxGeometry(innerPadWidth + 0.14, 0.045, innerPadWidth + 0.14, 4, 0.15),
        brassMat
      );
      innerRim.position.set(arm.yardCenter.x, 0.132, arm.yardCenter.z);
      if (armCount > 4) innerRim.rotation.y = yardRotY;
      boardGroup.add(innerRim);

      const innerPad = new THREE.Mesh(
        new RoundedBoxGeometry(innerPadWidth, 0.055, innerPadWidth, 4, 0.14),
        creamPadMat
      );
      innerPad.position.set(arm.yardCenter.x, 0.138, arm.yardCenter.z);
      if (armCount > 4) innerPad.rotation.y = yardRotY;
      innerPad.receiveShadow = true;
      boardGroup.add(innerPad);

      const socketR = armCount <= 4 ? 0.41 : 0.3;
      arm.yardSlots.forEach((slot) => {
        const bezel = new THREE.Mesh(
          new THREE.CylinderGeometry(socketR + 0.045, socketR + 0.055, 0.022, 40),
          brassMat
        );
        bezel.position.set(slot.x, 0.166, slot.z);
        boardGroup.add(bezel);

        const socket = new THREE.Mesh(
          new THREE.CylinderGeometry(socketR, socketR + 0.012, 0.028, 40),
          pMat
        );
        socket.position.set(slot.x, 0.172, slot.z);
        socket.receiveShadow = true;
        boardGroup.add(socket);
      });

      if (player) {
        const nameplate = createNameplateMesh(player.name, player.colorHex, yardWidth);
        const haloMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(player.colorHex),
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const halo = new THREE.Mesh(
          new THREE.PlaneGeometry(yardWidth + 0.24, yardWidth * (144 / 768) + 0.22),
          haloMat
        );
        halo.rotation.x = -Math.PI / 2;

        if (armCount <= 4) {
          // Alternating 1 nameplate per side: Arm 0=Left, Arm 1=Top, Arm 2=Right, Arm 3=Bottom
          // Oriented outward/upright so text is never upside down or facing inward
          let nx = arm.yardCenter.x;
          let nz = arm.yardCenter.z;
          let nRotZ = 0;
          const offset = yardWidth / 2 + 0.56;
          if (armIdx === 0) {
            nx = arm.yardCenter.x - offset;
            nRotZ = Math.PI / 2;
          } else if (armIdx === 1) {
            nz = arm.yardCenter.z - offset;
            nRotZ = 0;
          } else if (armIdx === 2) {
            nx = arm.yardCenter.x + offset;
            nRotZ = -Math.PI / 2;
          } else {
            nz = arm.yardCenter.z + offset;
            nRotZ = 0;
          }
          nameplate.position.set(nx, 0.17, nz);
          nameplate.rotation.z = nRotZ;
          halo.position.set(nx, 0.155, nz);
          halo.rotation.z = nRotZ;
        } else {
          const innerRingR = 3.8 + (armCount - 5) * 0.46;
          const yardR = innerRingR + 3.0 + 0.25;
          const labelR = yardR + yardWidth / 2 + 0.48;
          const nx = Math.cos(yardTheta) * labelR;
          const nz = Math.sin(yardTheta) * labelR;
          let nRotZ = -yardTheta - Math.PI / 2;
          if (Math.sin(yardTheta) > 0.2) {
            nRotZ += Math.PI;
          }
          nameplate.position.set(nx, 0.17, nz);
          nameplate.rotation.z = nRotZ;
          halo.position.set(nx, 0.155, nz);
          halo.rotation.z = nRotZ;
        }
        boardGroup.add(halo);
        boardGroup.add(nameplate);
        createdHalos.push({ mesh: halo, playerIndex });
      }

      arm.homeColumn.forEach((pt) => {
        const tilePlinth = new THREE.Mesh(tilePlinthGeo, tilePlinthMat);
        tilePlinth.position.set(pt.x, 0.044, pt.z);
        const tile = new THREE.Mesh(tileGeo, pMat);
        tile.position.set(pt.x, 0.074, pt.z);
        if (armCount > 4) {
          const theta = armIdx * angleStep - Math.PI / 2;
          tile.rotation.y = -theta + Math.PI / 2;
          tilePlinth.rotation.y = tile.rotation.y;
        }
        tile.receiveShadow = true;
        boardGroup.add(tilePlinth);
        boardGroup.add(tile);
      });

      const goalMarker = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.14, 36), pMat);
      goalMarker.position.set(arm.homeGoal.x, 0.1, arm.homeGoal.z);
      goalMarker.receiveShadow = true;
      boardGroup.add(goalMarker);
    });

    const centerRadius = armCount <= 4 ? 1.55 : 2.1 + (armCount - 5) * 0.2;
    const podium = new THREE.Mesh(
      new THREE.CylinderGeometry(centerRadius, centerRadius * 1.06, 0.16, armCount),
      new THREE.MeshPhysicalMaterial({
        color: themeCfg.podium,
        roughness: 0.18,
        metalness: 0.4,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.2,
      })
    );
    podium.rotation.y = Math.PI / armCount;
    podium.position.y = 0.08;
    podium.receiveShadow = true;
    boardGroup.add(podium);

    const centerRingMat = new THREE.MeshPhysicalMaterial({
      color: themeCfg.centerRing,
      emissive: themeCfg.centerRingEmissive || 0x000000,
      emissiveIntensity: themeCfg.centerRingEmissive ? 0.65 : 0,
      roughness: 0.18,
      metalness: 0.78,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.35,
    });
    const centerRing = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.055, 20, 48), centerRingMat);
    centerRing.rotation.x = Math.PI / 2;
    centerRing.position.y = 0.165;
    boardGroup.add(centerRing);

    const emblem = createThemeCenterEmblem(gameTheme);
    if (emblem) {
      emblem.position.y = 0.17;
      boardGroup.add(emblem);
    }

    worldPivot.add(boardGroup);

    const dice = createDiceMesh();
    dice.position.set(0, 0.65, 0);
    worldPivot.add(dice);
    diceRef.current = dice;

    const ringGeo = new THREE.RingGeometry(0.36, 0.48, 28);
    const createdTokens: TokenMeshEntry[] = [];

    gameState.players.forEach((p, pIdx) => {
      const pColor = new THREE.Color(p.colorHex);
      const pawnMat = createLiquidGlassPawnMaterial(pColor);

      for (let tIdx = 0; tIdx < 4; tIdx++) {
        const tokenGroup = new THREE.Group();
        const pawnVisual = buildPawnVisual(pawnStyle, pawnMat, brassMat, pIdx, tIdx, gameTheme);
        // Compact 2.5D Semi-3D proportions
        pawnVisual.scale.set(1, 0.82, 1);
        tokenGroup.add(pawnVisual);

        const baseTrim = new THREE.Mesh(
          new THREE.TorusGeometry(0.28, 0.035, 16, 40),
          brassMat
        );
        baseTrim.rotation.x = Math.PI / 2;
        baseTrim.position.y = 0.05;
        tokenGroup.add(baseTrim);

        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.0,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.03;
        tokenGroup.add(ring);

        const step = p.tokens[tIdx];
        const arm = geometry.arms[p.armIndex];
        let initPos: THREE.Vector3;
        if (step === -1) {
          const s = arm.yardSlots[tIdx];
          initPos = new THREE.Vector3(s.x, 0.186, s.z);
        } else if (step === geometry.maxRelativeStep) {
          initPos = new THREE.Vector3(arm.homeGoal.x, 0.17, arm.homeGoal.z);
        } else if (step >= geometry.enterHomeStep) {
          const pt = arm.homeColumn[step - geometry.enterHomeStep] || arm.homeGoal;
          initPos = new THREE.Vector3(pt.x, 0.12, pt.z);
        } else {
          const absTile = getAbsoluteTrackTile(p, step, geometry);
          const pt = absTile !== null ? geometry.track[absTile] : arm.yardSlots[tIdx];
          initPos = new THREE.Vector3(pt.x, 0.11, pt.z);
        }
        tokenGroup.position.copy(initPos);
        tokenGroup.scale.set(1.16, 1.16, 1.16);
        worldPivot.add(tokenGroup);

        createdTokens.push({
          group: tokenGroup,
          pawnVisual,
          ring,
          playerIndex: pIdx,
          tokenIndex: tIdx,
          lastStep: p.tokens[tIdx],
          currentPos: initPos.clone(),
          animStartPos: initPos.clone(),
          targetPos: initPos.clone(),
          waypoints: [],
          animProgress: 1,
          hopHeight: 0.3,
          stepSpeed: 6.5,
        });
      }
    });
    tokensRef.current = createdTokens;
    nameplateHalosRef.current = createdHalos;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const getSelectableGroups = () => {
      const { canInteract: active, gameState: gs } = propsRef.current;
      if (!active || gs.phase !== 'MOVE') return [];
      return tokensRef.current
        .filter(
          (entry) =>
            entry.playerIndex === gs.currentPlayerIndex &&
            gs.validTokenIndices.includes(entry.tokenIndex)
        )
        .map((entry) => entry.group);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const { canInteract: active, gameState: gs } = propsRef.current;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      if (active && gs.phase === 'ROLL' && diceRef.current) {
        const diceHits = raycaster.intersectObject(diceRef.current, true);
        renderer.domElement.style.cursor = diceHits.length > 0 ? 'pointer' : 'default';
        return;
      }

      const groups = getSelectableGroups();
      if (groups.length === 0) {
        renderer.domElement.style.cursor = 'default';
        return;
      }
      const hits = raycaster.intersectObjects(groups, true);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'default';
    };

    const handlePointerDown = (e: PointerEvent) => {
      const { canInteract: active, gameState: gs, onSelectToken: pick, onRollDice: roll } = propsRef.current;
      if (!active) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      if (gs.phase === 'ROLL' && diceRef.current && roll) {
        const diceHits = raycaster.intersectObject(diceRef.current, true);
        if (diceHits.length > 0) {
          roll();
          return;
        }
      }

      if (gs.phase !== 'MOVE') return;
      const hits = raycaster.intersectObjects(getSelectableGroups(), true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && typeof obj.userData?.tokenIndex !== 'number') {
          obj = obj.parent;
        }
        const hitIdx = obj?.userData?.tokenIndex;
        if (typeof hitIdx === 'number') {
          pick(hitIdx);
        }
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    const resizeObserver = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 2), 3));
      renderer.setSize(w, h);

      const fitted = getFittedDistance(w, h);
      controls.maxDistance = fitted * 1.8;
      const dir = camera.position.clone().sub(controls.target).normalize();
      camera.position.copy(controls.target).addScaledVector(dir, fitted);
      controls.update();
    });
    resizeObserver.observe(container);

    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const { gameState: gs, canInteract: active } = propsRef.current;

      if (worldPivotRef.current) {
        const diff = targetRotYRef.current - worldPivotRef.current.rotation.y;
        worldPivotRef.current.rotation.y += diff * Math.min(1, dt * 8);
      }

      nameplateHalosRef.current.forEach((h) => {
        const mat = h.mesh.material as THREE.MeshBasicMaterial;
        if (h.playerIndex === gs.currentPlayerIndex && gs.phase !== 'GAME_OVER') {
          mat.opacity = 0.65 + Math.sin(elapsed * 5) * 0.3;
          const s = 1 + Math.sin(elapsed * 5) * 0.03;
          h.mesh.scale.set(s, s, 1);
        } else {
          mat.opacity = 0;
        }
      });

      tokensRef.current.forEach((entry) => {
        if (entry.animProgress < 1) {
          entry.animProgress = Math.min(1, entry.animProgress + dt * entry.stepSpeed);
          const t = entry.animProgress;
          const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          entry.currentPos.lerpVectors(entry.animStartPos, entry.targetPos, ease);
          const arcY = Math.sin(t * Math.PI) * entry.hopHeight;
          entry.group.position.set(entry.currentPos.x, entry.currentPos.y + arcY, entry.currentPos.z);

          if (entry.animProgress >= 1 && entry.waypoints.length > 0) {
            entry.animStartPos.copy(entry.targetPos);
            entry.targetPos.copy(entry.waypoints.shift()!);
            entry.animProgress = 0;
          }
        } else if (entry.waypoints.length > 0) {
          entry.animStartPos.copy(entry.currentPos);
          entry.targetPos.copy(entry.waypoints.shift()!);
          entry.animProgress = 0;
        } else {
          entry.group.position.copy(entry.targetPos);
        }

        const isSelectable =
          active &&
          gs.phase === 'MOVE' &&
          entry.playerIndex === gs.currentPlayerIndex &&
          gs.validTokenIndices.includes(entry.tokenIndex);

        const ringMat = entry.ring.material as THREE.MeshBasicMaterial;
        if (isSelectable) {
          ringMat.opacity = 0.55 + Math.sin(elapsed * 6) * 0.35;
          const s = 1.0 + Math.sin(elapsed * 6) * 0.12;
          entry.ring.scale.set(s, s, 1);
          entry.group.position.y = entry.targetPos.y + Math.abs(Math.sin(elapsed * 4)) * 0.14;
        } else {
          ringMat.opacity = 0;
        }
      });

      if (diceRef.current) {
        if (gs.diceValue) {
          lastDiceValueRef.current = gs.diceValue;
        }
        if (rollAnimRef.current.active) {
          rollAnimRef.current.elapsed += dt;
          const p = Math.min(1, rollAnimRef.current.elapsed / 0.65);
          diceRef.current.rotation.x += dt * 18;
          diceRef.current.rotation.y += dt * 22;
          diceRef.current.rotation.z += dt * 14;
          diceRef.current.position.y = 0.65 + Math.sin(p * Math.PI) * 1.65;
        } else {
          const faceVal = gs.diceValue || lastDiceValueRef.current || 1;
          const rot = DICE_FACE_ROTATIONS[faceVal] || [0, 0, 0];
          diceRef.current.rotation.set(rot[0], rot[1], rot[2]);
          diceRef.current.position.y = 0.65;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      controls.dispose();
      envRT.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
    };
  }, [gameState.armCount, gameState.players.length, gameTheme]);

  useEffect(() => {
    const geometry = getBoardGeometry(gameState.armCount);

    const getStepCoord = (pIdx: number, step: number, tIdx: number): THREE.Vector3 => {
      const p = gameState.players[pIdx];
      const arm = geometry.arms[p.armIndex];
      if (step === -1) {
        const s = arm.yardSlots[tIdx];
        return new THREE.Vector3(s.x, 0.186, s.z);
      }
      if (step === geometry.maxRelativeStep) {
        return new THREE.Vector3(arm.homeGoal.x, 0.17, arm.homeGoal.z);
      }
      if (step >= geometry.enterHomeStep) {
        const colIdx = step - geometry.enterHomeStep;
        const pt = arm.homeColumn[colIdx] || arm.homeGoal;
        return new THREE.Vector3(pt.x, 0.12, pt.z);
      }
      const absTile = getAbsoluteTrackTile(p, step, geometry);
      if (absTile !== null) {
        const pt = geometry.track[absTile];
        return new THREE.Vector3(pt.x, 0.11, pt.z);
      }
      return new THREE.Vector3(0, 0.11, 0);
    };

    const coordGroups = new Map<string, Array<{ pIdx: number; tIdx: number; base: { x: number; z: number }; y: number }>>();

    gameState.players.forEach((p, pIdx) => {
      const arm = geometry.arms[p.armIndex];
      p.tokens.forEach((step, tIdx) => {
        let base = { x: 0, z: 0 };
        let y = 0.11;
        let key = '';

        if (step === -1) {
          base = arm.yardSlots[tIdx];
          y = 0.186;
          key = `yard-${pIdx}-${tIdx}`;
        } else if (step === geometry.maxRelativeStep) {
          base = arm.homeGoal;
          y = 0.17;
          key = `goal-${pIdx}`;
        } else if (step >= geometry.enterHomeStep) {
          const colIdx = step - geometry.enterHomeStep;
          base = arm.homeColumn[colIdx] || arm.homeGoal;
          y = 0.12;
          key = `homecol-${pIdx}-${colIdx}`;
        } else {
          const absTile = getAbsoluteTrackTile(p, step, geometry);
          if (absTile !== null) {
            base = geometry.track[absTile];
            y = 0.11;
            key = `track-${absTile}`;
          }
        }

        if (!coordGroups.has(key)) coordGroups.set(key, []);
        coordGroups.get(key)!.push({ pIdx, tIdx, base, y });
      });
    });

    coordGroups.forEach((items) => {
      items.forEach((item, idx) => {
        const entry = tokensRef.current.find(
          (e) => e.playerIndex === item.pIdx && e.tokenIndex === item.tIdx
        );
        if (!entry) return;

        let ox = 0;
        let oz = 0;
        if (items.length > 1) {
          const angle = (idx * 2 * Math.PI) / items.length;
          const spread = items.length === 2 ? 0.18 : 0.24;
          ox = Math.cos(angle) * spread;
          oz = Math.sin(angle) * spread;
        }

        const finalPos = new THREE.Vector3(item.base.x + ox, item.y, item.base.z + oz);
        const newStep = gameState.players[item.pIdx].tokens[item.tIdx];
        const oldStep = entry.lastStep;

        if (newStep !== oldStep) {
          const pathQueue: THREE.Vector3[] = [];
          if (oldStep >= 0 && newStep > oldStep) {
            for (let s = oldStep + 1; s < newStep; s++) {
              pathQueue.push(getStepCoord(item.pIdx, s, item.tIdx));
            }
            pathQueue.push(finalPos);
            entry.hopHeight = 0.26;
            entry.stepSpeed = 7.0;
          } else {
            pathQueue.push(finalPos);
            entry.hopHeight = 0.85;
            entry.stepSpeed = 3.5;
          }

          entry.lastStep = newStep;
          entry.animStartPos.copy(entry.currentPos);
          entry.targetPos.copy(pathQueue.shift()!);
          entry.waypoints = pathQueue;
          entry.animProgress = 0;
        } else if (entry.targetPos.distanceTo(finalPos) > 0.02 && entry.waypoints.length === 0) {
          entry.animStartPos.copy(entry.currentPos);
          entry.targetPos.copy(finalPos);
          entry.hopHeight = 0.08;
          entry.stepSpeed = 8.0;
          entry.animProgress = 0;
        }
      });
    });
  }, [gameState]);

  useEffect(() => {
    if (gameState.diceValue) {
      lastDiceValueRef.current = gameState.diceValue;
    }
    if (isRollingAnim) {
      rollAnimRef.current = {
        active: true,
        elapsed: 0,
        targetValue: gameState.diceValue || lastDiceValueRef.current || 1,
      };
    } else {
      rollAnimRef.current.active = false;
    }
  }, [isRollingAnim, gameState.diceValue]);

  useEffect(() => {
    targetRotYRef.current = -(boardRotationDeg * Math.PI) / 180;
  }, [boardRotationDeg]);

  useEffect(() => {
    const themeCfg = THEME_CONFIGS[gameTheme];
    const brassMat = createLiquidGlassTrimMaterial(themeCfg.trim);
    tokensRef.current.forEach((entry) => {
      const pColor = new THREE.Color(gameState.players[entry.playerIndex]?.colorHex || '#b91c1c');
      const pawnMat = createLiquidGlassPawnMaterial(pColor);
      entry.pawnVisual.clear();
      const rebuilt = buildPawnVisual(pawnStyle, pawnMat, brassMat, entry.playerIndex, entry.tokenIndex, gameTheme);
      while (rebuilt.children.length > 0) {
        entry.pawnVisual.add(rebuilt.children[0]);
      }
    });
  }, [pawnStyle, gameTheme, gameState.players]);

  return <div ref={containerRef} className="w-full h-full touch-none select-none" />;
};
