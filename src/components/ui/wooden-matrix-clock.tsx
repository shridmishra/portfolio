"use client";

import * as React from "react";
import * as THREE from "three";
import { cn } from "@/src/lib/utils";

// ============================================================================
// TYPES & ENUMS
// ============================================================================

export type WoodFinish = "walnut" | "oak" | "mahogany" | "ash";
export type ClockMode = "weather" | "clock" | "matrix" | "marquee";
export type LedTheme = "amber" | "cyan" | "green" | "white" | "orange";

export interface WoodenMatrixClockProps {
  mode?: ClockMode;
  finish?: WoodFinish;
  theme?: LedTheme;
  brightness?: number;
  soundEnabled?: boolean;
  isPowerOn?: boolean;
  marqueeText?: string;
  is24Hour?: boolean;
  className?: string;
  onModeChange?: (mode: ClockMode) => void;
  onFinishChange?: (finish: WoodFinish) => void;
  onThemeChange?: (theme: LedTheme) => void;
  cameraPreset?: "front" | "perspective" | "top";
}

// LED Palette definitions
export const LED_PALETTES: Record<
  LedTheme,
  {
    name: string;
    primary: string;
    secondary: string;
    accent: string;
    white: string;
    glow: string;
    threeColor: number;
  }
> = {
  amber: {
    name: "Amber Gold",
    primary: "#ffb700", // Radiant intense golden amber (photo match)
    secondary: "#ff8800", // Deep saturated amber
    accent: "#00e5ff", // Electric neon cyan divider line
    white: "#ffffff", // Pure crisp white LEDs
    glow: "#ffaa00",
    threeColor: 0xffb700,
  },
  cyan: {
    name: "Cyber Cyan",
    primary: "#00f0ff",
    secondary: "#00a2ff",
    accent: "#ff007f",
    white: "#ffffff",
    glow: "#00d0ff",
    threeColor: 0x00f0ff,
  },
  green: {
    name: "Matrix Green",
    primary: "#00ff66", // Phosphor green
    secondary: "#00cc44",
    accent: "#ffe600",
    white: "#ffffff",
    glow: "#00ff55",
    threeColor: 0x00ff66,
  },
  white: {
    name: "Polar White",
    primary: "#ffffff",
    secondary: "#d1d5db",
    accent: "#ffb700",
    white: "#ffffff",
    glow: "#ffffff",
    threeColor: 0xffffff,
  },
  orange: {
    name: "Sunset Orange",
    primary: "#ff6600",
    secondary: "#e04400",
    accent: "#00e5ff",
    white: "#ffffff",
    glow: "#ff5500",
    threeColor: 0xff6600,
  },
};

// ============================================================================
// 5x7 DOT MATRIX BITMAP FONT
// ============================================================================

const FONT_5X7: Record<string, number[]> = {
  " ": [0, 0, 0, 0, 0, 0, 0],
  "-": [0, 0, 0, 0x1f, 0, 0, 0],
  ":": [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0],
  ".": [0, 0, 0, 0, 0, 0x0c, 0x0c],
  "/": [0x01, 0x02, 0x04, 0x08, 0x10, 0, 0],
  "°": [0x0c, 0x12, 0x0c, 0, 0, 0, 0], // Degree symbol
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x06, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0e, 0x11, 0x10, 0x0e, 0x01, 0x11, 0x0e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0a],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
};

// 3x5 compact bitmap font for labels and temperatures
const FONT_3X5: Record<string, number[]> = {
  " ": [0, 0, 0, 0, 0],
  "-": [0, 0, 0x7, 0, 0],
  ":": [0, 0x2, 0, 0x2, 0],
  "°": [0x5, 0x2, 0, 0, 0],
  "0": [0x7, 0x5, 0x5, 0x5, 0x7],
  "1": [0x2, 0x6, 0x2, 0x2, 0x7],
  "2": [0x7, 0x1, 0x7, 0x4, 0x7],
  "3": [0x7, 0x1, 0x3, 0x1, 0x7],
  "4": [0x5, 0x5, 0x7, 0x1, 0x1],
  "5": [0x7, 0x4, 0x7, 0x1, 0x7],
  "6": [0x7, 0x4, 0x7, 0x5, 0x7],
  "7": [0x7, 0x1, 0x2, 0x2, 0x2],
  "8": [0x7, 0x5, 0x7, 0x5, 0x7],
  "9": [0x7, 0x5, 0x7, 0x1, 0x7],
  A: [0x2, 0x5, 0x7, 0x5, 0x5],
  C: [0x7, 0x4, 0x4, 0x4, 0x7],
  F: [0x7, 0x4, 0x6, 0x4, 0x4],
  H: [0x5, 0x5, 0x7, 0x5, 0x5],
  M: [0x5, 0x7, 0x5, 0x5, 0x5],
  P: [0x7, 0x5, 0x7, 0x4, 0x4],
  S: [0x7, 0x4, 0x7, 0x1, 0x7],
  T: [0x7, 0x2, 0x2, 0x2, 0x2],
  U: [0x5, 0x5, 0x5, 0x5, 0x7],
  W: [0x5, 0x5, 0x5, 0x7, 0x5],
};

// ============================================================================
// AUDIO SYNTHESIZER (Web Audio API)
// ============================================================================

class ClockAudioEngine {
  private ctx: AudioContext | null = null;
  public enabled: boolean = true;

  private init() {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
  }

  // Physical knob / push button mechanical click
  public playClick() {
    if (!this.enabled) return;
    try {
      this.init();
      if (!this.ctx) return;
      if (this.ctx.state === "suspended") {
        this.ctx.resume();
      }

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.025);

      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.026);
    } catch {
      // Audio autoplay policy fallback
    }
  }

  // Subtle clock second tick
  public playTick() {
    if (!this.enabled) return;
    try {
      this.init();
      if (!this.ctx || this.ctx.state === "suspended") return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(800, now);
      osc.frequency.exponentialRampToValueAtTime(80, now + 0.012);

      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.012);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.013);
    } catch {
      // Ignore
    }
  }
}

export const clockAudio = new ClockAudioEngine();

// ============================================================================
// PROCEDURAL WOOD GRAIN TEXTURE GENERATOR
// ============================================================================

function generateWoodTexture(finish: WoodFinish): {
  diffuse: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const width = 1024;
  const height = 512;

  const dCanvas = document.createElement("canvas");
  dCanvas.width = width;
  dCanvas.height = height;
  const dCtx = dCanvas.getContext("2d")!;

  const bCanvas = document.createElement("canvas");
  bCanvas.width = width;
  bCanvas.height = height;
  const bCtx = bCanvas.getContext("2d")!;

  const rCanvas = document.createElement("canvas");
  rCanvas.width = width;
  rCanvas.height = height;
  const rCtx = rCanvas.getContext("2d")!;

  // Colors per wood finish (Matching real American Walnut hardware)
  let baseColor = [68, 40, 24]; // Rich warm dark walnut
  let darkColor = [36, 18, 10]; // Deep shadow grain rings
  let lightColor = [102, 62, 38]; // Satin warm grain highlights

  if (finish === "oak") {
    baseColor = [182, 132, 70];
    darkColor = [120, 80, 32];
    lightColor = [215, 168, 108];
  } else if (finish === "mahogany") {
    baseColor = [82, 28, 20];
    darkColor = [48, 14, 9];
    lightColor = [120, 46, 34];
  } else if (finish === "ash") {
    baseColor = [35, 36, 38];
    darkColor = [18, 19, 21];
    lightColor = [58, 60, 65];
  }

  const dImg = dCtx.createImageData(width, height);
  const bImg = bCtx.createImageData(width, height);
  const rImg = rCtx.createImageData(width, height);

  const dData = dImg.data;
  const bData = bImg.data;
  const rData = rImg.data;

  // Horizontal wood grain flow with subtle growth arches
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;

      const nx = x * 0.008;
      const ny = y * 0.06;
      const grainWiggle =
        Math.sin(ny * 2.6 + Math.sin(nx * 3.2) * 1.5) * 0.5 +
        Math.cos(ny * 1.2 + nx * 0.4) * 0.5;

      const fineFiber = Math.sin(y * 1.6 + Math.sin(x * 0.15) * 2.2);
      const ring = (grainWiggle * 0.65 + fineFiber * 0.35 + 1) * 0.5;

      const r = Math.floor(
        baseColor[0] * (1 - ring * 0.3) +
          (ring > 0.55 ? lightColor[0] : darkColor[0]) * 0.3
      );
      const g = Math.floor(
        baseColor[1] * (1 - ring * 0.3) +
          (ring > 0.55 ? lightColor[1] : darkColor[1]) * 0.3
      );
      const b = Math.floor(
        baseColor[2] * (1 - ring * 0.3) +
          (ring > 0.55 ? lightColor[2] : darkColor[2]) * 0.3
      );

      dData[idx] = Math.min(255, Math.max(0, r));
      dData[idx + 1] = Math.min(255, Math.max(0, g));
      dData[idx + 2] = Math.min(255, Math.max(0, b));
      dData[idx + 3] = 255;

      const bumpVal = Math.floor(ring * 160 + fineFiber * 25 + 40);
      bData[idx] = bumpVal;
      bData[idx + 1] = bumpVal;
      bData[idx + 2] = bumpVal;
      bData[idx + 3] = 255;

      const roughVal = Math.floor(75 + ring * 55);
      rData[idx] = roughVal;
      rData[idx + 1] = roughVal;
      rData[idx + 2] = roughVal;
      rData[idx + 3] = 255;
    }
  }

  dCtx.putImageData(dImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Subtle perimeter wood burn
  const grad = dCtx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, "rgba(0,0,0,0.18)");
  grad.addColorStop(0.1, "rgba(0,0,0,0)");
  grad.addColorStop(0.9, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.22)");
  dCtx.fillStyle = grad;
  dCtx.fillRect(0, 0, width, height);

  const diffuse = new THREE.CanvasTexture(dCanvas);
  const bump = new THREE.CanvasTexture(bCanvas);
  const roughness = new THREE.CanvasTexture(rCanvas);

  diffuse.wrapS = THREE.RepeatWrapping;
  diffuse.wrapT = THREE.RepeatWrapping;
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;

  return { diffuse, bump, roughness };
}

// ============================================================================
// MAIN 3D COMPONENT
// ============================================================================

export function WoodenMatrixClock({
  mode = "weather",
  finish = "walnut",
  theme = "amber",
  brightness = 1.0,
  soundEnabled = true,
  isPowerOn = true,
  marqueeText = "RETRO SMART DISPLAY • THREE.JS 3D • 64x32 LED MATRIX",
  is24Hour = false,
  className,
  onModeChange,
  onFinishChange,
  onThemeChange,
  cameraPreset,
}: WoodenMatrixClockProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);

  // References for render loop
  const modeRef = React.useRef(mode);
  modeRef.current = mode;
  const themeRef = React.useRef(theme);
  themeRef.current = theme;
  const brightnessRef = React.useRef(brightness);
  brightnessRef.current = brightness;
  const isPowerOnRef = React.useRef(isPowerOn);
  isPowerOnRef.current = isPowerOn;
  const marqueeTextRef = React.useRef(marqueeText);
  marqueeTextRef.current = marqueeText;
  const is24HourRef = React.useRef(is24Hour);
  is24HourRef.current = is24Hour;

  // Sync sound engine
  React.useEffect(() => {
    clockAudio.enabled = soundEnabled;
  }, [soundEnabled]);

  // Three.js instances
  const sceneRef = React.useRef<THREE.Scene | null>(null);
  const cameraRef = React.useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = React.useRef<THREE.WebGLRenderer | null>(null);
  const clockMeshGroupRef = React.useRef<THREE.Group | null>(null);
  const screenTextureRef = React.useRef<THREE.CanvasTexture | null>(null);
  const screenCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const screenCtxRef = React.useRef<CanvasRenderingContext2D | null>(null);
  const woodMaterialRef = React.useRef<THREE.MeshStandardMaterial | null>(null);
  const knobMeshRef = React.useRef<THREE.Mesh | null>(null);

  // Camera Orbit State
  const orbitState = React.useRef({
    isDragging: false,
    prevX: 0,
    prevY: 0,
    rotX: 0.12,
    rotY: -0.22,
    targetRotX: 0.12,
    targetRotY: -0.22,
    distance: 4.8,
    targetDistance: 4.8,
  });

  // Matrix Rain State for Mode 3
  const matrixDropsRef = React.useRef<number[]>([]);
  React.useEffect(() => {
    const drops = [];
    for (let i = 0; i < 64; i++) {
      drops.push(Math.floor(Math.random() * -32));
    }
    matrixDropsRef.current = drops;
  }, []);

  // Marquee Scroll Offset
  const marqueeOffsetRef = React.useRef<number>(64);

  // Update Wood Finish Material Textures
  React.useEffect(() => {
    if (!woodMaterialRef.current) return;
    const { diffuse, bump, roughness } = generateWoodTexture(finish);
    woodMaterialRef.current.map = diffuse;
    woodMaterialRef.current.bumpMap = bump;
    woodMaterialRef.current.bumpScale = 0.015;
    woodMaterialRef.current.roughnessMap = roughness;
    woodMaterialRef.current.roughness = 0.45;
    woodMaterialRef.current.metalness = 0.05;
    woodMaterialRef.current.needsUpdate = true;
  }, [finish]);

  // Handle Camera Presets
  React.useEffect(() => {
    if (!cameraPreset) return;
    clockAudio.playClick();
    if (cameraPreset === "front") {
      orbitState.current.targetRotX = 0;
      orbitState.current.targetRotY = 0;
      orbitState.current.targetDistance = 4.4;
    } else if (cameraPreset === "perspective") {
      orbitState.current.targetRotX = 0.12;
      orbitState.current.targetRotY = -0.22;
      orbitState.current.targetDistance = 4.8;
    } else if (cameraPreset === "top") {
      orbitState.current.targetRotX = 0.42;
      orbitState.current.targetRotY = -0.16;
      orbitState.current.targetDistance = 5.1;
    }
  }, [cameraPreset]);

  // ==========================================================================
  // INITIALIZE THREE.JS SCENE
  // ==========================================================================

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth;
    const height = container.clientHeight || 500;

    // 1. Scene
    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // 2. Camera
    const camera = new THREE.PerspectiveCamera(
      36,
      width / height,
      0.1,
      100
    );
    camera.position.set(0, 0.4, 4.8);
    cameraRef.current = camera;

    // 3. WebGL Renderer
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // 4. Studio Lighting
    const ambientLight = new THREE.AmbientLight(0xfff7ed, 0.65);
    scene.add(ambientLight);

    // Warm Key Light (top-right-front)
    const keyLight = new THREE.DirectionalLight(0xfff5ea, 1.8);
    keyLight.position.set(3.5, 4.5, 3.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 15;
    keyLight.shadow.bias = -0.001;
    scene.add(keyLight);

    // Cool Soft Fill Light (left)
    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.75);
    fillLight.position.set(-3.5, 2.0, 2.5);
    scene.add(fillLight);

    // Rim/Back Silhouette Light
    const rimLight = new THREE.DirectionalLight(0xffedd5, 0.9);
    rimLight.position.set(0, 3.0, -4.0);
    scene.add(rimLight);

    // Desk contact plane (soft shadow catcher)
    const deskGeo = new THREE.PlaneGeometry(16, 16);
    const deskMat = new THREE.ShadowMaterial({
      opacity: 0.35,
    });
    const desk = new THREE.Mesh(deskGeo, deskMat);
    desk.rotation.x = -Math.PI / 2;
    desk.position.y = -0.92;
    desk.receiveShadow = true;
    scene.add(desk);

    // Subtle table surface reflection
    const tableTopGeo = new THREE.PlaneGeometry(16, 16);
    const tableTopMat = new THREE.MeshStandardMaterial({
      color: 0x121214,
      roughness: 0.65,
      metalness: 0.1,
    });
    const tableTop = new THREE.Mesh(tableTopGeo, tableTopMat);
    tableTop.rotation.x = -Math.PI / 2;
    tableTop.position.y = -0.921;
    scene.add(tableTop);

    // 5. Clock Model Group
    const clockGroup = new THREE.Group();
    clockMeshGroupRef.current = clockGroup;
    scene.add(clockGroup);

    // --- A. Procedural Wood Material & Frame ---
    const { diffuse, bump, roughness } = generateWoodTexture(finish);
    const woodMat = new THREE.MeshStandardMaterial({
      map: diffuse,
      bumpMap: bump,
      bumpScale: 0.015,
      roughnessMap: roughness,
      roughness: 0.45,
      metalness: 0.05,
    });
    woodMaterialRef.current = woodMat;

    // Outer dimensions (matching ~2:1 ratio)
    const frameW = 3.3;
    const frameH = 1.75;
    const frameD = 0.75;
    const bezelT = 0.18;
    const screenW = frameW - bezelT * 2;
    const screenH = frameH - bezelT * 2;

    // Top bar
    const topBarGeo = new THREE.BoxGeometry(frameW, bezelT, frameD);
    const topBar = new THREE.Mesh(topBarGeo, woodMat);
    topBar.position.set(0, frameH / 2 - bezelT / 2, 0);
    topBar.castShadow = true;
    topBar.receiveShadow = true;
    clockGroup.add(topBar);

    // Bottom bar
    const botBarGeo = new THREE.BoxGeometry(frameW, bezelT, frameD);
    const botBar = new THREE.Mesh(botBarGeo, woodMat);
    botBar.position.set(0, -frameH / 2 + bezelT / 2, 0);
    botBar.castShadow = true;
    botBar.receiveShadow = true;
    clockGroup.add(botBar);

    // Left bar
    const sideBarH = frameH - bezelT * 2;
    const leftBarGeo = new THREE.BoxGeometry(bezelT, sideBarH, frameD);
    const leftBar = new THREE.Mesh(leftBarGeo, woodMat);
    leftBar.position.set(-frameW / 2 + bezelT / 2, 0, 0);
    leftBar.castShadow = true;
    leftBar.receiveShadow = true;
    clockGroup.add(leftBar);

    // Right bar
    const rightBarGeo = new THREE.BoxGeometry(bezelT, sideBarH, frameD);
    const rightBar = new THREE.Mesh(rightBarGeo, woodMat);
    rightBar.position.set(frameW / 2 - bezelT / 2, 0, 0);
    rightBar.castShadow = true;
    rightBar.receiveShadow = true;
    clockGroup.add(rightBar);

    // Back cover plate
    const backGeo = new THREE.BoxGeometry(screenW, sideBarH, 0.08);
    const backMat = new THREE.MeshStandardMaterial({
      color: 0x1a1512,
      roughness: 0.8,
      metalness: 0.2,
    });
    const backCover = new THREE.Mesh(backGeo, backMat);
    backCover.position.set(0, 0, -frameD / 2 + 0.04);
    clockGroup.add(backCover);

    // Inner cavity
    const cavityGeo = new THREE.BoxGeometry(screenW, screenH, 0.12);
    const cavityMat = new THREE.MeshBasicMaterial({ color: 0x050507 });
    const cavity = new THREE.Mesh(cavityGeo, cavityMat);
    cavity.position.set(0, 0, frameD / 2 - 0.24);
    clockGroup.add(cavity);

    // --- B. 64x32 Dot Matrix LED Display Screen ---
    const sCanvas = document.createElement("canvas");
    sCanvas.width = 1024;
    sCanvas.height = 512;
    screenCanvasRef.current = sCanvas;
    const sCtx = sCanvas.getContext("2d")!;
    screenCtxRef.current = sCtx;

    const sTexture = new THREE.CanvasTexture(sCanvas);
    sTexture.minFilter = THREE.LinearFilter;
    sTexture.magFilter = THREE.LinearFilter;
    screenTextureRef.current = sTexture;

    const screenGeo = new THREE.PlaneGeometry(screenW, screenH);
    const screenMat = new THREE.MeshBasicMaterial({
      map: sTexture,
      transparent: false,
    });
    const screenMesh = new THREE.Mesh(screenGeo, screenMat);
    screenMesh.position.set(0, 0, frameD / 2 - 0.14);
    clockGroup.add(screenMesh);

    // --- C. Clear Anti-Reflective Front Acrylic Glass ---
    const glassGeo = new THREE.PlaneGeometry(screenW + 0.02, screenH + 0.02);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x08080c,
      transparent: true,
      opacity: 0.08, // Very subtle realistic clear glass: 92% light transmission for vivid bright LEDs
      roughness: 0.06,
      metalness: 0.02,
      clearcoat: 0.35,
      clearcoatRoughness: 0.12,
      reflectivity: 0.25,
    });
    const glassMesh = new THREE.Mesh(glassGeo, glassMat);
    glassMesh.position.set(0, 0, frameD / 2 - 0.07);
    clockGroup.add(glassMesh);

    // --- D. Top Machined Brass Hardware Knob ---
    const knobGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.09, 24);
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd4af37,
      metalness: 0.88,
      roughness: 0.28,
    });
    const knobMesh = new THREE.Mesh(knobGeo, brassMat);
    knobMesh.position.set(frameW / 2 - 0.45, frameH / 2 + 0.045, 0);
    knobMesh.castShadow = true;
    knobMeshRef.current = knobMesh;
    clockGroup.add(knobMesh);

    // Top subtle tactile secondary button
    const btnGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 16);
    const btnMat = new THREE.MeshStandardMaterial({
      color: 0x222225,
      metalness: 0.7,
      roughness: 0.4,
    });
    const btnMesh = new THREE.Mesh(btnGeo, btnMat);
    btnMesh.position.set(frameW / 2 - 0.85, frameH / 2 + 0.02, 0);
    clockGroup.add(btnMesh);

    // 6. Handle Pointer Events for 3D Camera Orbit
    const onPointerDown = (e: PointerEvent) => {
      orbitState.current.isDragging = true;
      orbitState.current.prevX = e.clientX;
      orbitState.current.prevY = e.clientY;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!orbitState.current.isDragging) return;
      const dx = e.clientX - orbitState.current.prevX;
      const dy = e.clientY - orbitState.current.prevY;
      orbitState.current.prevX = e.clientX;
      orbitState.current.prevY = e.clientY;

      orbitState.current.targetRotY += dx * 0.007;
      orbitState.current.targetRotX += dy * 0.007;

      orbitState.current.targetRotX = Math.max(
        -0.2,
        Math.min(0.65, orbitState.current.targetRotX)
      );
      orbitState.current.targetRotY = Math.max(
        -0.85,
        Math.min(0.85, orbitState.current.targetRotY)
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      orbitState.current.isDragging = false;
      try {
        (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // Safe ignore
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitState.current.targetDistance += e.deltaY * 0.003;
      orbitState.current.targetDistance = Math.max(
        3.2,
        Math.min(7.0, orbitState.current.targetDistance)
      );
    };

    const domElem = renderer.domElement;
    domElem.addEventListener("pointerdown", onPointerDown);
    domElem.addEventListener("pointermove", onPointerMove);
    domElem.addEventListener("pointerup", onPointerUp);
    domElem.addEventListener("wheel", onWheel, { passive: false });

    // 7. Click on brass knob rotates knob and cycles mode!
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const onCanvasClick = (e: MouseEvent) => {
      const rect = domElem.getBoundingClientRect();
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      if (knobMeshRef.current) {
        const hits = raycaster.intersectObject(knobMeshRef.current, true);
        if (hits.length > 0) {
          clockAudio.playClick();
          if (knobMeshRef.current) {
            knobMeshRef.current.rotation.y += Math.PI / 4;
          }
          const modes: ClockMode[] = ["weather", "clock", "matrix", "marquee"];
          const curIdx = modes.indexOf(modeRef.current);
          const nextMode = modes[(curIdx + 1) % modes.length];
          onModeChange?.(nextMode);
        }
      }
    };
    domElem.addEventListener("click", onCanvasClick);

    // 8. Resize Observer
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: nw, height: nh } = entry.contentRect;
        if (nw > 0 && nh > 0 && cameraRef.current && rendererRef.current) {
          cameraRef.current.aspect = nw / nh;
          cameraRef.current.updateProjectionMatrix();
          rendererRef.current.setSize(nw, nh);
        }
      }
    });
    resizeObserver.observe(container);

    // 9. Animation Render Loop
    let animId: number;
    let tickSecondTracker = -1;

    const renderLoop = (now: number) => {
      animId = requestAnimationFrame(renderLoop);

      // Smooth Orbit Damping
      orbitState.current.rotX +=
        (orbitState.current.targetRotX - orbitState.current.rotX) * 0.1;
      orbitState.current.rotY +=
        (orbitState.current.targetRotY - orbitState.current.rotY) * 0.1;
      orbitState.current.distance +=
        (orbitState.current.targetDistance - orbitState.current.distance) * 0.1;

      if (clockMeshGroupRef.current) {
        clockMeshGroupRef.current.rotation.x = orbitState.current.rotX;
        clockMeshGroupRef.current.rotation.y = orbitState.current.rotY;
      }
      if (cameraRef.current) {
        cameraRef.current.position.z = orbitState.current.distance;
      }

      // Render LED Matrix Graphics onto Canvas
      const ctx = screenCtxRef.current;
      const cvs = screenCanvasRef.current;
      if (ctx && cvs) {
        renderMatrixFrame(ctx, cvs, now);
        if (screenTextureRef.current) {
          screenTextureRef.current.needsUpdate = true;
        }
      }

      // Audio tick on second change in clock mode
      if (modeRef.current === "clock" && isPowerOnRef.current) {
        const sec = new Date().getSeconds();
        if (sec !== tickSecondTracker) {
          tickSecondTracker = sec;
          clockAudio.playTick();
        }
      }

      // Render WebGL
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };

    animId = requestAnimationFrame(renderLoop);

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      domElem.removeEventListener("pointerdown", onPointerDown);
      domElem.removeEventListener("pointermove", onPointerMove);
      domElem.removeEventListener("pointerup", onPointerUp);
      domElem.removeEventListener("wheel", onWheel);
      domElem.removeEventListener("click", onCanvasClick);
      if (rendererRef.current) {
        rendererRef.current.dispose();
        if (rendererRef.current.domElement.parentElement) {
          rendererRef.current.domElement.parentElement.removeChild(
            rendererRef.current.domElement
          );
        }
      }
    };
  }, []);

  // ==========================================================================
  // 64x32 LED DOT MATRIX RENDERING ENGINE
  // ==========================================================================

  const renderMatrixFrame = (
    ctx: CanvasRenderingContext2D,
    cvs: HTMLCanvasElement,
    timeMs: number
  ) => {
    const W = cvs.width;
    const H = cvs.height;
    const COLS = 64;
    const ROWS = 32;

    const cellW = W / COLS;
    const cellH = H / ROWS;
    const dotR = 6.4; // Authentic physical LED lens radius (fills cell with 3.2px pitch gap)

    // 1. Solid deep obsidian black display background
    ctx.fillStyle = "#08090d";
    ctx.fillRect(0, 0, W, H);

    // 2. Unlit LED Apertures: Clean dark recessed cavities
    ctx.fillStyle = "#12141c";
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cx = c * cellW + cellW / 2;
        const cy = r * cellH + cellH / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, dotR * 0.88, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // If power is OFF, stop here
    if (!isPowerOnRef.current) {
      return;
    }

    // Initialize Frame Buffer (64 x 32)
    const buffer: number[][] = Array.from({ length: ROWS }, () =>
      Array(COLS).fill(0)
    );

    const activeMode = modeRef.current;
    const pal = LED_PALETTES[themeRef.current];

    const drawChar5x7 = (
      char: string,
      startX: number,
      startY: number,
      colorVal: number
    ) => {
      const glyph = FONT_5X7[char.toUpperCase()] || FONT_5X7[" "];
      for (let row = 0; row < 7; row++) {
        const bits = glyph[row];
        for (let col = 0; col < 5; col++) {
          if (bits & (1 << (4 - col))) {
            const bx = startX + col;
            const by = startY + row;
            if (bx >= 0 && bx < COLS && by >= 0 && by < ROWS) {
              buffer[by][bx] = colorVal;
            }
          }
        }
      }
    };

    const drawChar3x5 = (
      char: string,
      startX: number,
      startY: number,
      colorVal: number
    ) => {
      const glyph = FONT_3X5[char.toUpperCase()] || FONT_3X5[" "];
      for (let row = 0; row < 5; row++) {
        const bits = glyph[row];
        for (let col = 0; col < 3; col++) {
          if (bits & (1 << (2 - col))) {
            const bx = startX + col;
            const by = startY + row;
            if (bx >= 0 && bx < COLS && by >= 0 && by < ROWS) {
              buffer[by][bx] = colorVal;
            }
          }
        }
      }
    };

    const drawText = (
      text: string,
      startX: number,
      startY: number,
      colorVal: number,
      useSmall = false
    ) => {
      let curX = startX;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (useSmall) {
          drawChar3x5(ch, curX, startY, colorVal);
          curX += 4;
        } else {
          drawChar5x7(ch, curX, startY, colorVal);
          curX += 6;
        }
      }
    };

    // ------------------------------------------------------------------------
    // MODE 1: WEATHER FORECAST (EXACT MATCH OF USER REFERENCE IMAGE)
    // ------------------------------------------------------------------------
    if (activeMode === "weather") {
      const sunCenterX = 15;
      const sunCenterY = 10;
      const sunR = 8.0;

      // Sun body circular disc (glowing amber)
      for (let r = 2; r <= 18; r++) {
        for (let c = 5; c <= 25; c++) {
          const dist = Math.hypot(c - sunCenterX, r - sunCenterY);
          if (dist <= sunR) {
            buffer[r][c] = 1; // Primary glowing amber
          }
        }
      }

      // Glowing Sun Rays with subtle shimmering animation
      const rayCycle = Math.sin(timeMs * 0.0035) * 0.35 + 0.65;
      const rayCoords = [
        // Top ray
        [15, 1],
        [15, 0],
        // Bottom ray
        [15, 19],
        [15, 20],
        // Left ray
        [4, 10],
        [3, 10],
        // Right rays (very visible in photo pointing right)
        [24, 10],
        [25, 10],
        [26, 10],
        [27, 10],
        // Diagonal top-right
        [22, 3],
        [23, 2],
        // Diagonal bottom-right
        [22, 16],
        [23, 17],
        // Diagonal bottom-left
        [7, 16],
        [6, 17],
        // Diagonal top-left
        [7, 3],
        [6, 2],
      ];
      for (const [rx, ry] of rayCoords) {
        if (rx >= 0 && rx < COLS && ry >= 0 && ry < ROWS) {
          buffer[ry][rx] = rayCycle > 0.4 ? 1 : 2;
        }
      }

      // "SAT" below the Sun (white LEDs, rows 23 to 29, cols 6 to 23)
      drawText("SAT", 6, 23, 4);

      // Subtle Vertical Dotted Divider Line (col 43, rows 2 to 29)
      for (let r = 2; r <= 29; r += 2) {
        buffer[r][43] = 3; // Cyan/blue accent line
      }

      // Right Column: "SUN" header (white LEDs, rows 2 to 8, cols 46 to 62)
      drawText("SUN", 46, 2, 4);

      // Saturday Temp column (left of divider: "87°" and "70°" in bold 5x7 font)
      drawText("87°", 25, 11, 4);
      drawText("70°", 25, 21, 4);

      // Sunday Temp column (right of divider: "81°" and "60°" in bold 5x7 font)
      drawText("81°", 46, 11, 4);
      drawText("60°", 46, 21, 4);
    }

    // ------------------------------------------------------------------------
    // MODE 2: DIGITAL CLOCK (REAL-TIME LIVE CLOCK)
    // ------------------------------------------------------------------------
    else if (activeMode === "clock") {
      const now = new Date();
      let hours = now.getHours();
      const minutes = now.getMinutes();
      const seconds = now.getSeconds();
      const ampm = hours >= 12 ? "PM" : "AM";

      if (!is24HourRef.current) {
        hours = hours % 12 || 12;
      }

      const hStr = hours < 10 ? ` ${hours}` : `${hours}`;
      const mStr = minutes < 10 ? `0${minutes}` : `${minutes}`;
      const sStr = seconds < 10 ? `0${seconds}` : `${seconds}`;

      // Blinking colon (pulsing every second)
      const colonBlink = Math.floor(timeMs / 500) % 2 === 0;

      const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
      const months = [
        "JAN",
        "FEB",
        "MAR",
        "APR",
        "MAY",
        "JUN",
        "JUL",
        "AUG",
        "SEP",
        "OCT",
        "NOV",
        "DEC",
      ];
      const dayName = days[now.getDay()];
      const monthName = months[now.getMonth()];
      const dateNum = now.getDate();

      // Top Header: "MON 14 SEP" + AM/PM
      drawText(`${dayName} ${monthName} ${dateNum}`, 4, 3, 4, true);
      drawText(ampm, 54, 3, 3, true);

      // Main Large Clock Time: "HH:MM"
      drawChar5x7(hStr[0], 6, 11, 1);
      drawChar5x7(hStr[1], 13, 11, 1);

      if (colonBlink) {
        drawChar5x7(":", 20, 11, 4);
      }

      drawChar5x7(mStr[0], 27, 11, 1);
      drawChar5x7(mStr[1], 34, 11, 1);

      // Seconds (compact font)
      drawText(sStr, 44, 13, 4, true);

      // Bottom Status: Ambient Temp & Humidity
      drawText("72°F", 4, 23, 4, true);

      // Progress bar for current minute seconds along bottom line
      const secProgress = Math.floor((seconds / 59) * 40);
      for (let c = 20; c <= 20 + secProgress; c++) {
        buffer[26][c] = 2;
      }
    }

    // ------------------------------------------------------------------------
    // MODE 3: RETRO MATRIX DIGITAL RAIN & EQUALIZER
    // ------------------------------------------------------------------------
    else if (activeMode === "matrix") {
      const drops = matrixDropsRef.current;
      if (Math.floor(timeMs / 60) % 2 === 0) {
        for (let c = 0; c < COLS; c++) {
          drops[c] += 1;
          if (drops[c] > ROWS + 8) {
            drops[c] = Math.floor(Math.random() * -12);
          }
        }
      }

      for (let c = 0; c < COLS; c++) {
        const headY = drops[c];
        for (let len = 0; len < 6; len++) {
          const y = headY - len;
          if (y >= 0 && y < ROWS) {
            if (len === 0) {
              buffer[y][c] = 4;
            } else if (len < 3) {
              buffer[y][c] = 1;
            } else {
              buffer[y][c] = 2;
            }
          }
        }
      }

      // Audio Equalizer Spectrum overlay along bottom rows
      for (let bar = 0; bar < 16; bar++) {
        const bx = bar * 4 + 1;
        const wave =
          Math.sin(timeMs * 0.005 + bar * 0.5) * 0.5 +
          Math.cos(timeMs * 0.003 + bar * 0.8) * 0.5;
        const barH = Math.floor((wave + 1) * 4);
        for (let h = 0; h < barH; h++) {
          const by = 31 - h;
          if (by >= 0 && by < ROWS) {
            buffer[by][bx] = h > 6 ? 4 : h > 4 ? 3 : 1;
            buffer[by][bx + 1] = buffer[by][bx];
          }
        }
      }
    }

    // ------------------------------------------------------------------------
    // MODE 4: CUSTOM SCROLLING MARQUEE BANNER
    // ------------------------------------------------------------------------
    else if (activeMode === "marquee") {
      const banner = marqueeTextRef.current.toUpperCase();
      const bannerWidth = banner.length * 6;

      marqueeOffsetRef.current -= 0.35;
      if (marqueeOffsetRef.current < -bannerWidth) {
        marqueeOffsetRef.current = COLS;
      }

      const offset = Math.floor(marqueeOffsetRef.current);
      drawText(banner, offset, 12, 1);

      for (let c = 2; c < COLS - 2; c += 2) {
        buffer[4][c] = 3;
        buffer[26][c] = 3;
      }
    }

    // ------------------------------------------------------------------------
    // DRAW ALL 2048 LEDS: TWO-PASS HIGH-BRIGHTNESS OPTICAL ENGINE
    // ------------------------------------------------------------------------
    const userBrightness = brightnessRef.current;

    // Pass 1: Diffused Radial Bloom Glow
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const state = buffer[r][c];
        if (state === 0) continue;

        const cx = c * cellW + cellW / 2;
        const cy = r * cellH + cellH / 2;

        let ledColor = pal.primary;
        if (state === 2) ledColor = pal.secondary;
        else if (state === 3) ledColor = pal.accent;
        else if (state === 4) ledColor = pal.white;

        const bloomGrad = ctx.createRadialGradient(
          cx,
          cy,
          dotR * 0.4,
          cx,
          cy,
          dotR * 2.6
        );
        bloomGrad.addColorStop(0, ledColor);
        bloomGrad.addColorStop(0.5, ledColor);
        bloomGrad.addColorStop(1, "rgba(0,0,0,0)");

        ctx.save();
        ctx.globalAlpha = 0.48 * userBrightness;
        ctx.fillStyle = bloomGrad;
        ctx.beginPath();
        ctx.arc(cx, cy, dotR * 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Pass 2: Crisp Vibrant Saturated LED Diodes with Hot White Emitter Cores
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const state = buffer[r][c];
        if (state === 0) continue;

        const cx = c * cellW + cellW / 2;
        const cy = r * cellH + cellH / 2;

        let ledColor = pal.primary;
        if (state === 2) ledColor = pal.secondary;
        else if (state === 3) ledColor = pal.accent;
        else if (state === 4) ledColor = pal.white;

        // Crisp solid diode lens
        ctx.save();
        ctx.globalAlpha = Math.min(1.0, 0.98 * userBrightness);
        ctx.fillStyle = ledColor;
        ctx.beginPath();
        ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
        ctx.fill();

        // High-intensity hot center highlight
        const coreR = dotR * 0.45;
        ctx.fillStyle = "#ffffff";
        ctx.globalAlpha = Math.min(1.0, 0.92 * userBrightness);
        ctx.beginPath();
        ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Subtle micro-scanline raster
    ctx.fillStyle = "rgba(0, 0, 0, 0.12)";
    for (let y = 0; y < H; y += 4) {
      ctx.fillRect(0, y, W, 1);
    }
  };

  return (
    <div
      className={cn(
        "relative w-full h-full flex flex-col items-center justify-center overflow-hidden select-none",
        className
      )}
    >
      {/* 3D WebGL Canvas Container */}
      <div
        ref={containerRef}
        className="w-full h-full min-h-[380px] md:min-h-[500px] cursor-grab active:cursor-grabbing flex items-center justify-center"
      />

      {/* Subtle Bottom Interaction Guide */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 pointer-events-none text-center">
        <span className="text-[11px] font-mono tracking-wider text-muted-foreground uppercase opacity-70 bg-background/60 backdrop-blur-md px-3 py-1 rounded-full border border-border/40 shadow-sm">
          Drag to 3D Orbit • Scroll to Zoom • Tap brass knob to cycle mode
        </span>
      </div>
    </div>
  );
}
