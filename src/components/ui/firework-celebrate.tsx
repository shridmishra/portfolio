"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { Fraunces } from "next/font/google"
import { motion, useReducedMotion } from "motion/react"
import { Moon, Sun, Volume2, VolumeX } from "lucide-react"
import * as THREE from "three"

import { cn } from "@/src/lib/utils"
import { Button } from "@/src/components/ui/button"
import { Slider } from "@/src/components/ui/slider"

/* ---------------------------------------------------------------------------
 * Editorial Display Typography
 * ------------------------------------------------------------------------- */

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
})

/* ---------------------------------------------------------------------------
 * Types & Public Props
 * ------------------------------------------------------------------------- */

export interface FireworkCelebrateProps {
  /** Controlled theme mode for the paper wrapper */
  theme?: "light" | "dark"
  /** Initial uncontrolled theme mode (defaults to "dark" matte red paper) */
  initialTheme?: "light" | "dark"
  /** Callback fired when the floating theme toggle changes theme */
  onThemeChange?: (theme: "light" | "dark") => void
  /** When true, omits the full-viewport backdrop and theme toggle */
  embedded?: boolean
  /** Controlled fuse length level from 1 to 16 */
  intensity?: number
  /** Initial uncontrolled fuse length level (defaults to 7 - "7 bursts") */
  initialIntensity?: number
  /** Callback fired whenever fuse length level changes */
  onIntensityChange?: (intensity: number) => void
  /** Callback fired when the bomb fires after the fuse burns up */
  onLaunch?: (intensity: number, burstCount: number) => void
  /** Minimal stamped verb printed on the front face */
  buttonLabel?: string
  /** Controlled sound effects enabled state */
  sound?: boolean
  /** Initial uncontrolled sound effects state (defaults to true) */
  initialSound?: boolean
  /** Callback fired when the floating sound toggle changes state */
  onSoundChange?: (enabled: boolean) => void
  /** Controls blending mode for the firework overlay canvas */
  skyMode?: "auto" | "dark" | "light"
  /** Additional classes applied to the outer container */
  className?: string
}

/* ---------------------------------------------------------------------------
 * Constants & World Framing (Lower-Center Box, Clear Sky Above)
 * ------------------------------------------------------------------------- */

const MIN_LEVEL = 1
const MAX_LEVEL = 16
const MAX_ACTIVE_SHELLS = 48
const MAX_ACTIVE_PARTICLES = 8400
const ROPE_NODES = 24
const UI_EASE: [number, number, number, number] = [0.23, 1, 0.32, 1]

const BOX_W = 1.18
const BOX_H = 0.88
const BOX_D = 0.82
const BOX_BEVEL = 0.1
const BOX_CENTER_Y = 0.42
const PLUG_BOTTOM_Y = BOX_CENTER_Y - BOX_H * 0.5 - 0.055
const ROPE_MIN_LEN = 0.3
const ROPE_MAX_LEN = 1.42
const ROPE_RADIUS = 0.032
const BOX_REST_TILT_X = 0.11
const TOTAL_MORTAR_TUBES = 22
const HOLE_LIP_HEIGHT = 0.022

/* Staggered 4-row real firework cake mortar layout (5 + 6 + 5 + 6 = 22 tubes)
 * Ordered from front-center outward to back-row wings so increasing the rope
 * symmetrically fills the top of the box. */
interface MortarTubeSlot {
  x: number
  z: number
  targetHeight: number
}

const MORTAR_TUBE_SLOTS: MortarTubeSlot[] = (() => {
  const rows = [
    { count: 5, z: 0.24, height: 0.09 },
    { count: 6, z: 0.08, height: 0.12 },
    { count: 5, z: -0.08, height: 0.155 },
    { count: 6, z: -0.24, height: 0.19 },
  ]
  const pitchX = 0.148
  const raw: Array<MortarTubeSlot & { sortScore: number }> = []
  rows.forEach((row, rowIdx) => {
    const startX = -((row.count - 1) * pitchX) * 0.5
    for (let c = 0; c < row.count; c++) {
      const x = startX + c * pitchX
      // Prefer front-center first, then expand left/right and back row by row
      const sortScore = rowIdx * 0.36 + Math.abs(x) * 2.1
      raw.push({ x, z: row.z, targetHeight: row.height, sortScore })
    }
  })
  raw.sort((a, b) => a.sortScore - b.sortScore)
  return raw.map(({ x, z, targetHeight }) => ({ x, z, targetHeight }))
})()
/* Exact shell count launched per rope length level (1..16) */
const LEVEL_SHELL_COUNTS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 22,
] as const

const PLURAL_RULES = new Intl.PluralRules("en-US")

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

function getBurstCount(level: number): number {
  return LEVEL_SHELL_COUNTS[clamp(Math.round(level) - 1, 0, LEVEL_SHELL_COUNTS.length - 1)]
}

function formatBurstAccessible(count: number): string {
  return `${count} ${PLURAL_RULES.select(count) === "one" ? "burst" : "bursts"}`
}

function getRopeLengthForLevel(level: number): number {
  const t = (clamp(level, MIN_LEVEL, MAX_LEVEL) - MIN_LEVEL) / (MAX_LEVEL - MIN_LEVEL)
  return ROPE_MIN_LEN + (ROPE_MAX_LEN - ROPE_MIN_LEN) * t
}

interface ColorRGB {
  r: number
  g: number
  b: number
}

interface PyrotechnicPalette {
  outer: ColorRGB
  pistil: ColorRGB
  tail: ColorRGB
  lightOuter: ColorRGB
  lightPistil: ColorRGB
  lightTail: ColorRGB
}

function hexToRgb(hex: string): ColorRGB {
  const n = parseInt(hex.replace("#", ""), 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

function mixRgb(a: ColorRGB, b: ColorRGB, t: number): ColorRGB {
  const k = clamp(t, 0, 1)
  return {
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  }
}

const WHITE_RGB: ColorRGB = { r: 255, g: 248, b: 232 }
const EMBER_DEEP: ColorRGB = { r: 168, g: 46, b: 14 }
const GOLD_SPARK: ColorRGB = { r: 255, g: 210, b: 118 }
const GOLD_DARK: ColorRGB = { r: 184, g: 92, b: 12 }
const FLAME_ORANGE: ColorRGB = { r: 255, g: 126, b: 42 }
const FLAME_DARK: ColorRGB = { r: 210, g: 64, b: 18 }

/* Authentic mineral-salt firework chemistry pairings (natural warmth, never flat neon) */
const PALETTES: PyrotechnicPalette[] = [
  // Charcoal Kamuro Gold + Titanium White pistil
  {
    outer: hexToRgb("#FFCA72"),
    pistil: hexToRgb("#FFF0CE"),
    tail: hexToRgb("#D97A2B"),
    lightOuter: hexToRgb("#B86B0A"),
    lightPistil: hexToRgb("#92400E"),
    lightTail: hexToRgb("#9A3412"),
  },
  // Strontium Ruby-Crimson + Warm Champagne inner core
  {
    outer: hexToRgb("#FF5A4E"),
    pistil: hexToRgb("#FFD89A"),
    tail: hexToRgb("#B83226"),
    lightOuter: hexToRgb("#BE123C"),
    lightPistil: hexToRgb("#B45309"),
    lightTail: hexToRgb("#9F1239"),
  },
  // Copper Aqua-Teal + Golden Sodium inner pistil
  {
    outer: hexToRgb("#4BD7CF"),
    pistil: hexToRgb("#FFD074"),
    tail: hexToRgb("#2E8E9E"),
    lightOuter: hexToRgb("#0F766E"),
    lightPistil: hexToRgb("#B45309"),
    lightTail: hexToRgb("#115E59"),
  },
  // Champagne Silver Titanium + Warm Amber ember tips
  {
    outer: hexToRgb("#F5EBD8"),
    pistil: hexToRgb("#FFAE57"),
    tail: hexToRgb("#C89B62"),
    lightOuter: hexToRgb("#475569"),
    lightPistil: hexToRgb("#B45309"),
    lightTail: hexToRgb("#64748B"),
  },
  // Potassium Soft Violet + Pale Rose-Gold center
  {
    outer: hexToRgb("#B990FF"),
    pistil: hexToRgb("#FFBE8C"),
    tail: hexToRgb("#7A52C4"),
    lightOuter: hexToRgb("#6D28D9"),
    lightPistil: hexToRgb("#C2410C"),
    lightTail: hexToRgb("#5B21B6"),
  },
  // Barium Soft Emerald-Mint + Warm Ivory sparks
  {
    outer: hexToRgb("#5CE0A0"),
    pistil: hexToRgb("#FFE8B0"),
    tail: hexToRgb("#2E996B"),
    lightOuter: hexToRgb("#047857"),
    lightPistil: hexToRgb("#B45309"),
    lightTail: hexToRgb("#065F46"),
  },
  // Sunset Coral-Peach + Deep Amber tail
  {
    outer: hexToRgb("#FF8D57"),
    pistil: hexToRgb("#FFE9B8"),
    tail: hexToRgb("#C84E24"),
    lightOuter: hexToRgb("#C2410C"),
    lightPistil: hexToRgb("#92400E"),
    lightTail: hexToRgb("#9A3412"),
  },
]

/* ---------------------------------------------------------------------------
 * Seeded Noise & Sobel Normal Map Generation
 * ------------------------------------------------------------------------- */

function hash2(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash2(xi, yi)
  const b = hash2(xi + 1, yi)
  const c = hash2(xi, yi + 1)
  const d = hash2(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let freq = 1
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * freq, y * freq) * amp
    freq *= 2.04
    amp *= 0.5
  }
  return sum
}

function heightfieldToNormalCanvas(
  heights: Float32Array,
  size: number,
  strength: number
): HTMLCanvasElement {
  const c = document.createElement("canvas")
  c.width = size
  c.height = size
  const ctx = c.getContext("2d")!
  const img = ctx.createImageData(size, size)
  const data = img.data

  const at = (x: number, y: number) => {
    const wx = ((x % size) + size) % size
    const wy = ((y % size) + size) % size
    return heights[wy * size + wx]
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = at(x - 1, y - 1)
      const l = at(x - 1, y)
      const bl = at(x - 1, y + 1)
      const t = at(x, y - 1)
      const b = at(x, y + 1)
      const tr = at(x + 1, y - 1)
      const r = at(x + 1, y)
      const br = at(x + 1, y + 1)

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength
      const dz = 1.0
      const invLen = 1 / Math.hypot(dx, dy, dz)

      const idx = (y * size + x) * 4
      data[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255)
      data[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255)
      data[idx + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255)
      data[idx + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

/* ---------------------------------------------------------------------------
 * Rounded & Slightly Powder-Packed Bomb Box Geometry (Preserved From Approved Box)
 * ------------------------------------------------------------------------- */

function createRoundedPackedBoxGeometry(
  w: number,
  h: number,
  d: number,
  radius: number,
  segments = 18
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d, segments, segments, segments)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const hx = w * 0.5 - radius
  const hy = h * 0.5 - radius
  const hz = d * 0.5 - radius
  const v = new THREE.Vector3()
  const inner = new THREE.Vector3()

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    inner.set(clamp(v.x, -hx, hx), clamp(v.y, -hy, hy), clamp(v.z, -hz, hz))
    const dir = v.clone().sub(inner)
    const len = dir.length()
    if (len > 0.0001) {
      dir.multiplyScalar(radius / len)
      v.copy(inner).add(dir)
    }
    const nx = v.x / (w * 0.5)
    const ny = v.y / (h * 0.5)
    const nz = v.z / (d * 0.5)
    const bulgeX = 1 - Math.min(1, ny * ny + nz * nz) * 0.5
    const bulgeY = 1 - Math.min(1, nx * nx + nz * nz) * 0.5
    const bulgeZ = 1 - Math.min(1, nx * nx + ny * ny) * 0.5
    v.x += Math.sign(v.x) * Math.max(0, bulgeX) * 0.018 * (Math.abs(nx) > 0.6 ? 1 : 0)
    v.y += Math.sign(v.y) * Math.max(0, bulgeY) * 0.014 * (Math.abs(ny) > 0.6 ? 1 : 0)
    v.z += Math.sign(v.z) * Math.max(0, bulgeZ) * 0.024 * (Math.abs(nz) > 0.6 ? 1 : 0)
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  geo.computeVertexNormals()
  return geo
}

/* ---------------------------------------------------------------------------
 * Studio PMREM Environment Map
 * ------------------------------------------------------------------------- */

function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const envScene = new THREE.Scene()
  envScene.background = new THREE.Color(0x090808)

  const addPanel = (
    w: number,
    h: number,
    color: [number, number, number],
    pos: [number, number, number]
  ) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color[0], color[1], color[2]),
        side: THREE.DoubleSide,
      })
    )
    m.position.set(pos[0], pos[1], pos[2])
    m.lookAt(0, 0, 0)
    envScene.add(m)
    return m
  }

  const p1 = addPanel(9, 11, [2.4, 2.15, 1.85], [4.5, 4.2, 5.4])
  const p2 = addPanel(4, 12, [1.4, 1.65, 2.1], [-5.6, 2.2, -1.8])
  const p3 = addPanel(12, 8, [0.85, 0.78, 0.72], [0, 7.2, 1.2])
  const p4 = addPanel(6, 5, [0.65, 0.34, 0.22], [5.0, -3.0, 3.0])

  const rt = pmrem.fromScene(envScene, 0.045)
  pmrem.dispose()
  for (const p of [p1, p2, p3, p4]) {
    p.geometry.dispose()
    ;(p.material as THREE.Material).dispose()
  }
  return rt.texture
}

/* ---------------------------------------------------------------------------
 * Matte Fibrous Red Kraft Paper PBR Maps + Editorial Fraunces Stamp
 * ------------------------------------------------------------------------- */

interface PaperBundle {
  sideAlbedo: THREE.CanvasTexture
  frontBase: HTMLCanvasElement
  frontAlbedoCanvas: HTMLCanvasElement
  frontAlbedo: THREE.CanvasTexture
  normalTex: THREE.CanvasTexture
  roughTex: THREE.CanvasTexture
}

function buildPaperTextureSuite(isDark: boolean): PaperBundle {
  const S = 512
  const heights = new Float32Array(S * S)

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const base = fbm(x * 0.022, y * 0.022, 4) * 0.45
      const tooth = fbm(x * 0.14, y * 0.14, 3) * 0.35
      const micro = (hash2(x, y) - 0.5) * 0.16
      const ex = Math.min(x, S - 1 - x) / (S * 0.12)
      const ey = Math.min(y, S - 1 - y) / (S * 0.12)
      const edgeWrinkle = ex < 1 || ey < 1 ? fbm(x * 0.05, y * 0.05, 3) * 0.22 : 0
      heights[y * S + x] = base + tooth + micro + edgeWrinkle
    }
  }

  for (let i = 0; i < 2200; i++) {
    let fx = hash2(i, 5) * S
    let fy = hash2(i, 11) * S
    const ang = (hash2(i, 17) - 0.5) * Math.PI
    const len = 5 + hash2(i, 23) * 18
    const delta = hash2(i, 31) > 0.5 ? 0.12 : -0.09
    const dx = Math.cos(ang)
    const dy = Math.sin(ang)
    for (let s = 0; s < len; s++) {
      const px = ((Math.round(fx) % S) + S) % S
      const py = ((Math.round(fy) % S) + S) % S
      heights[py * S + px] += delta
      fx += dx
      fy += dy
    }
  }

  const normalTex = new THREE.CanvasTexture(heightfieldToNormalCanvas(heights, S, 1.9))
  normalTex.anisotropy = 8

  const roughCanvas = document.createElement("canvas")
  roughCanvas.width = S
  roughCanvas.height = S
  const rCtx = roughCanvas.getContext("2d")!
  const rImg = rCtx.createImageData(S, S)
  for (let i = 0; i < S * S; i++) {
    const rv = clamp(206 + (heights[i] - 0.45) * 44, 198, 248)
    rImg.data[i * 4] = rv
    rImg.data[i * 4 + 1] = rv
    rImg.data[i * 4 + 2] = rv
    rImg.data[i * 4 + 3] = 255
  }
  rCtx.putImageData(rImg, 0, 0)
  const roughTex = new THREE.CanvasTexture(roughCanvas)
  roughTex.anisotropy = 4

  const paintPaperAlbedo = (canvas: HTMLCanvasElement, includeKraftSeam: boolean) => {
    const ctx = canvas.getContext("2d")!
    const img = ctx.createImageData(S, S)
    const baseR = isDark ? 164 : 176
    const baseG = isDark ? 42 : 128
    const baseB = isDark ? 34 : 84

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const h = heights[y * S + x]
        const shade = (h - 0.45) * (isDark ? 38 : 34)
        const ex = Math.min(x, S - 1 - x) / (S * 0.16)
        const ey = Math.min(y, S - 1 - y) / (S * 0.16)
        const edge = Math.min(1, Math.min(ex, ey))
        const wear = (1 - edge) * (1 - edge) * (isDark ? 34 : 32)
        const idx = (y * S + x) * 4
        img.data[idx] = clamp(baseR + shade - wear, 0, 255)
        img.data[idx + 1] = clamp(baseG + shade * 0.65 - wear * 0.85, 0, 255)
        img.data[idx + 2] = clamp(baseB + shade * 0.55 - wear * 0.78, 0, 255)
        img.data[idx + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)

    for (let i = 0; i < 1800; i++) {
      const fx = hash2(i, 41) * S
      const fy = hash2(i, 43) * S
      const len = 3 + hash2(i, 47) * 14
      const ang = (hash2(i, 53) - 0.5) * Math.PI
      const bright = hash2(i, 59) > 0.52
      ctx.strokeStyle = bright
        ? isDark
          ? "rgba(225, 118, 98, 0.085)"
          : "rgba(255, 240, 214, 0.18)"
        : isDark
          ? "rgba(42, 6, 4, 0.13)"
          : "rgba(62, 36, 18, 0.18)"
      ctx.lineWidth = 0.7 + hash2(i, 61) * 0.7
      ctx.beginPath()
      ctx.moveTo(fx, fy)
      ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len)
      ctx.stroke()
    }

    if (includeKraftSeam) {
      ctx.fillStyle = isDark ? "rgba(104, 68, 42, 0.28)" : "rgba(82, 48, 24, 0.34)"
      ctx.fillRect(0, S * 0.48, S, 18)
      ctx.fillStyle = "rgba(0,0,0,0.18)"
      ctx.fillRect(0, S * 0.48, S, 2)
      ctx.fillStyle = "rgba(255,230,210,0.08)"
      ctx.fillRect(0, S * 0.48 + 18, S, 1.5)
    }

    const botGrad = ctx.createRadialGradient(S * 0.5, S * 1.02, 8, S * 0.5, S * 1.02, 120)
    botGrad.addColorStop(0, isDark ? "rgba(190, 174, 152, 0.20)" : "rgba(54, 34, 18, 0.22)")
    botGrad.addColorStop(1, "rgba(0,0,0,0)")
    ctx.fillStyle = botGrad
    ctx.fillRect(0, S * 0.72, S, S * 0.28)
  }

  const sideCanvas = document.createElement("canvas")
  sideCanvas.width = S
  sideCanvas.height = S
  paintPaperAlbedo(sideCanvas, true)
  const sideAlbedo = new THREE.CanvasTexture(sideCanvas)
  sideAlbedo.colorSpace = THREE.SRGBColorSpace
  sideAlbedo.anisotropy = 8

  const frontBase = document.createElement("canvas")
  frontBase.width = S
  frontBase.height = S
  paintPaperAlbedo(frontBase, false)

  const frontAlbedoCanvas = document.createElement("canvas")
  frontAlbedoCanvas.width = S
  frontAlbedoCanvas.height = S
  const frontAlbedo = new THREE.CanvasTexture(frontAlbedoCanvas)
  frontAlbedo.colorSpace = THREE.SRGBColorSpace
  frontAlbedo.anisotropy = 8

  return { sideAlbedo, frontBase, frontAlbedoCanvas, frontAlbedo, normalTex, roughTex }
}

/* Helper to draw tracked text cleanly across all browsers */
function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  trackingPx: number
) {
  const chars = Array.from(text)
  const widths = chars.map((ch) => ctx.measureText(ch).width)
  const totalW = widths.reduce((a, b) => a + b, 0) + trackingPx * Math.max(0, chars.length - 1)
  let x = cx - totalW * 0.5
  ctx.textAlign = "left"
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, cy)
    x += widths[i] + trackingPx
  }
}

/* Minimal centered letterpress verb stamp using Fraunces serif only */
function paintMinimalBombStamp(
  bundle: PaperBundle,
  buttonLabel: string,
  isDark: boolean
) {
  const S = bundle.frontAlbedoCanvas.width
  const ctx = bundle.frontAlbedoCanvas.getContext("2d")
  if (!ctx) return
  ctx.clearRect(0, 0, S, S)
  ctx.drawImage(bundle.frontBase, 0, 0)

  const inkRGB = isDark ? "248, 236, 214" : "134, 24, 18"
  const cx = S * 0.5
  const cy = S * 0.5

  ctx.save()
  ctx.textBaseline = "middle"

  const displayFont = fraunces.style.fontFamily
  const verb = buttonLabel.charAt(0).toUpperCase() + buttonLabel.slice(1).toLowerCase()
  const verbSize = verb.length > 7 ? 84 : 108
  ctx.font = `600 ${verbSize}px ${displayFont}, Georgia, serif`
  ctx.fillStyle = `rgba(${inkRGB}, 0.95)`
  drawTrackedText(ctx, verb, cx, cy, -0.6)
  ctx.restore()

  // Delicate weathered paper grain breakthrough specks inside stamped ink
  for (let i = 0; i < 320; i++) {
    const px = 110 + hash2(i, 73) * (S - 220)
    const py = 175 + hash2(i, 79) * (S - 350)
    ctx.fillStyle = isDark ? "rgba(154, 38, 30, 0.3)" : "rgba(176, 128, 84, 0.32)"
    ctx.fillRect(px, py, 1.6, 1.3)
  }

  bundle.frontAlbedo.needsUpdate = true
}

/* ---------------------------------------------------------------------------
 * Realistic 512px Interlocking Diamond Cross-Braid Visco Fuse Cord
 * (True over-under woven cotton plies + normal + roughness maps, zero stripes)
 * ------------------------------------------------------------------------- */

function createViscoFuseTextures(isDark: boolean): {
  albedoTex: THREE.CanvasTexture
  normalTex: THREE.CanvasTexture
  roughTex: THREE.CanvasTexture
} {
  const S = 512
  const heights = new Float32Array(S * S)
  const roughData = new Uint8ClampedArray(S * S * 4)

  const c = document.createElement("canvas")
  c.width = S
  c.height = S
  const ctx = c.getContext("2d")!
  const img = ctx.createImageData(S, S)

  // Match the bomb box's rich matte brick-red cotton palette (with crisp black-sky readability)
  const baseR = isDark ? 196 : 174
  const baseG = isDark ? 56 : 38
  const baseB = isDark ? 42 : 28

  for (let y = 0; y < S; y++) {
    const v = y / S
    for (let x = 0; x < S; x++) {
      const u = x / S
      // 4x4 seamless interlocking diagonal diamond braid waves
      const phA = (u * 4 + v * 4) * Math.PI * 2
      const phB = (u * 4 - v * 4) * Math.PI * 2
      const strandA = 0.5 + 0.5 * Math.cos(phA)
      const strandB = 0.5 + 0.5 * Math.cos(phB)

      // Over-under woven checker determines which strand rides on top at every intersection
      const cellX = Math.floor((u * 4 + v * 4) * 1.0)
      const cellY = Math.floor((u * 4 - v * 4) * 1.0)
      const aOnTop = ((cellX + cellY) & 1) === 0
      const topWave = aOnTop ? strandA : strandB
      const botWave = aOnTop ? strandB : strandA

      // Rounded yarn crown profile with soft natural crossover AO (woven look, zero polka dots)
      const braidH = Math.pow(topWave, 0.58) * 0.72 + Math.pow(botWave, 0.85) * 0.14
      const seamAO = clamp(0.56 + Math.pow(Math.max(strandA, strandB), 0.72) * 0.44, 0.52, 1.0)

      // Fine directional spun cotton sub-threads running along the active top strand
      const subCoord = aOnTop ? (u * 4 + v * 4) : (u * 4 - v * 4)
      const subCross = aOnTop ? (u * 4 - v * 4) : (u * 4 + v * 4)
      const yarnTwist = Math.sin(subCross * Math.PI * 2 * 5.0 + subCoord * 3.5) * 0.055

      // Organic cotton pulp slub & subtle wax mottling
      const slub = (fbm(u * 26, v * 26, 3) - 0.5) * 0.16
      const micro = (hash2(x, y) - 0.5) * 0.065

      const h = clamp(braidH + yarnTwist + slub + micro, 0, 1)
      heights[y * S + x] = h

      // Sparse unbleached cotton fiber flecks tucked naturally into individual plies
      const fleck = hash2(Math.floor(x / 2), Math.floor(y / 2)) > 0.992 && braidH > 0.55

      // Valleys are deep oxblood-crimson; crowns catch warm dusty terracotta-red light
      const shade = (h - 0.48) * 74
      const r = (fleck ? 214 : baseR) + shade
      const g = (fleck ? 174 : baseG) + shade * 0.46
      const b = (fleck ? 140 : baseB) + shade * 0.36

      const idx = (y * S + x) * 4
      img.data[idx] = clamp(r * seamAO, 0, 255)
      img.data[idx + 1] = clamp(g * seamAO, 0, 255)
      img.data[idx + 2] = clamp(b * seamAO, 0, 255)
      img.data[idx + 3] = 255

      // Roughness: dead-matte valleys (~0.94) vs subtly waxed raised cotton yarn crowns (~0.64)
      const rv = clamp(240 - Math.pow(topWave, 0.7) * 76 + micro * 35, 158, 248)
      roughData[idx] = rv
      roughData[idx + 1] = rv
      roughData[idx + 2] = rv
      roughData[idx + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)

  const albedoTex = new THREE.CanvasTexture(c)
  albedoTex.colorSpace = THREE.SRGBColorSpace
  albedoTex.wrapS = THREE.RepeatWrapping
  albedoTex.wrapT = THREE.RepeatWrapping
  albedoTex.anisotropy = 8

  const normalTex = new THREE.CanvasTexture(heightfieldToNormalCanvas(heights, S, 2.35))
  normalTex.wrapS = THREE.RepeatWrapping
  normalTex.wrapT = THREE.RepeatWrapping
  normalTex.anisotropy = 8

  const roughCanvas = document.createElement("canvas")
  roughCanvas.width = S
  roughCanvas.height = S
  const rCtx = roughCanvas.getContext("2d")!
  rCtx.putImageData(new ImageData(roughData, S, S), 0, 0)
  const roughTex = new THREE.CanvasTexture(roughCanvas)
  roughTex.wrapS = THREE.RepeatWrapping
  roughTex.wrapT = THREE.RepeatWrapping
  roughTex.anisotropy = 4

  return { albedoTex, normalTex, roughTex }
}

function createViscoBurnShaderMaterial(
  albedoTex: THREE.CanvasTexture,
  normalTex: THREE.CanvasTexture,
  roughTex: THREE.CanvasTexture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: albedoTex },
      uNormal: { value: normalTex },
      uRough: { value: roughTex },
      uBurnFront: { value: 1.05 },
      uTime: { value: 0 },
      uLightDir: { value: new THREE.Vector3(0.45, 0.56, 0.69).normalize() },
      uRimDir: { value: new THREE.Vector3(-0.78, 0.25, 0.25).normalize() },
      uEmberPos: { value: new THREE.Vector3(0, -1, 0) },
      uEmberStrength: { value: 0.0 },
      uUvRepeatX: { value: 4.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform sampler2D uNormal;
      uniform sampler2D uRough;
      uniform float uBurnFront;
      uniform float uTime;
      uniform vec3 uLightDir;
      uniform vec3 uRimDir;
      uniform vec3 uEmberPos;
      uniform float uEmberStrength;
      uniform float uUvRepeatX;

      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vWorldPos;

      void main() {
        // Uneven jagged burning edge so the cord looks eaten away naturally (never a straight razor cut)
        float edgeNoise =
          sin(vUv.y * 37.7 + uTime * 2.4) * 0.011 +
          sin(vUv.y * 18.85 - uTime * 1.6) * 0.009 +
          sin(vUv.y * 62.8 + vUv.x * 40.0) * 0.004;
        float burnEdge = uBurnFront + (uBurnFront < 1.01 ? edgeNoise : 0.0);
        if (vUv.x > burnEdge + 0.048) {
          discard;
        }

        vec2 tUv = vec2(vUv.x * uUvRepeatX, vUv.y);
        vec3 baseCol = texture2D(uMap, tUv).rgb;
        vec3 nMap = texture2D(uNormal, tUv).rgb * 2.0 - 1.0;
        float rough = texture2D(uRough, tUv).r;

        vec3 n = normalize(vNormalW + nMap * 0.42);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);

        // Realistic matte cotton wrap-diffuse + subtle waxed crown sheen (roughness-gated!)
        float ndl = dot(n, uLightDir);
        float diff = max(0.0, (ndl + 0.56) / 1.56);
        float rim = pow(1.0 - max(dot(n, viewDir), 0.0), 2.35);
        float gloss = max(0.0, 1.0 - rough);
        float spec = pow(max(dot(reflect(-uLightDir, n), viewDir), 0.0), 10.0 + gloss * 28.0) * (0.06 + gloss * 0.32);
        float topAO = smoothstep(0.0, 0.075, vUv.x);

        vec3 col = baseCol * (0.38 + diff * 0.78) * (0.58 + 0.42 * topAO);
        col += mix(baseCol, vec3(0.98, 0.78, 0.66), 0.38) * rim * (0.32 + 0.34 * max(dot(n, uRimDir), 0.0)) * (0.55 + 0.45 * gloss);
        col += vec3(1.0, 0.9, 0.8) * spec;

        // Warm climbing ember bounce along unburned cord near the flame
        float dE = length(vWorldPos - uEmberPos);
        float glow = uEmberStrength / (1.0 + dE * dE * 16.0);
        col += baseCol * vec3(1.0, 0.54, 0.16) * glow * 2.2;

        // Wide heat-blistered brown/black scorched crust + glowing cracked coals + flaking ash
        float dist = vUv.x - burnEdge;
        if (uBurnFront < 1.01) {
          float pulse = 0.78 + 0.22 * sin(uTime * 36.0 + vUv.y * 19.0) + 0.1 * sin(uTime * 61.0);
          float crack = 0.5 + 0.5 * sin(vUv.y * 50.26 + vUv.x * 160.0 + uTime * 4.5);

          // Heat darkening well ahead of the charred coal line
          float heatDark = smoothstep(-0.11, -0.02, dist);
          col = mix(col, vec3(0.18, 0.06, 0.03), heatDark * 0.68);

          // Matte charred black carbon band
          float charBand = smoothstep(-0.045, -0.004, dist);
          col = mix(col, vec3(0.035, 0.026, 0.022), charBand * 0.94);

          // Glowing orange-gold coal cracks right along the jagged burning rim
          float rimCoal = exp(-pow((dist + 0.003) * 58.0, 2.0));
          float coalHot = rimCoal * (0.65 + crack * 0.55) * pulse;
          vec3 emberCol = mix(vec3(0.95, 0.2, 0.02), vec3(1.0, 0.86, 0.42), clamp(coalHot * 0.9, 0.0, 1.0));
          col += emberCol * coalHot * 2.4;

          // Trailing crumbling ash glow behind the rim
          if (dist > 0.006) {
            float ashMask = smoothstep(0.048, 0.008, dist);
            vec3 ashCol = mix(vec3(0.06, 0.055, 0.055), vec3(0.85, 0.22, 0.03), crack * 0.55 * pulse);
            col = mix(col, ashCol, ashMask * 0.92);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.FrontSide,
  })
}

/* ---------------------------------------------------------------------------
 * Verlet Hanging Rope Physics Solver
 * ------------------------------------------------------------------------- */

interface RopeNode {
  x: number
  y: number
  z: number
  ox: number
  oy: number
  oz: number
}

function createVerletNodes(length: number): RopeNode[] {
  const segLen = length / (ROPE_NODES - 1)
  return Array.from({ length: ROPE_NODES }, (_, i) => {
    const t = i / (ROPE_NODES - 1)
    // Gentle organic S-drape reminiscent of real coiled-then-unrolled visco fuse
    const x = Math.sin(t * Math.PI * 1.4) * 0.045 * t
    const y = PLUG_BOTTOM_Y - i * segLen
    const z = Math.cos(t * Math.PI) * 0.015 * t
    return { x, y, z, ox: x, oy: y, oz: z }
  })
}

function stepVerletRope(
  nodes: RopeNode[],
  anchorX: number,
  anchorY: number,
  anchorZ: number,
  targetLength: number,
  dt: number,
  time: number,
  isDragging: boolean,
  dragTarget: THREE.Vector3 | null,
  reducedMotion: boolean
) {
  const n = nodes.length
  const segLen = targetLength / (n - 1)
  const damping = 0.946
  const grav = reducedMotion ? 0 : -15.8
  const breeze = reducedMotion ? 0 : Math.sin(time * 1.05) * 0.24 + Math.sin(time * 2.1) * 0.1

  for (let i = 1; i < n; i++) {
    const p = nodes[i]
    const vx = (p.x - p.ox) * damping
    const vy = (p.y - p.oy) * damping
    const vz = (p.z - p.oz) * damping
    p.ox = p.x
    p.oy = p.y
    p.oz = p.z

    const swayMask = i / (n - 1)
    p.x += vx + breeze * swayMask * dt * dt * 2.1
    p.y += vy + grav * dt * dt
    p.z += vz + Math.cos(time * 0.8 + i * 0.22) * 0.07 * swayMask * dt * dt
  }

  if (isDragging && dragTarget) {
    const tip = nodes[n - 1]
    tip.x += (dragTarget.x - tip.x) * 0.58
    tip.y += (dragTarget.y - tip.y) * 0.68
    tip.z += (dragTarget.z - tip.z) * 0.5
  }

  for (let iter = 0; iter < 12; iter++) {
    nodes[0].x = anchorX
    nodes[0].y = anchorY
    nodes[0].z = anchorZ
    for (let i = 0; i < n - 1; i++) {
      const a = nodes[i]
      const b = nodes[i + 1]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dz = b.z - a.z
      const d = Math.hypot(dx, dy, dz) || 0.0001
      const diff = (d - segLen) / d
      if (i === 0) {
        b.x -= dx * diff
        b.y -= dy * diff
        b.z -= dz * diff
      } else {
        a.x += dx * diff * 0.5
        a.y += dy * diff * 0.5
        a.z += dz * diff * 0.5
        b.x -= dx * diff * 0.5
        b.y -= dy * diff * 0.5
        b.z -= dz * diff * 0.5
      }
    }
  }
}

/* ---------------------------------------------------------------------------
 * Physically Based 3D-Projected Pyrotechnic Firework Engine
 * - True 3D spherical/Fibonacci velocity distribution projected with depth
 * - Quadratic aerodynamic drag (dv/dt = -k |v| v + g) -> explosive stop & weep!
 * - Ultra-fine tapered filament tails + crackling secondary dragon-egg pops
 * - ZERO flat rings, ZERO hollow neon donuts, ZERO drawn shockwave circles
 * ------------------------------------------------------------------------- */

type RealShellKind =
  | "chrysanthemum"
  | "kamuro"
  | "peony-pistil"
  | "crackle-willow"
  | "brocade-palm"

interface TrailPt {
  x: number
  y: number
}

interface RealShell {
  x: number
  y: number
  startX: number
  startY: number
  targetX: number
  targetY: number
  age: number
  flightDuration: number
  kind: RealShellKind
  palette: PyrotechnicPalette
  depthScale: number
  scale: number
  delay: number
  hasLaunched: boolean
  holeIndex: number
  trail: TrailPt[]
}

interface RealParticle {
  // 3D position relative to world screen burst origin (x/y in screen px, z in depth px)
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  maxAge: number
  gravity: number
  dragCoeff: number // Quadratic air drag coefficient (~0.0045 - 0.0085)
  thickness: number
  baseRGB: ColorRGB
  tailRGB: ColorRGB
  coolRGB: ColorRGB
  trail: TrailPt[]
  maxTrail: number
  strobe: boolean
  strobeFreq: number
  strobePhase: number
  crackleSplit: boolean
  hasCrackled: boolean
  shedEmbers: boolean
  isSmoke: boolean
  isSpark: boolean
  isSubCrackle: boolean
  depthAlpha: number
  hotTipFrac: number
}

interface SoftGlowFlash {
  x: number
  y: number
  age: number
  maxAge: number
  radius: number
  colorRGB: ColorRGB
  strength: number
}

interface LayerState {
  shells: RealShell[]
  particles: RealParticle[]
  flashes: SoftGlowFlash[]
  width: number
  height: number
  dpr: number
  rafId: number
  lastTime: number
  running: boolean
  reducedMotion: boolean
  effectiveSky: "dark" | "light"
  spriteCache: Map<string, HTMLCanvasElement>
  getHoleOrigin?: (holeIndex: number) => { x: number; y: number }
  onHoleLaunch?: (holeIndex: number, x: number, y: number) => void
  audio?: FireworkAudioEngine | null
}

function getSoftSprite(
  cache: Map<string, HTMLCanvasElement>,
  key: string,
  rgb: ColorRGB,
  coreWhite: boolean
): HTMLCanvasElement | null {
  const cached = cache.get(key)
  if (cached) return cached
  if (typeof document === "undefined") return null
  const size = 64
  const c = document.createElement("canvas")
  c.width = size
  c.height = size
  const ctx = c.getContext("2d")
  if (!ctx) return null
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  if (coreWhite) {
    g.addColorStop(0, "rgba(255,252,240,1)")
    g.addColorStop(0.18, `rgba(${rgb.r},${rgb.g},${rgb.b},0.82)`)
    g.addColorStop(0.45, `rgba(${rgb.r},${rgb.g},${rgb.b},0.18)`)
    g.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`)
  } else {
    g.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0.55)`)
    g.addColorStop(0.32, `rgba(${rgb.r},${rgb.g},${rgb.b},0.20)`)
    g.addColorStop(0.68, `rgba(${rgb.r},${rgb.g},${rgb.b},0.05)`)
    g.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`)
  }
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  cache.set(key, c)
  return c
}

function getSmokeSprite(cache: Map<string, HTMLCanvasElement>): HTMLCanvasElement | null {
  const cached = cache.get("smoke-puff")
  if (cached) return cached
  if (typeof document === "undefined") return null
  const c = document.createElement("canvas")
  c.width = 64
  c.height = 64
  const ctx = c.getContext("2d")
  if (!ctx) return null
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32)
  g.addColorStop(0, "rgba(198,194,190,0.28)")
  g.addColorStop(0.5, "rgba(166,162,158,0.12)")
  g.addColorStop(1, "rgba(140,138,136,0)")
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  cache.set("smoke-puff", c)
  return c
}

/* Uniform random 3D unit sphere vector with organic clumping jitter */
function randomSphereDir(): { x: number; y: number; z: number } {
  const u = Math.random() * 2 - 1
  const phi = Math.random() * Math.PI * 2
  const r = Math.sqrt(Math.max(0, 1 - u * u))
  return { x: r * Math.cos(phi), y: u, z: r * Math.sin(phi) }
}

function pushParticle(state: LayerState, p: RealParticle) {
  if (state.particles.length >= MAX_ACTIVE_PARTICLES) {
    const idx = state.particles.findIndex((x) => x.isSpark || x.isSmoke || x.isSubCrackle)
    if (idx >= 0) state.particles.splice(idx, 1)
    else state.particles.shift()
  }
  state.particles.push(p)
}

/* Volumetric Turbulent GLSL Flame Plume (replaces flat white sphere dot!) */
function createFlameShaderMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p *= 2.08;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        if (uIntensity <= 0.005) discard;

        // Place ignition coal around (0.5, 0.24) so licking flame rises up around the burning cord end
        vec2 p = vec2((vUv.x - 0.5) * 2.15, (vUv.y - 0.22) * 1.45);
        float sway = sin(uTime * 19.0 + p.y * 5.0) * 0.14 * max(0.0, p.y);
        vec2 q = vec2(p.x + sway, p.y);

        // Rising convective multi-octave turbulence
        float n1 = fbm(vec2(q.x * 3.1, q.y * 2.7 - uTime * 7.8));
        float n2 = fbm(vec2(q.x * 6.2 + 4.3, q.y * 5.4 - uTime * 12.2));
        float turb = n1 * 0.65 + n2 * 0.35;

        // Teardrop silhouette narrowing upward into irregular flickering tongues
        float taper = mix(1.05, 0.22, clamp(q.y / 1.08, 0.0, 1.0));
        float baseDist = length(vec2(q.x / max(0.14, taper), (q.y - 0.08) * 1.12));
        float shape = 1.0 - smoothstep(0.18, 0.88, baseDist + (turb - 0.45) * 0.62);

        // Tight sputter core right at the burning nitrate seam
        float core = exp(-dot(p * vec2(3.6, 4.2), p * vec2(3.6, 4.2)));
        float heat = clamp(shape * 0.92 + core * 0.85, 0.0, 1.0);

        // Authentic blackbody flame gradient: deep crimson fringe -> orange -> amber -> white-gold core
        vec3 col = mix(vec3(0.65, 0.09, 0.01), vec3(1.0, 0.32, 0.03), smoothstep(0.05, 0.38, heat));
        col = mix(col, vec3(1.0, 0.72, 0.16), smoothstep(0.35, 0.72, heat));
        col = mix(col, vec3(1.0, 0.97, 0.84), smoothstep(0.76, 1.0, heat));

        // Faint soft cool-blue outer oxygen kiss right beneath the ember
        float blueKiss = exp(-dot(vec2(p.x * 3.4, (p.y + 0.06) * 5.2), vec2(p.x * 3.4, (p.y + 0.06) * 5.2)));
        col += vec3(0.14, 0.28, 0.95) * blueKiss * 0.12;

        // Subtle restrained ambient heat glow halo (minimal, zero oversized orange cloud)
        float halo = exp(-dot(p * 1.9, p * 1.9)) * 0.12;
        col += vec3(1.0, 0.44, 0.08) * halo;

        float alpha = clamp((shape * 0.9 + halo) * uIntensity, 0.0, 1.0);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * alpha * 0.92, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
}

function spawnFuseSparksAndSmoke(
  state: LayerState,
  x: number,
  y: number,
  count: number,
  includeSmoke = true
) {
  if (state.reducedMotion) return
  const isLight = state.effectiveSky === "light"
  for (let i = 0; i < count; i++) {
    // Minimal delicate sparkler needles (75%) + tiny warm embers (25%)
    const isJet = Math.random() < 0.75
    const a = isJet
      ? rand(Math.PI * 0.16, Math.PI * 0.84) + rand(-0.68, 0.68)
      : rand(-Math.PI * 0.8, Math.PI * 0.8)
    const spd = isJet ? rand(72, 195) : rand(28, 92)
    const hot = isJet ? Math.random() < 0.62 : Math.random() < 0.2
    pushParticle(state, {
      x: x + rand(-1.5, 1.5),
      y: y + rand(-1.5, 1.5),
      z: 0,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd * (isJet ? 0.76 : 0.6) - rand(8, 34),
      vz: 0,
      age: 0,
      maxAge: isJet ? rand(0.12, 0.26) : rand(0.22, 0.4),
      gravity: isJet ? 440 : 320,
      dragCoeff: isJet ? 0.0054 : 0.008,
      thickness: isJet ? rand(0.65, 1.1) : rand(0.85, 1.3),
      baseRGB: isLight ? (hot ? GOLD_DARK : FLAME_DARK) : hot ? WHITE_RGB : GOLD_SPARK,
      tailRGB: isLight ? FLAME_DARK : FLAME_ORANGE,
      coolRGB: EMBER_DEEP,
      trail: [{ x, y }],
      maxTrail: isJet ? 5 : 3,
      strobe: isJet ? Math.random() < 0.22 : false,
      strobeFreq: rand(26, 42),
      strobePhase: rand(0, Math.PI * 2),
      crackleSplit: false,
      hasCrackled: false,
      shedEmbers: false,
      isSmoke: false,
      isSpark: true,
      isSubCrackle: false,
      depthAlpha: 0.92,
      hotTipFrac: isJet ? 0.56 : 0.26,
    })
  }
  // Light, fleeting whisper of smoke that dissipates right above the flame
  if (includeSmoke && Math.random() < 0.22) {
    pushParticle(state, {
      x: x + rand(-2, 2),
      y: y - 3,
      z: 0,
      vx: rand(-10, 10),
      vy: rand(-42, -20),
      vz: 0,
      age: 0,
      maxAge: rand(0.42, 0.72),
      gravity: -18,
      dragCoeff: 0.016,
      thickness: rand(6, 11),
      baseRGB: WHITE_RGB,
      tailRGB: WHITE_RGB,
      coolRGB: WHITE_RGB,
      trail: [],
      maxTrail: 0,
      strobe: false,
      strobeFreq: 0,
      strobePhase: 0,
      crackleSplit: false,
      hasCrackled: false,
      shedEmbers: false,
      isSmoke: true,
      isSpark: false,
      isSubCrackle: false,
      depthAlpha: isLight ? 0.14 : 0.18,
      hotTipFrac: 0,
    })
  }
}

/* Detonate Realistic 3D-Projected Multi-Layered Pyrotechnic Shells */
function detonateRealisticShell(state: LayerState, shell: RealShell) {
  state.audio?.playShellBurst(shell.x, state.width, shell.scale, shell.depthScale)
  const isLight = state.effectiveSky === "light"
  const outer = isLight ? shell.palette.lightOuter : shell.palette.outer
  const pistil = isLight ? shell.palette.lightPistil : shell.palette.pistil
  const tail = isLight ? shell.palette.lightTail : shell.palette.tail
  const cool = isLight ? tail : EMBER_DEEP

  const s = shell.scale * shell.depthScale
  const depthAlpha = 0.68 + 0.32 * shell.depthScale
  const rmFactor = state.reducedMotion ? 0.42 : 1.0

  // Restrained flash alpha so simultaneous multi-bomb salvos keep rich saturated color
  state.flashes.push({
    x: shell.x,
    y: shell.y,
    age: 0,
    maxAge: 0.22,
    radius: 118 * s,
    colorRGB: outer,
    strength: isLight ? 0.12 : 0.16 * depthAlpha,
  })
  state.flashes.push({
    x: shell.x,
    y: shell.y,
    age: 0,
    maxAge: 0.08,
    radius: 26 * s,
    colorRGB: WHITE_RGB,
    strength: isLight ? 0.15 : 0.26 * depthAlpha,
  })

  // Faint illuminated cordite smoke cloud lingering softly behind the burst center
  if (!state.reducedMotion) {
    for (let i = 0; i < 4; i++) {
      pushParticle(state, {
        x: shell.x + rand(-12, 12) * s,
        y: shell.y + rand(-10, 10) * s,
        z: 0,
        vx: rand(-26, 26),
        vy: rand(-20, 8),
        vz: 0,
        age: 0,
        maxAge: rand(1.4, 2.3),
        gravity: -10,
        dragCoeff: 0.02,
        thickness: rand(26, 46) * s,
        baseRGB: mixRgb(outer, WHITE_RGB, 0.5),
        tailRGB: outer,
        coolRGB: outer,
        trail: [],
        maxTrail: 0,
        strobe: false,
        strobeFreq: 0,
        strobePhase: 0,
        crackleSplit: false,
        hasCrackled: false,
        shedEmbers: false,
        isSmoke: true,
        isSpark: false,
        isSubCrackle: false,
        depthAlpha: isLight ? 0.08 : 0.16 * depthAlpha,
        hotTipFrac: 0,
      })
    }
  }

  // Helper to spawn a realistic 3D-projected star cloud shell layer
  const spawnCloud = (opts: {
    count: number
    speedMin: number
    speedMax: number
    dragCoeff: number
    gravity: number
    lifeMin: number
    lifeMax: number
    thickness: number
    maxTrail: number
    col: ColorRGB
    tCol: ColorRGB
    strobeChance: number
    shedChance: number
    crackleChance: number
    yLift?: number
  }) => {
    const n = Math.max(10, Math.round(opts.count * rmFactor))
    for (let i = 0; i < n; i++) {
      const dir = randomSphereDir()
      // Add slight asymmetric burst irregularity so it feels real, never a CAD circle
      const asym = 0.88 + Math.random() * 0.24
      const spd = rand(opts.speedMin, opts.speedMax) * s * asym
      pushParticle(state, {
        x: shell.x + dir.x * 2,
        y: shell.y + dir.y * 2,
        z: 0,
        vx: dir.x * spd,
        vy: dir.y * spd + (opts.yLift ?? 0),
        vz: dir.z * spd,
        age: 0,
        maxAge: rand(opts.lifeMin, opts.lifeMax),
        gravity: opts.gravity,
        dragCoeff: opts.dragCoeff,
        // Decouple trail thickness from burst radius so larger bursts stay razor-fine (no thick streaks)
        thickness: opts.thickness * rand(0.75, 1.2) * clamp(Math.pow(s, 0.28), 0.8, 1.12),
        baseRGB: opts.col,
        tailRGB: opts.tCol,
        coolRGB: cool,
        trail: [{ x: shell.x, y: shell.y }],
        maxTrail: opts.maxTrail,
        strobe: Math.random() < opts.strobeChance,
        strobeFreq: rand(18, 36),
        strobePhase: rand(0, Math.PI * 2),
        crackleSplit: Math.random() < opts.crackleChance,
        hasCrackled: false,
        shedEmbers: Math.random() < opts.shedChance,
        isSmoke: false,
        isSpark: false,
        isSubCrackle: false,
        depthAlpha,
        hotTipFrac: rand(0.24, 0.44),
      })
    }
  }

  if (shell.kind === "kamuro") {
    // Classic Japanese golden weeping willow / kamuro (~180-215px radius, crisp separation)
    const goldMain = isLight ? GOLD_DARK : GOLD_SPARK
    const goldTail = isLight ? hexToRgb("#92400E") : hexToRgb("#D87222")
    spawnCloud({
      count: 132,
      speedMin: 235,
      speedMax: 385,
      dragCoeff: 0.0086,
      gravity: 104,
      lifeMin: 1.75,
      lifeMax: 2.45,
      thickness: 1.65,
      maxTrail: 26,
      col: goldMain,
      tCol: goldTail,
      strobeChance: 0.14,
      shedChance: 0.46,
      crackleChance: 0.05,
      yLift: -18,
    })
    spawnCloud({
      count: 34,
      speedMin: 60,
      speedMax: 150,
      dragCoeff: 0.0112,
      gravity: 86,
      lifeMin: 0.9,
      lifeMax: 1.4,
      thickness: 1.25,
      maxTrail: 11,
      col: WHITE_RGB,
      tCol: goldMain,
      strobeChance: 0.42,
      shedChance: 0.12,
      crackleChance: 0,
    })
    return
  }

  if (shell.kind === "chrysanthemum") {
    // Crisp Hanabi chrysanthemum (~165-195px radius + clear inner pistil)
    spawnCloud({
      count: 140,
      speedMin: 310,
      speedMax: 425,
      dragCoeff: 0.011,
      gravity: 74,
      lifeMin: 1.3,
      lifeMax: 1.82,
      thickness: 1.7,
      maxTrail: 22,
      col: outer,
      tCol: tail,
      strobeChance: 0.16,
      shedChance: 0.18,
      crackleChance: 0.0,
    })
    spawnCloud({
      count: 54,
      speedMin: 130,
      speedMax: 195,
      dragCoeff: 0.013,
      gravity: 68,
      lifeMin: 0.95,
      lifeMax: 1.38,
      thickness: 1.4,
      maxTrail: 12,
      col: pistil,
      tCol: outer,
      strobeChance: 0.28,
      shedChance: 0.06,
      crackleChance: 0.0,
    })
    return
  }

  if (shell.kind === "crackle-willow") {
    spawnCloud({
      count: 86,
      speedMin: 260,
      speedMax: 375,
      dragCoeff: 0.0092,
      gravity: 94,
      lifeMin: 1.05,
      lifeMax: 1.45,
      thickness: 1.7,
      maxTrail: 20,
      col: pistil,
      tCol: tail,
      strobeChance: 0.1,
      shedChance: 0.28,
      crackleChance: 0.62,
      yLift: -16,
    })
    return
  }

  if (shell.kind === "brocade-palm") {
    const frondCount = Math.max(11, Math.round(16 * rmFactor))
    const goldMain = isLight ? GOLD_DARK : GOLD_SPARK
    const goldTail = isLight ? hexToRgb("#92400E") : hexToRgb("#D87222")
    for (let i = 0; i < frondCount; i++) {
      const dir = randomSphereDir()
      const spd = rand(270, 370) * s
      const cluster = state.reducedMotion ? 1 : 3
      for (let c = 0; c < cluster; c++) {
        pushParticle(state, {
          x: shell.x + rand(-2, 2),
          y: shell.y + rand(-2, 2),
          z: 0,
          vx: dir.x * spd + rand(-18, 18),
          vy: dir.y * spd - 20 + rand(-18, 18),
          vz: dir.z * spd + rand(-18, 18),
          age: 0,
          maxAge: rand(1.45, 2.05),
          gravity: 112,
          dragCoeff: 0.0088,
          thickness: rand(1.5, 2.15) * Math.max(0.8, s * 0.9),
          baseRGB: goldMain,
          tailRGB: goldTail,
          coolRGB: cool,
          trail: [{ x: shell.x, y: shell.y }],
          maxTrail: 26,
          strobe: false,
          strobeFreq: 0,
          strobePhase: 0,
          crackleSplit: false,
          hasCrackled: false,
          shedEmbers: true,
          isSmoke: false,
          isSpark: false,
          isSubCrackle: false,
          depthAlpha,
          hotTipFrac: 0.36,
        })
      }
    }
    spawnCloud({
      count: 52,
      speedMin: 80,
      speedMax: 170,
      dragCoeff: 0.013,
      gravity: 78,
      lifeMin: 0.88,
      lifeMax: 1.32,
      thickness: 1.3,
      maxTrail: 9,
      col: outer,
      tCol: tail,
      strobeChance: 0.52,
      shedChance: 0.05,
      crackleChance: 0,
    })
    return
  }

  // peony-pistil: Clean dual-shell sphere (~160-190px radius)
  spawnCloud({
    count: 132,
    speedMin: 275,
    speedMax: 400,
    dragCoeff: 0.0118,
    gravity: 68,
    lifeMin: 1.2,
    lifeMax: 1.7,
    thickness: 1.65,
    maxTrail: 15,
    col: outer,
    tCol: tail,
    strobeChance: 0.14,
    shedChance: 0.1,
    crackleChance: 0.0,
  })
  spawnCloud({
    count: 48,
    speedMin: 88,
    speedMax: 160,
    dragCoeff: 0.0135,
    gravity: 62,
    lifeMin: 0.88,
    lifeMax: 1.3,
    thickness: 1.3,
    maxTrail: 8,
    col: pistil,
    tCol: outer,
    strobeChance: 0.4,
    shedChance: 0.04,
    crackleChance: 0.0,
  })
}

/* Launch each shell strictly from its EXACT matching mortar hole on top of the box */
function queueSkyFireworks(
  state: LayerState,
  level: number,
  bombCenterX: number,
  bombTopY: number,
  holeOrigins?: Array<{ x: number; y: number }>
) {
  const w = Math.max(320, state.width)
  const totalBursts = getBurstCount(level)
  const skyMinY = Math.max(66, Math.min(state.height * 0.12, bombTopY - 340))
  const skyMaxY = Math.max(skyMinY + 90, bombTopY - 145)
  const centerMaxY = Math.max(skyMinY + 62, bombTopY - 195)
  const skyMidY = skyMinY + (skyMaxY - skyMinY) * 0.52
  const kinds: RealShellKind[] = [
    "chrysanthemum",
    "kamuro",
    "peony-pistil",
    "crackle-willow",
    "brocade-palm",
  ]

  const addShell = (opts: {
    holeIndex: number
    targetX: number
    targetY: number
    delay?: number
    kind: RealShellKind
    scale: number
    depthScale: number
    palette?: PyrotechnicPalette
  }) => {
    if (state.shells.length >= MAX_ACTIVE_SHELLS) state.shells.shift()
    const origin = holeOrigins?.[opts.holeIndex] ?? {
      x: bombCenterX,
      y: bombTopY + 4,
    }
    const sx = origin.x
    const sy = origin.y
    const tx = clamp(opts.targetX, Math.min(88, w * 0.12), w - Math.min(88, w * 0.12))
    const ty = clamp(opts.targetY, skyMinY, skyMaxY)
    const dur = clamp(Math.hypot(tx - sx, ty - sy) / 650, 0.36, 0.84)
    state.shells.push({
      x: sx,
      y: sy,
      startX: sx,
      startY: sy,
      targetX: tx,
      targetY: ty,
      age: 0,
      flightDuration: dur,
      kind: opts.kind,
      palette: opts.palette ?? pickRandom(PALETTES),
      depthScale: opts.depthScale,
      scale: opts.scale,
      delay: opts.delay ?? 0,
      hasLaunched: false,
      holeIndex: opts.holeIndex,
      trail: [],
    })
  }

  // Level 1: crisp hero golden kamuro blooming high above center after box docks
  if (level === 1) {
    addShell({
      holeIndex: 0,
      targetX: bombCenterX + rand(-24, 24),
      targetY: rand(skyMinY + 12, centerMaxY),
      delay: 0.28,
      kind: "kamuro",
      scale: 1.38,
      depthScale: 1.08,
      palette: PALETTES[0],
    })
    return
  }

  // Level 2: crisp simultaneous left + right framing salvo
  if (level === 2) {
    const wing = Math.min(w * 0.28, 300)
    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? -1 : 1
      addShell({
        holeIndex: i,
        targetX: bombCenterX + sign * (wing + rand(-14, 18)),
        targetY: rand(skyMinY + 14, centerMaxY),
        delay: 0.42 + i * 0.07,
        kind: i === 0 ? "kamuro" : "chrysanthemum",
        scale: 1.32,
        depthScale: i === 0 ? 1.02 : 1.08,
        palette: PALETTES[i],
      })
    }
    return
  }

  // Dense, theatrical multi-bomb salvos fanning simultaneously across left / center / right (4 distinct lanes per group)
  const volleyGroups: Array<Array<{ x: number; tier: "high" | "mid" | "low" }>> = [
    [
      { x: 0.14, tier: "mid" },
      { x: 0.5, tier: "high" },
      { x: 0.86, tier: "mid" },
      { x: 0.34, tier: "low" },
    ],
    [
      { x: 0.28, tier: "high" },
      { x: 0.72, tier: "high" },
      { x: 0.12, tier: "low" },
      { x: 0.88, tier: "low" },
    ],
    [
      { x: 0.8, tier: "mid" },
      { x: 0.42, tier: "high" },
      { x: 0.62, tier: "mid" },
      { x: 0.2, tier: "high" },
    ],
    [
      { x: 0.16, tier: "high" },
      { x: 0.52, tier: "mid" },
      { x: 0.84, tier: "high" },
      { x: 0.66, tier: "low" },
    ],
  ]

  const pickTierY = (xFrac: number, tier: "high" | "mid" | "low") => {
    const isCenter = xFrac > 0.36 && xFrac < 0.64
    if (isCenter) return rand(skyMinY, centerMaxY)
    if (tier === "high") return rand(skyMinY + 4, skyMidY * 0.92)
    if (tier === "mid") return rand(skyMidY * 0.86, skyMaxY * 0.94)
    return rand(skyMidY, skyMaxY)
  }

  const startDelay = 0.42 // lets box settle smoothly at the bottom before the first hole fires
  const salvoSize = totalBursts <= 5 ? 2 : totalBursts >= 16 ? 4 : 3
  const intraStep = 0.055 // tight ripple inside each volley -> multiple shells bloom together
  const volleyGap = totalBursts >= 16 ? 0.24 : 0.28 // brisk drumbeat filling the entire sky

  let scheduled = 0
  let vIdx = 0
  while (scheduled < totalBursts) {
    const remaining = totalBursts - scheduled
    const batch = Math.min(salvoSize, remaining)
    const group = volleyGroups[vIdx % volleyGroups.length]

    for (let j = 0; j < batch; j++) {
      const i = scheduled
      const isGrand = i === totalBursts - 1 && totalBursts >= 8
      const slot = group[j % group.length]
      const xFrac = isGrand ? 0.5 : slot.x
      const tx = clamp(w * xFrac + rand(-22, 22), Math.min(86, w * 0.1), w - Math.min(86, w * 0.1))
      const ty = isGrand ? skyMinY + 10 : pickTierY(xFrac, slot.tier)
      const delay = startDelay + vIdx * volleyGap + j * intraStep + rand(0, 0.025)

      addShell({
        holeIndex: i,
        targetX: tx,
        targetY: ty,
        delay,
        kind: isGrand ? "kamuro" : kinds[(i + vIdx) % kinds.length],
        scale: isGrand ? 1.54 : rand(1.06, 1.28),
        depthScale: isGrand ? 1.1 : slot.tier === "high" ? rand(0.92, 1.06) : rand(0.84, 1.02),
        palette: isGrand ? PALETTES[0] : PALETTES[(i * 2 + vIdx) % PALETTES.length],
      })
      scheduled++
    }
    vIdx++
  }
}

/* Frame Simulation & Crisp Tapered Filament Renderer */
function stepAndDrawLayer(
  ctx: CanvasRenderingContext2D,
  state: LayerState,
  dt: number
): boolean {
  const { width, height, dpr, effectiveSky } = state
  const isLight = effectiveSky === "light"

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)

  /* 1. Soft Illuminated Cordite Smoke Wisps (Standard Alpha) */
  const smokeSprite = getSmokeSprite(state.spriteCache)
  ctx.globalCompositeOperation = "source-over"
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i]
    if (!p.isSmoke) continue
    p.age += dt
    if (p.age >= p.maxAge) {
      state.particles.splice(i, 1)
      continue
    }
    const life = p.age / p.maxAge
    const spd = Math.hypot(p.vx, p.vy)
    const drag = 1 / (1 + p.dragCoeff * spd * dt)
    p.vx *= drag
    p.vy = p.vy * drag + p.gravity * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    const rad = p.thickness * (0.72 + life * 1.45)
    if (smokeSprite) {
      ctx.globalAlpha = Math.sin(life * Math.PI) * p.depthAlpha * (1 - life * 0.45)
      ctx.drawImage(smokeSprite, p.x - rad, p.y - rad, rad * 2, rad * 2)
    }
  }

  ctx.globalCompositeOperation = isLight ? "source-over" : "lighter"

  /* 2. Soft Wide Atmospheric Burst Flash (NO Ring Outlines!) */
  for (let i = state.flashes.length - 1; i >= 0; i--) {
    const f = state.flashes[i]
    f.age += dt
    if (f.age >= f.maxAge) {
      state.flashes.splice(i, 1)
      continue
    }
    const p = f.age / f.maxAge
    const ease = 1 - Math.pow(1 - p, 2.5)
    const rad = f.radius * (0.45 + ease * 0.92)
    const sprite = getSoftSprite(
      state.spriteCache,
      `fl-${f.colorRGB.r}-${f.colorRGB.g}-${f.colorRGB.b}`,
      f.colorRGB,
      false
    )
    if (sprite) {
      ctx.globalAlpha = Math.pow(1 - p, 2.3) * f.strength
      ctx.drawImage(sprite, f.x - rad, f.y - rad, rad * 2, rad * 2)
    }
  }

  /* 3. Ascending Mortar Comets (Realistic Deceleration to Apex + Fine Sputter) */
  for (let i = state.shells.length - 1; i >= 0; i--) {
    const sh = state.shells[i]
    if (sh.delay > 0) {
      sh.delay -= dt
      continue
    }
    if (!sh.hasLaunched) {
      sh.hasLaunched = true
      const liveOrigin = state.getHoleOrigin?.(sh.holeIndex)
      if (liveOrigin) {
        sh.startX = liveOrigin.x
        sh.startY = liveOrigin.y
        sh.x = liveOrigin.x
        sh.y = liveOrigin.y
        sh.flightDuration = clamp(
          Math.hypot(sh.targetX - sh.startX, sh.targetY - sh.startY) / 720,
          0.34,
          0.78
        )
      }
      sh.trail.push({ x: sh.x, y: sh.y })
      state.onHoleLaunch?.(sh.holeIndex, sh.x, sh.y)
    }
    sh.age += dt
    const p = clamp(sh.age / sh.flightDuration, 0, 1)
    const decel = 1 - Math.pow(1 - p, 2.3)
    // Zero wobble at p=0 so every comet emerges razor-clean straight from its hole mouth
    const wobble = Math.sin(p * Math.PI * 2.2) * 5 * p * (1 - p)
    const prevX = sh.x
    const prevY = sh.y
    sh.x = sh.startX + (sh.targetX - sh.startX) * decel + wobble
    sh.y = sh.startY + (sh.targetY - sh.startY) * decel
    sh.trail.push({ x: sh.x, y: sh.y })
    if (sh.trail.length > 12) sh.trail.shift()

    // Shed tiny ascending sputtering embers
    if (!state.reducedMotion && Math.random() < 0.55) {
      pushParticle(state, {
        x: sh.x + rand(-1, 1),
        y: sh.y + rand(-1, 1),
        z: 0,
        vx: (prevX - sh.x) * 1.4 + rand(-18, 18),
        vy: (prevY - sh.y) * 1.4 + rand(8, 28),
        vz: 0,
        age: 0,
        maxAge: rand(0.18, 0.34),
        gravity: 90,
        dragCoeff: 0.01,
        thickness: rand(0.65, 1.15),
        baseRGB: isLight ? GOLD_DARK : GOLD_SPARK,
        tailRGB: EMBER_DEEP,
        coolRGB: EMBER_DEEP,
        trail: [],
        maxTrail: 0,
        strobe: false,
        strobeFreq: 0,
        strobePhase: 0,
        crackleSplit: false,
        hasCrackled: false,
        shedEmbers: false,
        isSmoke: false,
        isSpark: true,
        isSubCrackle: false,
        depthAlpha: 0.72,
        hotTipFrac: 0.4,
      })
    }

    const cometRGB = isLight ? GOLD_DARK : GOLD_SPARK
    ctx.lineCap = "round"
    for (let j = 1; j < sh.trail.length; j++) {
      const f = j / sh.trail.length
      ctx.globalAlpha = f * f * (isLight ? 0.55 : 0.72)
      ctx.strokeStyle = `rgb(${cometRGB.r},${cometRGB.g},${cometRGB.b})`
      ctx.lineWidth = Math.max(0.5, f * 1.65)
      ctx.beginPath()
      ctx.moveTo(sh.trail[j - 1].x, sh.trail[j - 1].y)
      ctx.lineTo(sh.trail[j].x, sh.trail[j].y)
      ctx.stroke()
    }
    const tip = getSoftSprite(state.spriteCache, `ct-${cometRGB.r}`, cometRGB, true)
    if (tip) {
      ctx.globalAlpha = isLight ? 0.78 : 0.94
      ctx.drawImage(tip, sh.x - 8, sh.y - 8, 16, 16)
    }

    if (p >= 1) {
      state.shells.splice(i, 1)
      detonateRealisticShell(state, sh)
    }
  }

  /* 4. True Quadratic Air-Drag Ballistic Stars & Tapered Filament Trails */
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i]
    if (p.isSmoke) continue
    p.age += dt
    if (p.age >= p.maxAge) {
      state.particles.splice(i, 1)
      continue
    }

    const life = p.age / p.maxAge
    const spd3 = Math.hypot(p.vx, p.vy, p.vz)
    // Continuous-time quadratic aerodynamic drag in seconds (dv/dt = -k * |v| * v)
    const dragFactor = 1 / (1 + p.dragCoeff * spd3 * dt)
    p.vx *= dragFactor
    p.vy = p.vy * dragFactor + p.gravity * dt
    p.vz *= dragFactor

    // Tiny subtle perspective projection factor based on depth Z
    p.z += p.vz * dt
    const persp = clamp(1 + p.z * 0.0011, 0.72, 1.24)
    p.x += p.vx * dt * persp
    p.y += p.vy * dt * persp

    if (p.maxTrail > 0) {
      p.trail.push({ x: p.x, y: p.y })
      if (p.trail.length > p.maxTrail) p.trail.shift()
    }

    // Dragon-egg crackling secondary micro-bursts near end of life!
    if (p.crackleSplit && !p.hasCrackled && life > 0.72) {
      p.hasCrackled = true
      state.flashes.push({
        x: p.x,
        y: p.y,
        age: 0,
        maxAge: 0.09,
        radius: 16,
        colorRGB: WHITE_RGB,
        strength: isLight ? 0.18 : 0.44,
      })
      const darts = state.reducedMotion ? 2 : 4
      for (let k = 0; k < darts; k++) {
        const a = rand(0, Math.PI * 2)
        const sp = rand(48, 96)
        pushParticle(state, {
          x: p.x,
          y: p.y,
          z: 0,
          vx: Math.cos(a) * sp + p.vx * 0.25,
          vy: Math.sin(a) * sp + p.vy * 0.25,
          vz: 0,
          age: 0,
          maxAge: rand(0.14, 0.28),
          gravity: 110,
          dragCoeff: 0.012,
          thickness: rand(0.75, 1.15),
          baseRGB: WHITE_RGB,
          tailRGB: isLight ? GOLD_DARK : GOLD_SPARK,
          coolRGB: EMBER_DEEP,
          trail: [{ x: p.x, y: p.y }],
          maxTrail: 5,
          strobe: true,
          strobeFreq: 38,
          strobePhase: rand(0, Math.PI * 2),
          crackleSplit: false,
          hasCrackled: false,
          shedEmbers: false,
          isSmoke: false,
          isSpark: false,
          isSubCrackle: true,
          depthAlpha: p.depthAlpha * 0.95,
          hotTipFrac: 0.65,
        })
      }
      state.particles.splice(i, 1)
      continue
    }

    // Fine charcoal ember shedding along kamuro / palm / willow weeping tails
    if (
      p.shedEmbers &&
      life > 0.15 &&
      life < 0.88 &&
      Math.random() < (isLight ? 0.06 : 0.11) &&
      state.particles.length < MAX_ACTIVE_PARTICLES - 200
    ) {
      pushParticle(state, {
        x: p.x + rand(-0.8, 0.8),
        y: p.y + rand(-0.8, 0.8),
        z: 0,
        vx: p.vx * 0.12 + rand(-14, 14),
        vy: p.vy * 0.16 + rand(8, 26),
        vz: 0,
        age: 0,
        maxAge: rand(0.16, 0.34),
        gravity: 88,
        dragCoeff: 0.016,
        thickness: rand(0.55, 0.95),
        baseRGB: isLight ? GOLD_DARK : GOLD_SPARK,
        tailRGB: EMBER_DEEP,
        coolRGB: EMBER_DEEP,
        trail: [],
        maxTrail: 0,
        strobe: Math.random() < 0.4,
        strobeFreq: rand(26, 44),
        strobePhase: rand(0, Math.PI * 2),
        crackleSplit: false,
        hasCrackled: false,
        shedEmbers: false,
        isSmoke: false,
        isSpark: true,
        isSubCrackle: false,
        depthAlpha: p.depthAlpha * 0.56,
        hotTipFrac: 0.3,
      })
    }

    // Natural luminous cooling & smooth organic burn-out fade
    let alpha = Math.pow(1 - life, 1.55) * p.depthAlpha
    if (p.strobe && life > 0.2) {
      alpha *= Math.sin(p.age * p.strobeFreq + p.strobePhase) > 0.12 ? 1.15 : 0.1
    }
    if (alpha <= 0.012) continue

    // Color ramp: hot-white ignition tip -> saturated mineral salt -> deep ember cooling
    const drawRGB = isLight
      ? life < 0.5
        ? p.baseRGB
        : mixRgb(p.baseRGB, p.tailRGB, (life - 0.5) * 2)
      : life < p.hotTipFrac * 0.42
        ? mixRgb(WHITE_RGB, p.baseRGB, life / (p.hotTipFrac * 0.42))
        : life > 0.65
          ? mixRgb(p.tailRGB, p.coolRGB, (life - 0.65) / 0.35)
          : mixRgb(p.baseRGB, p.tailRGB, (life - p.hotTipFrac * 0.42) / 0.65)

    // Delicate tapered filament tail (thin silk arc, NEVER fat fuzzy caterpillar!)
    const tLen = p.trail.length
    if (tLen >= 2) {
      ctx.lineCap = "round"
      for (let j = 1; j < tLen; j++) {
        const seg = j / tLen
        ctx.globalAlpha = Math.min(1, alpha * seg * seg * (isLight ? 0.6 : 0.8))
        const segCol = seg > 0.72 ? drawRGB : p.tailRGB
        ctx.strokeStyle = `rgb(${segCol.r},${segCol.g},${segCol.b})`
        ctx.lineWidth = Math.max(0.42, p.thickness * (0.2 + seg * 0.82) * persp)
        ctx.beginPath()
        ctx.moveTo(p.trail[j - 1].x, p.trail[j - 1].y)
        ctx.lineTo(p.trail[j].x, p.trail[j].y)
        ctx.stroke()
      }
    }

    // Crisp pinpoint star head + subtle tight optical glow sprite
    const headRad = Math.max(0.55, p.thickness * 0.68 * persp)
    if (!p.isSpark) {
      const sp = getSoftSprite(
        state.spriteCache,
        `s-${p.baseRGB.r}-${p.baseRGB.g}-${p.baseRGB.b}-${isLight ? "l" : "d"}`,
        drawRGB,
        !isLight
      )
      if (sp) {
        const halo = headRad * (isLight ? 2.4 : 4.1)
        ctx.globalAlpha = Math.min(1, alpha * (isLight ? 0.55 : 0.62))
        ctx.drawImage(sp, p.x - halo, p.y - halo, halo * 2, halo * 2)
      }
    }

    ctx.globalAlpha = Math.min(1, alpha * (p.isSpark ? 0.9 : 1.0))
    ctx.fillStyle = isLight
      ? `rgb(${drawRGB.r},${drawRGB.g},${drawRGB.b})`
      : life < p.hotTipFrac
        ? "#FFF9ED"
        : `rgb(${drawRGB.r},${drawRGB.g},${drawRGB.b})`
    ctx.beginPath()
    ctx.arc(p.x, p.y, headRad, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = "source-over"
  return state.shells.length > 0 || state.particles.length > 0 || state.flashes.length > 0
}

/* ---------------------------------------------------------------------------
 * Minimal Real Firework Audio Engine (Mixkit License - Blast + Soft Sky Pops)
 * ------------------------------------------------------------------------- */

const REAL_FIREWORK_SFX_B64 = {
  burst1: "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",
  burst2: "SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYyLjEyLjEwMgAAAAAAAAAAAAAA//s4wAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAAAZAAAV8AATExMdHR0dJycnJzExMTE7Ozs7RERERE5OTk5YWFhYYmJiYmxsbGx2dnZ2gICAgImJiYmTk5OTnZ2dnaenp6exsbGxu7u7u8TExMTOzs7O2NjY2OLi4uLs7Ozs9vb29v////8AAAAATGF2YzYyLjI4AAAAAAAAIAUAAAAAJAQAAAAAAAAAFfB7AbMGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//s4xAAACBTanlQSgAHQsGXDJNABSWIALGMY4xjH8/9DuhCTnnPIT/yEILmEA4KCYBgcwfF0ECMc7nf//yTncgcFFDgoofF3IKRAMCcH3//+IHHC8MZgRQfAY30SACkQIRigCIHRo5fL44DflMoEmCuCMkr5LppxLiYPxLfku7JqNAv5SKY5xBCV/z6CBoggeL48R5C8TxyDOEGJV/7rTmibpqYKoMOHIEvEpY2NCml//Tzd/8uJGxHIhqgam5w8pX/////0zRJAzZnSreKAwEYvAyBoKT8S//s4xAcADLjrQBzGAAlzk6n0FhgIXzIiULIfIZqRhKLAnrljRgQ18Vnl7ZXVwGb5fbfj7vPLrjw4q2sZ2taUYv9ILfRlMz8977VW+PHLpWnbUbiWIoYFM2z+r8K9zqtzl5hqdBhtr9dr3d4rHdpIAARJIKnE4RWHj1joKOKTQ0gF0jmARe81BZEWXHloSI2p9sfMY3nHd068F3JC7xMw9PS600/oFhCIBGPEBRohUIDYooVHCyKZJB8WHBJSw7arUWnDy7GbfioDUtWCWVQGCYDAjGh0nIMZ//s4xAcADDE1XSSkZfGREqw9zBjoGmSNZy8DoqOMp6w29m0aBE/WHFzHugeKACUZ8sqUMQcDwuugOatgsOelM9BBRBYsvCPKrqnVdSzIr8v7ZUiS3Uo/J8zP/m78DhxdEcK0uYe8drmbp2NTAzJpIqUCJkIyMUFEyZYAu1zMZGC4tMDEBqw8cRBFmi3i4LDpy2/7AGAydkFI2sDyu/bAgRaCyAY0L0us3c++Mx73e0+2hohml9jwWFqkAM/qCcusP0WtIN0gf/94oz/4YsAAZWcwQ8gtYEEa//s4xAWBC/zhWqeYckGGpe0o8w3gY+QLoRgIGHQQQmhvj0l2kS6Fs8Q0GJJvLLFEydrMOMo2adpor5ETy62NpsZmpwGgUgmaDigqEJo4PLajVuqGCkzJFKudBFUoOOPjDTK2MQ2un0o/0cAEgAOQeVcJVCjzZVQP5naCeoehyMwq45MHYoQMRP2Gw9Oj7h4idfTEE6MMb5+7uRn3un3fhS/8hP6FvbCenOu735af2//kmdcD+AAAI4iV4nk8KuHD5xawQTLxSBz9WTj6pQAAAjEWkipeLDiC//s4xAYAC9RPc+Y8w0GNpy5kkw12zBWt0dSKxsZzVTiFKsWmK5ynoc8LKBOGe4mCNIIlGBZpYLCIUHAALyQmiryl61ASdETpa4cZCSn8BsbPGSwcW4QWSQuVmz1xWuwibbHMoeKLQLgABCCiMf0CxZd5CsROXFkGCSJxhEUOVCUyoopI1SVZHl/SpbDki8ZjUNivd6xZOSGWsn1Wu4wtHbMknvqam620BTE8U8yZ6qsby/VP28+Nz/Mm0yQdjYNkqXRHeXcw2SJPOhrwEgBJVbVjImHDi1ua//s4xAaACo0DfYSYY/FciW009hlYDNpskOSzkSMHoFKNSNNyoZfc6olgnPJbwv0zjNhxnRDc2OUjP05fv9Ol/bD5JW8uX15vkZ7BmQJwyLGxFeww4NPR9n8POJU8gAAAAhEqYDC7XR8q0szQJuaKyPtFJyWPolB+V4T2zK060mKSw5Cs3bswFjRoQKJIJg+sSg24TS4MLU9wsqhT59ocORDAExqKKLLAaHTMTqtxrckOVLm6mFIFWUY+UFkAjMutfG20PEbCk+VFHXsL0wknKBt4LlDrO+GV//s4xBIASjitdSSYbzFImq3gkw2WvyY2RZ1TIlJwe4crSyTLc+hRwfEJAWAAUEQhPBO8ANis8LVTOhmzRH1I+r3XMkAAR3WO0SmUIDikIOeIUaIcLusI0RGJJozlZBTL53F33Fi/PeFoSIW5V0KQ/Tbz9vbvf6XKNiz0YxaBC425htqSgeWceEvw09bHW9SarKseylGsggEpFJFFQTZHFkU1iFomkVJiCRaXgahAOmo4q7o1CoPekiGDsrTeI79SHBdxqhvLkWcGBkw2cGahpkBGSkTFjQCM//s4xCGACoCfdaMYaXFLlC6wUwx+CjTC6nv+dyT7ncJfyxRIRYisgAgorTNEkGsHSVRcjh1YU06UdyLjAodURnpo2c5SVFLO8ZCBaqdTNoJPZuMZ24YTmA4ECR1IHUSEiQ3fBJhRBV7wpDd72xSsSyL2IDoxdt/30tAAAAAQSXMBRwVAUGAWOxHQqZDCggQaqiXMUREBpQNNErjXQcBUMqaT2cvNFIxj8KuKppV9QuDv7+P2uYOMnUrBkQZ+vNm+69nXv3FZ67hm5PdG//FWFaIlJNJNtJOC//s4xC+ACtxPYaSkY8lVk+70dgw+BxcFEB9Z+G5soLYywqHLZ8w35Y5vA8UnCFt60cLHIWyLrnu0oM5xig76qZu2HzJcy8PtJhF48WI3bjVawquwoFm9nydjGzLq6FYpK8UqqIAJJLKLZixxEIkGF4uNrgEecGoSY9KQerqIEbd0E3IyIFTFUcIGd1vf1pKUzlEoqepFsydnb6NTOKvDSQFkjryx4YLC7YjuOV1k2ihMcgYJP6tctgAAAKJUwHw1MKrayoUJnqRUnMhpTA2EodaJImPKaKyc//s4xDqACpTLa4SMUzFLEWto9g0opVYaawVCNDKqIDpMLHTIyNjpJDRKQmFoiWMHJJBIsPTips8w4Nv6GZxRmSr3FnkynR0VIBRG3JlOfPpzW8K8eQBhiySUYI3QRMPpqSZNRcc0yTduchG58P9jKXrd/IhRbnTzpcyLdqabFMi67jMEboDOn6Fi4dYDJ5iBxYskne8Jv/pgAQUkkpyidhdfYCwZFiM0OCyWpWuWfegeelOOiHDeJJXLONP/9pgQTEYBNneA45QCmDka45etv8KMrE6s61mU//s4xEgACgjLZwYYbTFWHuvowI7iicGPHzyEK2oWkI11njgbVq9S1OMXKcAAAAIKmAnyorhGJBmB0/EgpA2GApEACuFIyL0khQsgrFxhJLu7UPUUAqLuDaIqXL7rc+u0tV6WHa5M01ptnIz706c/VmaHNqrMf3+ayHbJd9f9Sqvl4AAUVAY+yMLIS6ZG2RjZVQ6iCkCO9ME4kmlCE7GKyOlndDcozGxHbk7P462eZ6zeB7b01mdSFDOs5F4XLlHpmwtWTMnkrWKajg8mNgNo6OyZtb/3llKg//s4xFaACsBLWUCxIUlWmSxkkw2uAAAAgoAFwQtF9UOkzATAgEQMyAQ2WbDilxoVosLUSdLyJuBIpZm+R1VrKGPyku1ISOJVMGRwak3qKJPDyhF6mqbLCr3iy4uE33pbLjCi0j5dgX9pMRAAAAIsFOUY4wbY9PIyowpBUOjVlKXFr9xevByFyUUnUilEIShrafFtSU1UaWhIbN6hs81ixC1jpUSlwGH2CrSbxxY0QNPByxr1viFF1jaiQy53/XX1YF1kBzvpEAgFARkBMuNttU6VtJrz9Sp7//s4xGIACrB7XaEkYaFTjmt01hho4xTVHpqUOzbrEtJMI7CAAeBgiEWNWlx0N0EDBAUGih42BWOIACXrn1E2ReqUo2kCpAVtT/yBIeRVZY0U2nEkkk4O8oFjyiz8McQcFyTZnP8xrhUgWGjkDhBaMNRM9URzaDtlSHNrHuRJ+q5hV4JNl4qIQbRn1oAyDJkHpsxQWQXTKOe5mrrHU1Ha6OAAAAAATw6a74uFw0KUIVCQe6H6O62reOtk8yx1W43D9MiotnouwnQjOS5HnuhGMNeEgdSaGic///s4xG4AClRxaSMkZfFFl660YI6ek+E9gQTsNGguGWDBL4mGLHgJUZQTpuQSkbKhT/Y21EVSSSW6JpQmWH6cyRErinC+vNU1X4aPAZmGoVOBYlNDGQUBIzUSwiCygDeMA5JDwmSKtaGHtFWNIA4ywRvRM65w2TDEOAc0pES0GQ6HjNyf/J3C1wmVEBAAAAAAKgFRIEoPksRZNgRDkkH5LRk+M1UPsEzyYtUqUagUs94rGS15uZXafx5Yttf07RL5M2hkResfsTiWroKJyb6DOdMuF/t32UqK//s4xH2ACri7V0SwZ4FaDCwoFgw6Sf7+Mu/+4U9xV5a1+GICASQE7xi7SAmBkXDLIFkBwusRspJdoRkMLoHpCD6YBEzFHSdXNe6NUM4p4pE488JSKUBQophZlwLQXYpz2uQWzDEmhCifdpHPcXeUmGlP5StAAAAKcH64jIQUeSmGLiejAOPpfEEsrGStVtwktC1Mv6h5mHGZ3VkHBi5aVXaHUTNuNG+kKYwp35O6Ui3SutOlrhUI2C5roxqNHvqLgCocmZQ5qbVIfzyz3xo7PvcSFgo9wrsZ//s4xIiAC1yfV6AwwclIkGtoBIw4qnfXYACCSE7xNk5TdKZHGg/Bohp+IywOKXYBtLoGkDERKjlp9ttmM+BOzO0tSphF3KEdyV8jPNiqq3L605ESqxlFTqRFGN4jcInHAGdJNhh5hNTyoHjgba5Yvd62V33x6uAAAAAAVw+YLQ8syMjmgxuKY92lFKg/lO7PNyZfFUEaQLRQLdOVQ6qJpKvHbpymVs+/XuavcgoNx3uUcGHoOGAkqqCIhatp0w1yCrGif7/f91Czv1vXk/3vJ4sgdqreQh7F//s4xJOBDN1BVuSwZdF4mqs0ww2oCTZDde//92/bKDCvEyh3JqMdQ/HMKxeHyvzxAjLJNWkqIqegDkzpAURxti7BqcKVDfQNYdmVDRmGYoIuwYKrkI+02N3TGIGjkTpk6fgje1DWlLPLTIh6OIF9fhd/hHeLMVD8xlYTT/6dvfMZ1NveFAAGz80AEw5EA2Ykg6EQmAeHQG7itJUdCuZkROjswgsusr1MqJ0g+iHJQMI5hjE/WIvCbz7LG1GKzZt+YlEIIH6qKlHxSgsfBMMGhExDRcyYIJQA//s4xJKBjWExVUeYcombnuqoww5JYNi4s1iikuOaQPBEOBQRWxn+k1ey+AAQArx8Su0gr2VvmKiVeXqCIfsoZoNUalpMiZKuGXJG2hb3o5Kg40YAajqycUnIXigtZMOy9MIJIGQmwmrhiZZYI4lMybcgyz/Iz/kyPW5Z+X3t+/T/oekRu9Dh5ONV8XnPsK/9180fLZZGBJJKco9WqiQm01jE2WSUTEwrFLNtZKtttNjFHXHymhfejZKmo6TBOIDnLYMzXzsMnzh3LZlLBz5b6LCoRLEHPdpl//s4xIsAjRC7UEMwxdGkp6oo9g1hmhQArKxN33/70hVDTn3//UMu7/+Z/61ZbEoQACQAU4P0lB8kLggJQMoUmUROAdKZCESJ72nSzKT3CJocLISQOs+1mQRY230sM4qNShQG+dC6fJ3a33mfX29+HP5P5ameTmnKiAu+d1gRqW3NKZNteJOxt21ZvL3KPvj2TqolEYQiSW4JlIfl104bXuPKzk+fcUaEdDsy557IGUnhpeTMvLwQgOEFI2dsfI4NS0r+0BNRKI0OtQUvsJIqjGdK61CnqTxf//s4xIOAC6i9XUSEdlmLoCqokw3jWfS7urJDWOgN6JRIeLiI7HtlCpm96yNWiiR0gEAAJcA/SLjoaOnz5+BQjXECZ1AumSE6opEIokgS6xrdbsFyUQCpCYYi0bZroYqRYFKER6sdhqfXcAVGaHwVV5JuffLqnZLCzVXlDIKEipK8OmU1g2Cz4d6KAAYJmAzMnj8pimEgGQoD9hUESUozxgRGyNCMHiNNswQsYacB2bIJZlkB7yvr/c5o2TiqNNs0gzKgVMlp8YDwx4QIGwCLiJ86oqGKoQCT//s4xISADCUPV0YYcNFln+mclIy4xNonls2mYxwqYWv9ZwiAILuH6wjFOnUYeIh56FQ6iAliiAMAVMtEqGqbODIUiilBqUnQyPKmUmQNymGwtLKUMnembmRzyLP4zYo8xI5o8Gi++NBdFwEGLKIwksgOJA4Di4bob+vqQAAAAoBM2XxjyPKcJOPjAImCNx0tjQ6qNEyzhuzU0gsyo1HmYzG0bSq197yblVTVfi0spbbQNmVu1/3xviSygQB04EzZoQsso5UMhMKkRY417/KHkXvaxRaAIALo//s4xIiBC0yRRkYkyVFmmakokw3YHuIEBmClMlJAOwlYSC0ByGx4jkQmMkSWGVWbtTMBdtLm20NZyXqqWXBcFA4TxnVjMVfeqR5TzIjbzFBZpbckaYaBiR0RKnPtNiGFEucofQAgA4EziGSlZeEl1SVzohRtIbrJcPoVZWgwOkGyDBUGp/KJVhqLOASaKX9GW6hZkA2V0FKCjKxg0WCahGBEK/jHD/DIWdiuUi++mk+2SMpAoqS1K0N/XUZgiqVcokdQfRzE9PGaaMojmov1QlhpEWm4ArUb//s4xJABCwSzQOYkywFOGifosw04ZFoyDkwbcJFgdqWqtm2il+sOXLV5mKqZx201VVjkeehv74bM2jKLg6CpK5NJUquq+qS0KuKgHA6jHEsAiaGWpgSHYqiSSjYxTH5NgSupQRH3zk9AMAJQMsjFFBRa5IxrJThxKzUWSokiRCSJEibNMS31VdiiRIKvK2XhJ5Iq54SqPTskme96QmUAiDCRQGIPMAxIoDEHkE0FpGnFlXFscWVcWmv9nZnqWcoWBHGihIoDECxBRZVxebn2aliyj3ppppqB//s4xJuCiuEFNsYYcolAmOUEV5h4qqq6af/+000VVVX/+00VVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//s4xKkDCmjFEAOwxcEulJGIYJqBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV",
  burst3: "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",
  burst4: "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q8CBcUttTfxJZQ+xxq8MpBWPc9nGPgK/D4YlGnigEzSpirbWgAswwim4Zi8k//s4xLkACrilSyYYablkkOioww2lksmolTZXDb9XIuoHFi48ECXhLuKoNISmp/BBBsKshGfSv9b3yKd2I/J8ZwsLDC7ILx6WONIoUaUlqsZ1M914AMB9sJgo1XAuRqDvCPE/Fk5otB2tKqZm7ARFkhGxOKZ4bKD9lCBsdllR7T0PrkFtH1Xvhdg6Fq0/TmkBD+7/OkZ8+rzjcNz8yh0k2vfLluZbef5zpRG7RjpEplUBAE0B+9OplUzMqDzQ5yDNH7uiyIJX0GFVKyySVFAIdoEAoRqyh300//s4xMMACrCJWaAwYflZEOj0Fhg0FIkZ9NMrzozWhmc8UZFRrOkVq0m/I/ItmXBgnJMFlPwaYOFqkBMNpqAAGOsaIRSCJgDQOmkhUTTZyIomkcFAJL+ZrTQmCU95atc0loKhqFAqMHLKlgaArlHqirsFus97Il7n3az3ZxFDTcr9Z3KxKkxBTUUzLjEwMKqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqgIVquVqeOUvxMSyKMzzcU5AdGhkDgfA8KE55+NK//s4xM6DCrTPNkeka0FxIuWI9g2wpVOD2URCWOlUlVkJEIQeB0HRAKzBplaNLJqThuSiFBKQ6Kir2MUMDBkOz////3YwUMDBhDkVAoYGDBByA4afgIJCorWKN/+Ki1VMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//s4xNcCChDNKseYbUEci+MIkJmCVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//s4xNGDzMUEtiekS8AAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV",
  burst5: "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",
  ignition: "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lltuSVNkc+Ig048IAZQPLAETEzIsJmJBENFIeIHjy0HHCUuKgICvBIqMLFfpvFf9H9VPSBMYbsSgkhh7YGQ6HZKZJjzgRUNUutyaOwwq1Qxo//s4xJAACwRxTyekwoFqEas0kw1c9husmDIeHCBI98rAaBQIBomTOrXSA1PAaxM86dILoPHkA1SxyxZ8xFVsVARF9v6d7jCa1NbecI0AAHQWvh+EwAvM4Rl9EVXExJ1LCtPjqq5W7q1hJ9kVTp5V6qo6+Sjd+rUznUtM8Mf7UjI+MYFTI9aiaBYCPi7FB2uGmAaaafsNPZO5ESjQGwaky1d1LRiOxYEgDckIHOBCSxJlaJmiR5KOjCCZxaqTRU5L2tcmlsWj302KzWx2UM7CTBUJUdF8a/fN//s4xJgACfRVYYYYDTFUDugYxIzg+jit5K9qNhpcQFEN+FP2EgDcqvo6Yu/fv4hcz/lnP/+b+b/uN/9qAIAMiTYMK0Dokh4ShBTHA2+FOpvyorPI3sMziRhJlmKHciFiTWggq5o5g7SI5cpaXYRUi4/YcKEcPyMivCzXnB0gVRVbZ5Sxp17Vs0mWP8Vqt/b6AWQRxxaEPrChUdKD+ITHC00ZorOwr1B9gN1BMoQPLEotAI1CjCu1SOo4AGQHebNxB8j1KMe5DKFcSVJBUeg+WFg08e0ml+rt//s4xKcCCySpPSewY8FhC+ak9JiR93RfTo/+r6oFJOSAmIcoiO44LNImZNFxEHCMA6h4CttrDRUJDgq4RDySyxV2dX2Sz4iyyvyNCnv6dP5Ys/+jRkQFPxMPwNRUIyRGcLroWiDHoh0KgIkFdILCzFkQkH6AqxSEtCg/8WSEjXfQx//Ksd/rb/HtfrInckFfxWpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//s4xK+CCojTLMwwYcE+FOSJhgxwqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq//s4xL8DBxgXImelIADuBB5IxJhQqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
} as const

type RealSfxKey = keyof typeof REAL_FIREWORK_SFX_B64
const SKY_BURST_KEYS: readonly RealSfxKey[] = ["burst1", "burst2", "burst3", "burst5"]

function decodeBase64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = window.atob(b64)
  const len = bin.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

interface FireworkAudioEngine {
  unlock: () => void
  setMuted: (muted: boolean) => void
  playIgnition: (durationSec: number) => void
  playPieceLift: (x: number, width: number) => void
  playShellBurst: (x: number, width: number, scale: number, depthScale: number) => void
  playCracklePop: (x: number, width: number) => void
  playRespawnFill: (durationSec: number) => void
  dispose: () => void
}

function createFireworkAudioEngine(initialMuted = false): FireworkAudioEngine {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let comp: DynamicsCompressorNode | null = null
  let decodePromise: Promise<void> | null = null
  let disposed = false
  const buffers: Partial<Record<RealSfxKey, AudioBuffer>> = {}

  let muted = initialMuted
  let lastBurstMs = 0
  let lastBurstIdx = -1

  const ensureContext = (): AudioContext | null => {
    if (disposed || typeof window === "undefined") return null
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AC) return null
      try {
        ctx = new AC()
      } catch {
        return null
      }
      comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -16
      comp.knee.value = 22
      comp.ratio.value = 4
      comp.attack.value = 0.004
      comp.release.value = 0.16

      master = ctx.createGain()
      master.gain.value = muted ? 0 : 0.72

      comp.connect(master)
      master.connect(ctx.destination)
    }
    return ctx
  }

  const ensureDecoded = (ac: AudioContext): Promise<void> => {
    if (!decodePromise) {
      const keys = Object.keys(REAL_FIREWORK_SFX_B64) as RealSfxKey[]
      decodePromise = Promise.all(
        keys.map(async (key) => {
          try {
            const raw = decodeBase64ToArrayBuffer(REAL_FIREWORK_SFX_B64[key])
            const decoded = await ac.decodeAudioData(raw)
            if (!disposed) buffers[key] = decoded
          } catch {
            // Ignore decode errors silently on unsupported codecs
          }
        })
      ).then(() => undefined)
    }
    return decodePromise
  }

  const connectPanned = (ac: AudioContext, node: AudioNode, x: number, width: number) => {
    if (!comp) return
    const panVal = width > 1 ? clamp((x / width - 0.5) * 1.25, -0.72, 0.72) : 0
    if (typeof ac.createStereoPanner === "function") {
      const pan = ac.createStereoPanner()
      pan.pan.value = panVal
      node.connect(pan)
      pan.connect(comp)
    } else {
      node.connect(comp)
    }
  }

  const getActive = (): AudioContext | null => {
    if (muted || disposed) return null
    const ac = ensureContext()
    if (!ac || !comp) return null
    if (ac.state === "suspended") {
      ac.resume().catch(() => {})
    }
    void ensureDecoded(ac)
    return ac
  }

  const fireBuffer = (
    ac: AudioContext,
    buf: AudioBuffer,
    opts: {
      when?: number
      offset?: number
      duration?: number
      rate?: number
      gain?: number
      x?: number
      width?: number
      lpFreq?: number
      fadeIn?: number
      fadeOut?: number
    }
  ) => {
    if (muted || disposed || !comp) return
    const src = ac.createBufferSource()
    src.buffer = buf
    const rate = opts.rate ?? 1
    src.playbackRate.value = rate

    const g = ac.createGain()
    const start = opts.when ?? ac.currentTime
    const peak = opts.gain ?? 0.5
    const fadeIn = opts.fadeIn ?? 0.005
    const fadeOut = opts.fadeOut ?? 0.14
    const dur = opts.duration ?? Math.max(0.06, (buf.duration - (opts.offset ?? 0)) / rate)

    g.gain.setValueAtTime(0.0001, start)
    g.gain.linearRampToValueAtTime(peak, start + Math.min(fadeIn, dur * 0.4))
    const outStart = Math.max(start + fadeIn, start + dur - fadeOut)
    g.gain.setValueAtTime(peak, outStart)
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur)

    if (opts.lpFreq && opts.lpFreq < 15500) {
      const lp = ac.createBiquadFilter()
      lp.type = "lowpass"
      lp.frequency.value = opts.lpFreq
      lp.Q.value = 0.6
      src.connect(lp)
      lp.connect(g)
    } else {
      src.connect(g)
    }

    connectPanned(ac, g, opts.x ?? 0.5, opts.width ?? 1)
    src.start(start, opts.offset ?? 0, Math.max(0.02, dur * rate))
  }

  const triggerBlastClickNow = (ac: AudioContext) => {
    if (muted || disposed) return
    const now = ac.currentTime
    // Crisp, aesthetic single real blast impact right on click (zero burning/crackling loop)
    const blastBuf = buffers.burst4 ?? buffers.burst1
    if (blastBuf) {
      fireBuffer(ac, blastBuf, {
        when: now,
        duration: 0.72,
        rate: 0.94,
        gain: 0.62,
        lpFreq: 9500,
        fadeIn: 0.004,
        fadeOut: 0.24,
      })
    }
    const whooshBuf = buffers.ignition
    if (whooshBuf) {
      fireBuffer(ac, whooshBuf, {
        when: now,
        offset: 0.08,
        duration: 0.42,
        rate: 1.08,
        gain: 0.26,
        lpFreq: 5200,
        fadeIn: 0.012,
        fadeOut: 0.16,
      })
    }
  }

  return {
    unlock() {
      const ac = ensureContext()
      if (!ac) return
      if (ac.state === "suspended") {
        ac.resume().catch(() => {})
      }
      void ensureDecoded(ac)
    },
    setMuted(nextMuted: boolean) {
      muted = nextMuted
      if (ctx && master) {
        master.gain.setTargetAtTime(muted ? 0 : 0.72, ctx.currentTime, 0.025)
      }
    },
    playIgnition(_durationSec: number) {
      const ac = getActive()
      if (!ac) return
      if (buffers.burst4 && buffers.ignition) {
        triggerBlastClickNow(ac)
      } else {
        void ensureDecoded(ac).then(() => {
          triggerBlastClickNow(ac)
        })
      }
    },
    playPieceLift() {
      // Intentionally silent for minimal aesthetic
    },
    playShellBurst(x: number, width: number, scale: number, depthScale: number) {
      const ac = getActive()
      if (!ac) return
      const nowMs = performance.now()
      // Soft spacing throttle so multi-burst salvos stay atmospheric & clean instead of noisy
      if (nowMs - lastBurstMs < 85) return
      lastBurstMs = nowMs

      let idx = Math.floor(Math.random() * SKY_BURST_KEYS.length)
      if (idx === lastBurstIdx) idx = (idx + 1 + Math.floor(Math.random() * (SKY_BURST_KEYS.length - 1))) % SKY_BURST_KEYS.length
      lastBurstIdx = idx
      const buf = buffers[SKY_BURST_KEYS[idx]]
      if (!buf) return

      const weight = clamp(scale * depthScale, 0.58, 1.32)
      const rate = clamp(1.06 - (weight - 0.6) * 0.28 + (Math.random() - 0.5) * 0.06, 0.84, 1.16)
      // Warm distant sky filtering so bursts feel soft, wide, and refined
      const lpFreq = 2600 + depthScale * 5600

      fireBuffer(ac, buf, {
        when: ac.currentTime,
        rate,
        gain: 0.28 + (weight - 0.58) * 0.22,
        x,
        width,
        lpFreq,
        fadeIn: 0.008,
        fadeOut: 0.26,
      })
    },
    playCracklePop() {
      // Intentionally silent (removed crackling firecracker pops)
    },
    playRespawnFill() {
      // Intentionally silent for minimal aesthetic
    },
    dispose() {
      disposed = true
      if (ctx) {
        ctx.close().catch(() => {})
        ctx = null
        master = null
        comp = null
        decodePromise = null
      }
    },
  }
}

function SoundToggleButton({
  isDark,
  soundEnabled,
  onToggle,
  embedded = false,
}: {
  isDark: boolean
  soundEnabled: boolean
  onToggle: () => void
  embedded?: boolean
}) {
  return (
    <Button
      type="button"
      variant="unstyled"
      onClick={onToggle}
      aria-label={soundEnabled ? "Mute firework sound effects" : "Unmute firework sound effects"}
      className={cn(
        embedded ? "absolute bottom-5 right-5 z-40" : "fixed bottom-5 right-5 z-40",
        "flex size-8 items-center justify-center rounded-full backdrop-blur-md cursor-pointer",
        "transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        isDark
          ? "bg-white/12 border border-white/18 text-white hover:bg-white/20"
          : "bg-zinc-900/6 border border-zinc-900/12 text-zinc-900 hover:bg-zinc-900/10"
      )}
    >
      <span className="relative inline-grid size-3.5 place-items-center">
        <Volume2
          aria-hidden="true"
          strokeWidth={1.9}
          className={cn(
            "col-start-1 row-start-1 size-3.5 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
            soundEnabled ? "opacity-100 scale-100" : "opacity-0 scale-75"
          )}
        />
        <VolumeX
          aria-hidden="true"
          strokeWidth={1.9}
          className={cn(
            "col-start-1 row-start-1 size-3.5 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
            soundEnabled ? "opacity-0 scale-75" : "opacity-100 scale-100"
          )}
        />
      </span>
    </Button>
  )
}

/* ---------------------------------------------------------------------------
 * Floating Monochrome Theme Toggle & Sky Helper
 * ------------------------------------------------------------------------- */

function ThemeToggleButton({ isDark, onToggle }: { isDark: boolean; onToggle: () => void }) {
  return (
    <Button
      type="button"
      variant="unstyled"
      onClick={onToggle}
      aria-label={isDark ? "Switch to kraft light wrapper" : "Switch to crimson dark wrapper"}
      className={cn(
        "fixed top-2.5 right-2.5 sm:top-3 sm:right-3 z-50 flex size-8 items-center justify-center rounded-full backdrop-blur-md cursor-pointer",
        "transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
        isDark
          ? "bg-white/12 border border-white/18 text-white hover:bg-white/20"
          : "bg-zinc-900/6 border border-zinc-900/12 text-zinc-900 hover:bg-zinc-900/10"
      )}
    >
      <span className="relative inline-grid size-3.5 place-items-center">
        <Sun
          aria-hidden="true"
          strokeWidth={1.9}
          className={cn(
            "col-start-1 row-start-1 size-3.5 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
            isDark ? "opacity-100 scale-100" : "opacity-0 scale-75"
          )}
        />
        <Moon
          aria-hidden="true"
          strokeWidth={1.9}
          className={cn(
            "col-start-1 row-start-1 size-3.5 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
            isDark ? "opacity-0 scale-75" : "opacity-100 scale-100"
          )}
        />
      </span>
    </Button>
  )
}

function detectEffectiveSky(
  skyMode: "auto" | "dark" | "light",
  embedded: boolean,
  el: HTMLElement | null
): "dark" | "light" {
  if (skyMode === "dark" || skyMode === "light") return skyMode
  if (!embedded || typeof window === "undefined") return "dark"
  let node: HTMLElement | null = el?.parentElement ?? null
  while (node) {
    const bg = window.getComputedStyle(node).backgroundColor
    const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/)
    if (match) {
      const a = match[4] === undefined ? 1 : parseFloat(match[4])
      if (a > 0.4) {
        const lum =
          0.2126 * (Number(match[1]) / 255) +
          0.7152 * (Number(match[2]) / 255) +
          0.0722 * (Number(match[3]) / 255)
        return lum > 0.6 ? "light" : "dark"
      }
    }
    node = node.parentElement
  }
  return "dark"
}

/* ---------------------------------------------------------------------------
 * Main Self-Contained Component
 * ------------------------------------------------------------------------- */

export function FireworkCelebrate({
  theme,
  initialTheme = "dark",
  onThemeChange,
  embedded = false,
  intensity: controlledIntensity,
  initialIntensity = 7,
  onIntensityChange,
  onLaunch,
  buttonLabel = "Ignite",
  sound: controlledSound,
  initialSound = true,
  onSoundChange,
  skyMode = "auto",
  className,
}: FireworkCelebrateProps) {
  const prefersReduced = useReducedMotion() ?? false
  const [uncontrolledTheme, setUncontrolledTheme] = React.useState<"light" | "dark">(initialTheme)
  const activeTheme = theme ?? uncontrolledTheme
  const isDark = activeTheme === "dark"

  const [uncontrolledSound, setUncontrolledSound] = React.useState<boolean>(initialSound)
  const soundEnabled = controlledSound ?? uncontrolledSound
  const audioRef = React.useRef<FireworkAudioEngine | null>(null)

  const [uncontrolledLevel, setUncontrolledLevel] = React.useState<number>(() =>
    clamp(Math.round(initialIntensity), MIN_LEVEL, MAX_LEVEL)
  )
  const activeLevel = clamp(
    Math.round(controlledIntensity ?? uncontrolledLevel),
    MIN_LEVEL,
    MAX_LEVEL
  )

  const [mounted, setMounted] = React.useState(false)
  const [webglFailed, setWebglFailed] = React.useState(false)
  const [isDragging, setIsDragging] = React.useState(false)
  const [isHoveringTip, setIsHoveringTip] = React.useState(false)
  const [fusePhase, setFusePhase] = React.useState<"idle" | "burning" | "spent">("idle")
  const [liveStatus, setLiveStatus] = React.useState("")

  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const stageRef = React.useRef<HTMLDivElement | null>(null)
  const dockRef = React.useRef<HTMLDivElement | null>(null)
  const glCanvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const skyCanvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const sparkCanvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const bombButtonRef = React.useRef<HTMLButtonElement | null>(null)
  const tipHandleOverlayRef = React.useRef<HTMLDivElement | null>(null)

  const activeLevelRef = React.useRef(activeLevel)
  const defaultLevelRef = React.useRef(clamp(Math.round(initialIntensity), MIN_LEVEL, MAX_LEVEL))
  const isDarkRef = React.useRef(isDark)
  const buttonLabelRef = React.useRef(buttonLabel)
  const prefersReducedRef = React.useRef(prefersReduced)
  const fusePhaseRef = React.useRef(fusePhase)
  const isHoveringTipRef = React.useRef(isHoveringTip)
  const onLaunchRef = React.useRef(onLaunch)
  const onIntensityChangeRef = React.useRef(onIntensityChange)
  const controlledIntensityRef = React.useRef(controlledIntensity)

  activeLevelRef.current = activeLevel
  defaultLevelRef.current = clamp(Math.round(initialIntensity), MIN_LEVEL, MAX_LEVEL)
  isDarkRef.current = isDark
  buttonLabelRef.current = buttonLabel
  prefersReducedRef.current = prefersReduced
  fusePhaseRef.current = fusePhase
  isHoveringTipRef.current = isHoveringTip
  onLaunchRef.current = onLaunch
  onIntensityChangeRef.current = onIntensityChange
  controlledIntensityRef.current = controlledIntensity

  const createEmptyLayer = (): LayerState => ({
    shells: [],
    particles: [],
    flashes: [],
    width: 1200,
    height: 800,
    dpr: 1,
    rafId: 0,
    lastTime: 0,
    running: false,
    reducedMotion: false,
    effectiveSky: "dark",
    spriteCache: new Map(),
  })

  const skyStateRef = React.useRef<LayerState>(createEmptyLayer())
  const sparkStateRef = React.useRef<LayerState>(createEmptyLayer())

  const sceneRef = React.useRef<{
    nodes: RopeNode[]
    targetRopeLen: number
    currentRopeLen: number
    isDragging: boolean
    dragTarget: THREE.Vector3 | null
    pointerTiltX: number
    pointerTiltY: number
    bombRecoilY: number
    bombRecoilVel: number
    burnProgress: number
    burnElapsed: number
    burnDuration: number
    burnActive: boolean
    burnLevel: number
    firingActive: boolean
    postLaunchHold: number
    dockOffsetY: number
    spentTimer: number
    sparkAccum: number
    muzzleLightIntensity: number
    holeFlashLevels: Float32Array
    rebuiltTheme: "light" | "dark" | null
    paperBundle: PaperBundle | null
    camera: THREE.PerspectiveCamera | null
    triggerBurn: (() => void) | null
    updateThemeTextures: ((d: boolean) => void) | null
    repaintStamp: (() => void) | null
  }>({
    nodes: createVerletNodes(getRopeLengthForLevel(activeLevel)),
    targetRopeLen: getRopeLengthForLevel(activeLevel),
    currentRopeLen: getRopeLengthForLevel(activeLevel),
    isDragging: false,
    dragTarget: null,
    pointerTiltX: 0,
    pointerTiltY: 0,
    bombRecoilY: 0,
    bombRecoilVel: 0,
    burnProgress: 0,
    burnElapsed: 0,
    burnDuration: 0.9,
    burnActive: false,
    burnLevel: activeLevel,
    firingActive: false,
    postLaunchHold: 0,
    dockOffsetY: 0,
    spentTimer: 0,
    sparkAccum: 0,
    muzzleLightIntensity: 0,
    holeFlashLevels: new Float32Array(TOTAL_MORTAR_TUBES),
    rebuiltTheme: null,
    paperBundle: null,
    camera: null,
    triggerBurn: null,
    updateThemeTextures: null,
    repaintStamp: null,
  })

  const burstCount = getBurstCount(activeLevel)
  const burstAccessible = formatBurstAccessible(burstCount)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  React.useEffect(() => {
    const engine = createFireworkAudioEngine(!soundEnabled)
    audioRef.current = engine
    skyStateRef.current.audio = engine
    sparkStateRef.current.audio = engine
    return () => {
      skyStateRef.current.audio = null
      sparkStateRef.current.audio = null
      audioRef.current = null
      engine.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  React.useEffect(() => {
    audioRef.current?.setMuted(!soundEnabled)
  }, [soundEnabled])

  React.useEffect(() => {
    skyStateRef.current.reducedMotion = prefersReduced
    sparkStateRef.current.reducedMotion = prefersReduced
  }, [prefersReduced])

  const syncCanvasLayer = React.useCallback(
    (canvas: HTMLCanvasElement | null, state: LayerState) => {
      if (!canvas) return
      const width = embedded
        ? Math.max(1, containerRef.current?.clientWidth ?? window.innerWidth)
        : window.innerWidth
      const height = embedded
        ? Math.max(1, containerRef.current?.clientHeight ?? window.innerHeight)
        : window.innerHeight
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      state.width = width
      state.height = height
      state.dpr = dpr
      state.effectiveSky = detectEffectiveSky(skyMode, embedded, containerRef.current)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
    },
    [embedded, skyMode]
  )

  const syncAllLayers = React.useCallback(() => {
    syncCanvasLayer(skyCanvasRef.current, skyStateRef.current)
    syncCanvasLayer(sparkCanvasRef.current, sparkStateRef.current)
  }, [syncCanvasLayer])

  const startLayerLoop = React.useCallback(
    (canvasRef: React.RefObject<HTMLCanvasElement | null>, stateRef: React.RefObject<LayerState>) => {
      const state = stateRef.current
      if (state.running || !canvasRef.current) return
      const ctx = canvasRef.current.getContext("2d")
      if (!ctx) return
      syncCanvasLayer(canvasRef.current, state)
      state.running = true
      state.lastTime = performance.now()
      const tick = (now: number) => {
        const dt = Math.min(Math.max((now - state.lastTime) / 1000, 0.004), 0.05)
        state.lastTime = now
        const keep = stepAndDrawLayer(ctx, state, dt)
        if (keep) {
          state.rafId = window.requestAnimationFrame(tick)
        } else {
          state.running = false
          state.rafId = 0
          ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0)
          ctx.clearRect(0, 0, state.width, state.height)
        }
      }
      state.rafId = window.requestAnimationFrame(tick)
    },
    [syncCanvasLayer]
  )

  const projectWorldToCanvas = React.useCallback(
    (worldPt: THREE.Vector3, targetCanvas: HTMLCanvasElement | null) => {
      const cam = sceneRef.current.camera
      const glCanvas = glCanvasRef.current
      if (!cam || !glCanvas || !targetCanvas) return { x: 0, y: 0 }
      const v = worldPt.clone().project(cam)
      const glRect = glCanvas.getBoundingClientRect()
      const tgtRect = targetCanvas.getBoundingClientRect()
      return {
        x: glRect.left - tgtRect.left + (v.x * 0.5 + 0.5) * glRect.width,
        y: glRect.top - tgtRect.top + (-v.y * 0.5 + 0.5) * glRect.height,
      }
    },
    []
  )

  React.useEffect(() => {
    if (!mounted) return
    syncAllLayers()
    window.addEventListener("resize", syncAllLayers)
    return () => window.removeEventListener("resize", syncAllLayers)
  }, [mounted, syncAllLayers])

  React.useEffect(() => {
    const sky = skyStateRef.current
    const spark = sparkStateRef.current
    return () => {
      if (sky.rafId) window.cancelAnimationFrame(sky.rafId)
      if (spark.rafId) window.cancelAnimationFrame(spark.rafId)
      sky.running = false
      spark.running = false
    }
  }, [])

  React.useEffect(() => {
    sceneRef.current.targetRopeLen = getRopeLengthForLevel(activeLevel)
    sceneRef.current.repaintStamp?.()
  }, [activeLevel, buttonLabel])

  React.useEffect(() => {
    const s = sceneRef.current
    if (s.updateThemeTextures && s.rebuiltTheme !== activeTheme) {
      s.updateThemeTextures(activeTheme === "dark")
    }
  }, [activeTheme])

  /* Build & Animate Three.js Scene */
  React.useEffect(() => {
    if (!mounted || !glCanvasRef.current || !stageRef.current) return
    const glCanvas = glCanvasRef.current
    const stageEl = stageRef.current

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      })
    } catch {
      setWebglFailed(true)
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08
    renderer.outputColorSpace = THREE.SRGBColorSpace

    const envTex = createStudioEnvironment(renderer)
    const scene = new THREE.Scene()
    scene.environment = envTex

    const camera = new THREE.PerspectiveCamera(30, 320 / 350, 0.1, 40)
    // Compacted scale relative to full sky so fireworks tower naturally above the box
    camera.position.set(0, 1.26, 6.15)
    camera.lookAt(0, -0.22, 0)
    sceneRef.current.camera = camera

    const hemi = new THREE.HemisphereLight(
      0xfff4e6,
      isDarkRef.current ? 0x261d19 : 0x4d3a2c,
      isDarkRef.current ? 0.72 : 0.56
    )
    scene.add(hemi)

    const keyLight = new THREE.DirectionalLight(0xfff0dc, isDarkRef.current ? 2.2 : 1.92)
    keyLight.position.set(3.2, 4.0, 5.2)
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0xaac8f4, isDarkRef.current ? 1.45 : 0.92)
    rimLight.position.set(-4.5, 2.2, -2.0)
    scene.add(rimLight)

    const underFill = new THREE.DirectionalLight(
      isDarkRef.current ? 0xf0b090 : 0x8c6448,
      isDarkRef.current ? 0.56 : 0.38
    )
    underFill.position.set(1.8, -3.2, 3.0)
    scene.add(underFill)

    const flameLight = new THREE.PointLight(0xff8432, 0, 4.6, 2)
    scene.add(flameLight)

    const muzzleLight = new THREE.PointLight(0xffd278, 0, 5.5, 2)
    muzzleLight.position.set(0, BOX_CENTER_Y + BOX_H * 0.5 + 0.4, 0.35)
    scene.add(muzzleLight)

    /* Matte Red Paper Firecracker Bomb Box (Preserved Realistic Materials) */
    const bombGroup = new THREE.Group()
    scene.add(bombGroup)

    let paperBundle = buildPaperTextureSuite(isDarkRef.current)
    paintMinimalBombStamp(paperBundle, buttonLabelRef.current, isDarkRef.current)

    // Ensure Fraunces re-stamps cleanly once Google Font face finishes loading
    let disposed = false
    if (typeof document !== "undefined" && document.fonts) {
      document.fonts.ready.then(() => {
        if (!disposed && sceneRef.current.paperBundle) {
          paintMinimalBombStamp(
            sceneRef.current.paperBundle,
            buttonLabelRef.current,
            isDarkRef.current
          )
        }
      })
    }

    const sideMat = new THREE.MeshStandardMaterial({
      map: paperBundle.sideAlbedo,
      normalMap: paperBundle.normalTex,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: paperBundle.roughTex,
      roughness: 1.0,
      metalness: 0.0,
    })

    const frontMat = new THREE.MeshStandardMaterial({
      map: paperBundle.frontAlbedo,
      normalMap: paperBundle.normalTex,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: paperBundle.roughTex,
      roughness: 1.0,
      metalness: 0.0,
    })

    const boxGeo = createRoundedPackedBoxGeometry(BOX_W, BOX_H, BOX_D, BOX_BEVEL, 18)
    const boxMesh = new THREE.Mesh(boxGeo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat])
    boxMesh.position.y = BOX_CENTER_Y
    bombGroup.add(boxMesh)

    const tapeMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0x7c5c3d : 0x8e241c,
      roughness: 0.92,
      metalness: 0.0,
      normalMap: paperBundle.normalTex,
      normalScale: new THREE.Vector2(0.3, 0.3),
    })
    // Recessed matte kraft cardboard mortar tray crowning the top face of the box
    const topTrayGeo = new THREE.BoxGeometry(BOX_W * 0.84, 0.024, BOX_D * 0.78)
    const topTrayMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0x8f6b48 : 0x755236,
      roughness: 0.94,
      metalness: 0.0,
      normalMap: paperBundle.normalTex,
      normalScale: new THREE.Vector2(0.42, 0.42),
    })
    const topTray = new THREE.Mesh(topTrayGeo, topTrayMat)
    topTray.position.set(0, BOX_CENTER_Y + BOX_H * 0.5 + 0.008, 0)
    bombGroup.add(topTray)

    // 22 Rolled Kraft Mortar Holes + Sealed Placeholder Dimples for inactive slots
    const tubeOuterGeo = new THREE.CylinderGeometry(0.062, 0.064, 1.0, 22, 1, false)
    tubeOuterGeo.translate(0, 0.5, 0)
    const tubeRimGeo = new THREE.RingGeometry(0.044, 0.063, 22)
    tubeRimGeo.rotateX(-Math.PI * 0.5)
    const tubeBoreGeo = new THREE.CircleGeometry(0.045, 20)
    tubeBoreGeo.rotateX(-Math.PI * 0.5)
    const holeFlashGeo = new THREE.CircleGeometry(0.048, 18)
    holeFlashGeo.rotateX(-Math.PI * 0.5)
    const placeholderRingGeo = new THREE.RingGeometry(0.046, 0.056, 20)
    placeholderRingGeo.rotateX(-Math.PI * 0.5)
    const placeholderCapGeo = new THREE.CircleGeometry(0.046, 20)
    placeholderCapGeo.rotateX(-Math.PI * 0.5)

    const tubeWallMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0x9b754f : 0x875f3d,
      roughness: 0.92,
      metalness: 0.0,
      normalMap: paperBundle.normalTex,
      normalScale: new THREE.Vector2(0.35, 0.35),
    })
    const tubeRimMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0xd2b38a : 0xd4b28a,
      roughness: 0.88,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
    const tubeBoreMat = new THREE.MeshBasicMaterial({
      color: 0x090706,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    const placeholderRingMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0x5c442f : 0x4a3220,
      roughness: 0.95,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    const placeholderCapMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0x76583b : 0x66462c,
      roughness: 0.96,
      metalness: 0.0,
      normalMap: paperBundle.normalTex,
      normalScale: new THREE.Vector2(0.28, 0.28),
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })

    const mortarBaseY = BOX_CENTER_Y + BOX_H * 0.5 + 0.02
    const mortarTubes: THREE.Group[] = []
    const mortarWalls: THREE.Mesh[] = []
    const mortarRims: THREE.Mesh[] = []
    const mortarBores: THREE.Mesh[] = []
    const mortarFlashes: THREE.Mesh[] = []
    const placeholderGroups: THREE.Group[] = []
    const holeFlashMats: THREE.MeshBasicMaterial[] = []
    const tubeProgress = new Float32Array(TOTAL_MORTAR_TUBES)

    for (let i = 0; i < TOTAL_MORTAR_TUBES; i++) {
      const slot = MORTAR_TUBE_SLOTS[i]
      // Authentic sealed kraft paper placeholder cap with generous depth separation (zero z-fighting)
      const pg = new THREE.Group()
      pg.position.set(slot.x, mortarBaseY + 0.004, slot.z)
      const pCap = new THREE.Mesh(placeholderCapGeo, placeholderCapMat)
      pg.add(pCap)
      const pRing = new THREE.Mesh(placeholderRingGeo, placeholderRingMat)
      pRing.position.y = 0.004
      pg.add(pRing)
      bombGroup.add(pg)
      placeholderGroups.push(pg)

      // Keep rim/bore/flash as siblings at true world-unit vertical offsets so scaling wall height never crushes z-gap
      const tg = new THREE.Group()
      tg.position.set(slot.x, mortarBaseY, slot.z)
      const wall = new THREE.Mesh(tubeOuterGeo, tubeWallMat)
      tg.add(wall)
      mortarWalls.push(wall)

      const rim = new THREE.Mesh(tubeRimGeo, tubeRimMat)
      rim.position.y = HOLE_LIP_HEIGHT + 0.002
      tg.add(rim)
      mortarRims.push(rim)

      const bore = new THREE.Mesh(tubeBoreGeo, tubeBoreMat)
      bore.position.y = HOLE_LIP_HEIGHT + 0.005
      tg.add(bore)
      mortarBores.push(bore)

      const flashMat = new THREE.MeshBasicMaterial({
        color: 0xffd578,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
      const flashDisc = new THREE.Mesh(holeFlashGeo, flashMat)
      flashDisc.position.y = HOLE_LIP_HEIGHT + 0.009
      tg.add(flashDisc)
      mortarFlashes.push(flashDisc)
      holeFlashMats.push(flashMat)

      tg.visible = false
      bombGroup.add(tg)
      mortarTubes.push(tg)
    }

    const hempMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0xb69564 : 0x5c3e26,
      roughness: 0.94,
      metalness: 0.0,
    })
    const createWrapLoop = (xPos: number) => {
      const pts: THREE.Vector3[] = []
      const hw = BOX_H * 0.5 + 0.022
      const hd = BOX_D * 0.5 + 0.028
      const steps = 40
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2
        const cy = Math.cos(a)
        const cz = Math.sin(a)
        const y = BOX_CENTER_Y + Math.sign(cy) * Math.pow(Math.abs(cy), 0.34) * hw
        const z = Math.sign(cz) * Math.pow(Math.abs(cz), 0.34) * hd
        pts.push(new THREE.Vector3(xPos, y, z))
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 48, 0.013, 6, true)
    }
    // Positioned cleanly on outer shoulders so all 22 top mortar tubes stay unobstructed
    const wrapLeftGeo = createWrapLoop(-BOX_W * 0.445)
    const wrapRightGeo = createWrapLoop(BOX_W * 0.445)
    bombGroup.add(new THREE.Mesh(wrapLeftGeo, hempMat), new THREE.Mesh(wrapRightGeo, hempMat))

    const clayMat = new THREE.MeshStandardMaterial({
      color: 0x73685e,
      roughness: 0.96,
      metalness: 0.0,
      normalMap: paperBundle.normalTex,
      normalScale: new THREE.Vector2(0.42, 0.42),
    })
    const plugGeo = new THREE.CylinderGeometry(0.142, 0.112, 0.085, 28)
    const plugMesh = new THREE.Mesh(plugGeo, clayMat)
    plugMesh.position.y = BOX_CENTER_Y - BOX_H * 0.5 - 0.022
    bombGroup.add(plugMesh)

    const glueMat = new THREE.MeshStandardMaterial({ color: 0xc2b7a3, roughness: 0.88, metalness: 0.0 })
    const glueRingGeo = new THREE.TorusGeometry(0.052, 0.016, 10, 24)
    const glueRing = new THREE.Mesh(glueRingGeo, glueMat)
    glueRing.rotation.x = Math.PI * 0.5
    glueRing.position.y = PLUG_BOTTOM_Y - 0.002
    bombGroup.add(glueRing)

    /* Single Smooth Woven Red Visco Fuse Cord */
    let fuseTex = createViscoFuseTextures(isDarkRef.current)
    const ropeMat = createViscoBurnShaderMaterial(
      fuseTex.albedoTex,
      fuseTex.normalTex,
      fuseTex.roughTex
    )
    const initCurve = new THREE.CatmullRomCurve3(
      sceneRef.current.nodes.map((p) => new THREE.Vector3(p.x, p.y, p.z))
    )
    const ropeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(initCurve, 56, ROPE_RADIUS, 16, false),
      ropeMat
    )
    scene.add(ropeMesh)

    /* Tangent-Aligned Dipped Charcoal Striker Cap + Crimped Brass Ferrule (no floating hold circle) */
    const tipGroup = new THREE.Group()
    const tipCap = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.036, 0.042, 12, 24),
      new THREE.MeshStandardMaterial({
        color: 0x332b27,
        roughness: 0.72,
        metalness: 0.12,
      })
    )
    // Local origin (0,0,0) = exact rope exit end; -Y points outward along curve.getTangent(1)
    tipCap.position.y = -0.022
    tipGroup.add(tipCap)

    const collarProfile = [
      new THREE.Vector2(0.031, 0.0),
      new THREE.Vector2(0.039, 0.003),
      new THREE.Vector2(0.04, 0.011),
      new THREE.Vector2(0.039, 0.019),
      new THREE.Vector2(0.032, 0.024),
    ]
    const tipCollar = new THREE.Mesh(
      new THREE.LatheGeometry(collarProfile, 28),
      new THREE.MeshStandardMaterial({ color: 0xc5a062, roughness: 0.36, metalness: 0.78 })
    )
    tipCollar.position.y = 0.002
    tipGroup.add(tipCollar)
    scene.add(tipGroup)

    /* Live Minimal Turbulent Flame Plume (camera-facing billboard, refined scale) */
    const flameMat = createFlameShaderMaterial()
    const flameMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.23), flameMat)
    flameMesh.renderOrder = 10
    scene.add(flameMesh)

    sceneRef.current.paperBundle = paperBundle
    sceneRef.current.rebuiltTheme = isDarkRef.current ? "dark" : "light"

    sceneRef.current.updateThemeTextures = (dark: boolean) => {
      const s = sceneRef.current
      if (s.paperBundle) {
        s.paperBundle.sideAlbedo.dispose()
        s.paperBundle.frontAlbedo.dispose()
        s.paperBundle.normalTex.dispose()
        s.paperBundle.roughTex.dispose()
      }
      paperBundle = buildPaperTextureSuite(dark)
      paintMinimalBombStamp(paperBundle, buttonLabelRef.current, dark)
      sideMat.map = paperBundle.sideAlbedo
      sideMat.normalMap = paperBundle.normalTex
      sideMat.roughnessMap = paperBundle.roughTex
      sideMat.needsUpdate = true
      frontMat.map = paperBundle.frontAlbedo
      frontMat.normalMap = paperBundle.normalTex
      frontMat.roughnessMap = paperBundle.roughTex
      frontMat.needsUpdate = true
      tapeMat.color.setHex(dark ? 0x7c5c3d : 0x8e241c)
      topTrayMat.color.setHex(dark ? 0x8f6b48 : 0x755236)
      tubeWallMat.color.setHex(dark ? 0x9b754f : 0x875f3d)
      tubeRimMat.color.setHex(dark ? 0xd2b38a : 0xd4b28a)
      placeholderRingMat.color.setHex(dark ? 0x5c442f : 0x4a3220)
      placeholderCapMat.color.setHex(dark ? 0x76583b : 0x66462c)
      hempMat.color.setHex(dark ? 0xb69564 : 0x5c3e26)
      hemi.groundColor.setHex(dark ? 0x261d19 : 0x4d3a2c)
      hemi.intensity = dark ? 0.72 : 0.56
      keyLight.intensity = dark ? 2.2 : 1.92
      rimLight.intensity = dark ? 1.45 : 0.92
      underFill.color.setHex(dark ? 0xf0b090 : 0x8c6448)
      underFill.intensity = dark ? 0.56 : 0.38

      const oldA = fuseTex.albedoTex
      const oldN = fuseTex.normalTex
      const oldR = fuseTex.roughTex
      fuseTex = createViscoFuseTextures(dark)
      ropeMat.uniforms.uMap.value = fuseTex.albedoTex
      ropeMat.uniforms.uNormal.value = fuseTex.normalTex
      ropeMat.uniforms.uRough.value = fuseTex.roughTex
      oldA.dispose()
      oldN.dispose()
      oldR.dispose()

      s.paperBundle = paperBundle
      s.rebuiltTheme = dark ? "dark" : "light"
    }

    sceneRef.current.repaintStamp = () => {
      if (!sceneRef.current.paperBundle) return
      paintMinimalBombStamp(
        sceneRef.current.paperBundle,
        buttonLabelRef.current,
        isDarkRef.current
      )
    }

    // Resolve exact live 3D hole position right as each shell leaves its barrel (tracks bottom dock slide!)
    skyStateRef.current.getHoleOrigin = (holeIdx: number) => {
      bombGroup.updateMatrixWorld(true)
      const slot = MORTAR_TUBE_SLOTS[holeIdx % MORTAR_TUBE_SLOTS.length]
      const worldMouth = new THREE.Vector3(
        slot.x,
        mortarBaseY + HOLE_LIP_HEIGHT,
        slot.z
      ).applyMatrix4(bombGroup.matrixWorld)
      return projectWorldToCanvas(worldMouth, skyCanvasRef.current)
    }

    // Wire per-hole launch muzzle flash & foreground spark puff directly to exact 3D bore
    // (box stays rock-steady; only the firing hole flashes & kicks minimally)
    skyStateRef.current.onHoleLaunch = (holeIdx: number, sx: number, sy: number) => {
      const s = sceneRef.current
      if (holeIdx >= 0 && holeIdx < s.holeFlashLevels.length) {
        s.holeFlashLevels[holeIdx] = 1.0
      }
      s.muzzleLightIntensity = Math.max(s.muzzleLightIntensity, 2.2)
      const skyEl = skyCanvasRef.current
      const sparkEl = sparkCanvasRef.current
      if (skyEl && sparkEl) {
        const sr = skyEl.getBoundingClientRect()
        const fr = sparkEl.getBoundingClientRect()
        const fx = sx + (sr.left - fr.left)
        const fy = sy + (sr.top - fr.top)
        spawnFuseSparksAndSmoke(sparkStateRef.current, fx, fy, 4, false)
        startLayerLoop(sparkCanvasRef, sparkStateRef)
      }
    }

    const completeLaunch = (levelToFire: number) => {
      const s = sceneRef.current
      s.burnActive = false
      s.burnProgress = 1
      s.firingActive = true
      s.postLaunchHold = 1.15
      s.muzzleLightIntensity = 1.6
      s.bombRecoilVel = 0
      s.bombRecoilY = 0
      s.spentTimer = 0
      // Accelerate fade-out of lingering fuse smoke puffs as the box drops cleanly down
      for (const p of sparkStateRef.current.particles) {
        if (p.isSmoke) {
          p.maxAge = Math.min(p.maxAge, p.age + 0.16)
        }
      }
      setFusePhase("spent")

      bombGroup.updateMatrixWorld(true)
      // Predict docked bottom box coordinates so sky target altitudes stay crisp & unobstructed
      const hStage = Math.max(320, stageEl.clientHeight)
      const plugProj = new THREE.Vector3(0, PLUG_BOTTOM_Y, 0).project(camera)
      const plugLocalPx = (-plugProj.y * 0.5 + 0.5) * hStage
      const predictedDropPx = Math.max(0, hStage - plugLocalPx - 14)

      const topPt = projectWorldToCanvas(
        new THREE.Vector3(0, BOX_CENTER_Y + BOX_H * 0.5 + 0.05, 0),
        skyCanvasRef.current
      )
      const count = getBurstCount(levelToFire)
      const holeOrigins = Array.from({ length: count }, (_, idx) => {
        const pt = skyStateRef.current.getHoleOrigin?.(idx) ?? topPt
        return { x: pt.x, y: pt.y + predictedDropPx }
      })
      queueSkyFireworks(
        skyStateRef.current,
        levelToFire,
        topPt.x,
        topPt.y + predictedDropPx,
        holeOrigins
      )
      startLayerLoop(skyCanvasRef, skyStateRef)

      setLiveStatus(`Launched ${formatBurstAccessible(count)}`)
      onLaunchRef.current?.(levelToFire, count)
    }

    sceneRef.current.triggerBurn = () => {
      const s = sceneRef.current
      syncAllLayers()

      if (s.firingActive) return
      if (s.burnActive) {
        completeLaunch(s.burnLevel)
        return
      }

      const level = activeLevelRef.current
      s.burnLevel = level
      s.burnProgress = 0
      s.burnElapsed = 0
      s.burnDuration = prefersReducedRef.current ? 0.22 : 0.38 + ((level - 1) / (MAX_LEVEL - 1)) * 0.78
      s.burnActive = true
      s.spentTimer = 0
      s.sparkAccum = 0
      audioRef.current?.unlock()
      audioRef.current?.playIgnition(s.burnDuration)
      setFusePhase("burning")
      setLiveStatus(`Fuse lit for ${formatBurstAccessible(getBurstCount(level))}`)

      const tip = s.nodes[s.nodes.length - 1]
      const sp = projectWorldToCanvas(new THREE.Vector3(tip.x, tip.y, tip.z), sparkCanvasRef.current)
      spawnFuseSparksAndSmoke(sparkStateRef.current, sp.x, sp.y, 16)
      startLayerLoop(sparkCanvasRef, sparkStateRef)
    }

    const resizeStage = () => {
      const w = Math.max(240, stageEl.clientWidth)
      const h = Math.max(320, stageEl.clientHeight)
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.position.y = 1.26
      camera.position.z = w < 300 ? 6.65 : 6.15
      camera.lookAt(0, -0.22, 0)
      camera.updateProjectionMatrix()
    }
    resizeStage()
    const ro = new ResizeObserver(resizeStage)
    ro.observe(stageEl)

    let rafId = 0
    let lastNow = performance.now()
    let elapsedTotal = 0
    const tempVec = new THREE.Vector3()
    const tempTop = new THREE.Vector3()
    const tempBot = new THREE.Vector3()
    const tempSide = new THREE.Vector3()
    const tempEndTan = new THREE.Vector3()
    const downAxis = new THREE.Vector3(0, -1, 0)

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate)
      const dt = Math.min(Math.max((now - lastNow) / 1000, 0.004), 0.04)
      lastNow = now
      elapsedTotal += dt

      const s = sceneRef.current
      const rm = prefersReducedRef.current

      s.currentRopeLen += (s.targetRopeLen - s.currentRopeLen) * Math.min(1, dt * 11)

      // Smoothly bring the box down to the bottom edge once the rope finishes burning,
      // keep it docked while every mortar hole fires one by one, then return cleanly.
      const hForDock = Math.max(320, stageEl.clientHeight)
      tempBot.set(0, PLUG_BOTTOM_Y, 0).project(camera)
      const plugLocalPx = (-tempBot.y * 0.5 + 0.5) * hForDock
      const maxDropPx = Math.max(0, hForDock - plugLocalPx - 14)

      if (s.firingActive) {
        if (skyStateRef.current.shells.length === 0) {
          s.postLaunchHold -= dt
          if (s.postLaunchHold <= 0) {
            const resetLevel = defaultLevelRef.current
            const changed = activeLevelRef.current !== resetLevel
            s.firingActive = false
            s.burnProgress = 0
            activeLevelRef.current = resetLevel
            s.targetRopeLen = getRopeLengthForLevel(resetLevel)
            s.currentRopeLen = ROPE_MIN_LEN * 0.45
            s.nodes = createVerletNodes(s.currentRopeLen)
            if (controlledIntensityRef.current === undefined) {
              setUncontrolledLevel(resetLevel)
            }
            if (changed) {
              onIntensityChangeRef.current?.(resetLevel)
            }
            setFusePhase("idle")
          }
        }
      }

      // Keep box grounded and shake-free once docked; shift active fuse wisps along with box motion
      // so no stray smoke ever stays stranded in mid-air above the descending box.
      const prevDockY = s.dockOffsetY
      const desiredDockY = s.firingActive ? maxDropPx : 0
      const dockEase = rm ? 1 : Math.min(1, dt * (s.firingActive ? 9.0 : 5.2))
      s.dockOffsetY += (desiredDockY - s.dockOffsetY) * dockEase
      if (Math.abs(desiredDockY - s.dockOffsetY) < 0.2) s.dockOffsetY = desiredDockY
      const dockDeltaY = s.dockOffsetY - prevDockY
      if (Math.abs(dockDeltaY) > 0.05 && sparkStateRef.current.particles.length > 0) {
        for (const p of sparkStateRef.current.particles) {
          const follow = p.isSmoke ? 0.86 : 0.92
          p.y += dockDeltaY * follow
          for (const pt of p.trail) {
            pt.y += dockDeltaY * follow
          }
        }
      }
      if (dockRef.current) {
        dockRef.current.style.transform = `translate3d(0, ${s.dockOffsetY.toFixed(1)}px, 0)`
      }

      bombGroup.updateMatrixWorld(true)
      const anchorWorld = tempVec.set(0, PLUG_BOTTOM_Y, 0).applyMatrix4(bombGroup.matrixWorld)
      const ax = anchorWorld.x
      const ay = anchorWorld.y
      const az = anchorWorld.z

      stepVerletRope(s.nodes, ax, ay, az, s.currentRopeLen, dt, elapsedTotal, s.isDragging, s.dragTarget, rm)

      // Zero whole-box shaking during firing; only subtle static rest posture
      s.bombRecoilVel = 0
      s.bombRecoilY = 0
      bombGroup.position.y = 0

      const desiredRotY = rm || s.firingActive ? 0 : s.pointerTiltX * 0.24
      const desiredRotX = rm || s.firingActive ? BOX_REST_TILT_X : BOX_REST_TILT_X + s.pointerTiltY * 0.08
      bombGroup.rotation.y += (desiredRotY - bombGroup.rotation.y) * Math.min(1, dt * 7.5)
      bombGroup.rotation.x += (desiredRotX - bombGroup.rotation.x) * Math.min(1, dt * 7.5)

      // Keep active holes locked to burnLevel while firing; apply subtle minimal pulse ONLY to the hole that fires
      const armedBursts = s.firingActive
        ? getBurstCount(s.burnLevel)
        : getBurstCount(activeLevelRef.current)
      for (let i = 0; i < TOTAL_MORTAR_TUBES; i++) {
        const target = i < armedBursts ? 1.0 : 0.0
        const cur = tubeProgress[i]
        const next = rm ? target : cur + (target - cur) * Math.min(1, dt * 14)
        tubeProgress[i] = Math.abs(target - next) < 0.004 ? target : next
        const tg = mortarTubes[i]
        const fl = s.holeFlashLevels[i]

        if (tubeProgress[i] > 0.01) {
          tg.visible = true
          placeholderGroups[i].visible = false
          const rScale = 0.45 + tubeProgress[i] * 0.55
          const kick = rm ? 0 : fl * 0.009
          const hCur = HOLE_LIP_HEIGHT * tubeProgress[i] + kick
          mortarWalls[i].scale.set(rScale, hCur, rScale)
          mortarRims[i].scale.set(rScale, 1, rScale)
          mortarRims[i].position.y = hCur + 0.002
          mortarBores[i].scale.set(rScale, 1, rScale)
          mortarBores[i].position.y = hCur + 0.005
          mortarFlashes[i].scale.set(rScale, 1, rScale)
          mortarFlashes[i].position.y = hCur + 0.009
        } else {
          tg.visible = false
          placeholderGroups[i].visible = true
        }

        if (fl > 0.01) {
          holeFlashMats[i].opacity = fl * 0.92
          s.holeFlashLevels[i] = Math.max(0, fl * Math.pow(0.005, dt))
        } else {
          holeFlashMats[i].opacity = 0
        }
      }

      // (anchorWorld already solved directly inside stepVerletRope)

      const curve = new THREE.CatmullRomCurve3(
        s.nodes.map((p) => new THREE.Vector3(p.x, p.y, p.z))
      )
      const nextRopeGeo = new THREE.TubeGeometry(curve, 56, ROPE_RADIUS, 16, false)
      ropeMesh.geometry.dispose()
      ropeMesh.geometry = nextRopeGeo

      const burnFront = s.burnActive ? 1 - s.burnProgress : s.firingActive || s.spentTimer > 0 ? -0.1 : 1.05
      ropeMesh.visible = !s.firingActive
      ropeMat.uniforms.uBurnFront.value = burnFront
      ropeMat.uniforms.uTime.value = elapsedTotal
      // Keep woven diamond tiles square relative to cylinder circumference (2 * pi * ROPE_RADIUS)
      ropeMat.uniforms.uUvRepeatX.value = Math.max(2.0, s.currentRopeLen / (Math.PI * 2 * ROPE_RADIUS))

      if (s.burnActive) {
        s.burnElapsed += dt
        s.burnProgress = clamp(s.burnElapsed / s.burnDuration, 0, 1)
        const remainFrac = clamp(1 - s.burnProgress, 0, 1)
        const flamePos = curve.getPoint(remainFrac)

        // Tight refined flame plume anchored at burning cord edge, tapering cleanly into the plug
        const burnTailFade = remainFrac < 0.14 ? 0.45 + (remainFrac / 0.14) * 0.55 : 1.0
        flameMesh.position.copy(flamePos).add(new THREE.Vector3(0, 0.05, 0.035))
        flameMesh.quaternion.copy(camera.quaternion)
        const flicker = 0.8 + 0.2 * Math.sin(elapsedTotal * 38) + 0.12 * Math.sin(elapsedTotal * 67)
        flameMesh.scale.set(
          (0.84 + flicker * 0.14) * burnTailFade,
          (0.86 + flicker * 0.2) * burnTailFade,
          1
        )
        flameMat.uniforms.uTime.value = elapsedTotal
        flameMat.uniforms.uIntensity.value = (0.86 + flicker * 0.12) * burnTailFade
        flameLight.position.copy(flamePos).add(new THREE.Vector3(0, 0.05, 0.2))
        flameLight.intensity = 3.0 * flicker * burnTailFade

        ropeMat.uniforms.uEmberPos.value.copy(flamePos)
        ropeMat.uniforms.uEmberStrength.value = 2.1 * flicker * burnTailFade

        const sp = projectWorldToCanvas(flamePos, sparkCanvasRef.current)
        s.sparkAccum += dt * (rm ? 0 : 72 * burnTailFade)
        if (s.sparkAccum >= 1) {
          const n = Math.min(4, Math.floor(s.sparkAccum))
          s.sparkAccum -= n
          spawnFuseSparksAndSmoke(sparkStateRef.current, sp.x, sp.y, n, remainFrac > 0.16)
          startLayerLoop(sparkCanvasRef, sparkStateRef)
        }

        if (s.burnProgress >= 1) {
          flameMat.uniforms.uIntensity.value = 0
          flameLight.intensity = 0
          ropeMat.uniforms.uEmberStrength.value = 0
          completeLaunch(s.burnLevel)
        }
      } else {
        flameMat.uniforms.uIntensity.value *= 0.72
        flameLight.intensity *= 0.85
        ropeMat.uniforms.uEmberStrength.value *= 0.85
      }

      if (s.muzzleLightIntensity > 0.02) {
        muzzleLight.intensity = s.muzzleLightIntensity
        s.muzzleLightIntensity *= Math.pow(0.08, dt)
      } else {
        muzzleLight.intensity = 0
      }

      const tipPos = curve.getPoint(1)
      tempEndTan.copy(curve.getTangent(1)).normalize()
      tipGroup.position.copy(tipPos)
      tipGroup.quaternion.setFromUnitVectors(downAxis, tempEndTan)
      tipGroup.visible = !s.burnActive && !s.firingActive && s.spentTimer <= 0

      const w = stageEl.clientWidth
      const h = stageEl.clientHeight
      if (tipHandleOverlayRef.current) {
        tempVec.copy(tipPos).project(camera)
        const px = (tempVec.x * 0.5 + 0.5) * w
        const py = (-tempVec.y * 0.5 + 0.5) * h
        tipHandleOverlayRef.current.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`
      }

      if (bombButtonRef.current) {
        const cy = BOX_CENTER_Y + s.bombRecoilY
        tempTop.set(0, cy + BOX_H * 0.5 + 0.04, 0).project(camera)
        tempBot.set(0, cy - BOX_H * 0.5 - 0.06, 0).project(camera)
        tempSide.set(BOX_W * 0.5 + 0.04, cy, 0).project(camera)
        const topPx = (-tempTop.y * 0.5 + 0.5) * h
        const botPx = (-tempBot.y * 0.5 + 0.5) * h
        const halfW = Math.max(54, Math.abs((tempSide.x * 0.5 + 0.5) * w - w * 0.5))
        bombButtonRef.current.style.top = `${topPx.toFixed(1)}px`
        bombButtonRef.current.style.height = `${Math.max(84, botPx - topPx).toFixed(1)}px`
        bombButtonRef.current.style.width = `${(halfW * 2).toFixed(1)}px`
      }

      renderer.render(scene, camera)
    }

    rafId = window.requestAnimationFrame(animate)

    return () => {
      disposed = true
      window.cancelAnimationFrame(rafId)
      ro.disconnect()
      ropeMesh.geometry.dispose()
      ropeMat.dispose()
      fuseTex.albedoTex.dispose()
      fuseTex.normalTex.dispose()
      fuseTex.roughTex.dispose()
      boxGeo.dispose()
      sideMat.dispose()
      frontMat.dispose()
      topTrayGeo.dispose()
      topTrayMat.dispose()
      tubeOuterGeo.dispose()
      tubeRimGeo.dispose()
      tubeBoreGeo.dispose()
      holeFlashGeo.dispose()
      placeholderRingGeo.dispose()
      placeholderCapGeo.dispose()
      placeholderRingMat.dispose()
      placeholderCapMat.dispose()
      for (const fm of holeFlashMats) fm.dispose()
      tubeWallMat.dispose()
      tubeRimMat.dispose()
      tubeBoreMat.dispose()
      tapeMat.dispose()
      wrapLeftGeo.dispose()
      wrapRightGeo.dispose()
      hempMat.dispose()
      plugGeo.dispose()
      clayMat.dispose()
      glueRingGeo.dispose()
      glueMat.dispose()
      tipCap.geometry.dispose()
      ;(tipCap.material as THREE.Material).dispose()
      tipCollar.geometry.dispose()
      ;(tipCollar.material as THREE.Material).dispose()
      flameMesh.geometry.dispose()
      flameMat.dispose()
      if (sceneRef.current.paperBundle) {
        sceneRef.current.paperBundle.sideAlbedo.dispose()
        sceneRef.current.paperBundle.frontAlbedo.dispose()
        sceneRef.current.paperBundle.normalTex.dispose()
        sceneRef.current.paperBundle.roughTex.dispose()
      }
      envTex.dispose()
      renderer.dispose()
    }
  }, [mounted, projectWorldToCanvas, startLayerLoop, syncAllLayers])

  const setLevelDiscrete = React.useCallback((nextRaw: number) => {
    const next = clamp(Math.round(nextRaw), MIN_LEVEL, MAX_LEVEL)
    if (next === activeLevelRef.current) return
    activeLevelRef.current = next
    if (controlledIntensityRef.current === undefined) setUncontrolledLevel(next)
    onIntensityChangeRef.current?.(next)
    setLiveStatus(`Fuse rope set to ${formatBurstAccessible(getBurstCount(next))}`)
  }, [])

  const applyTipClientPoint = React.useCallback(
    (cx: number, cy: number) => {
      const stageRect = stageRef.current?.getBoundingClientRect()
      const cam = sceneRef.current.camera
      if (!stageRect || !cam) return
      const ndcX = ((cx - stageRect.left) / stageRect.width) * 2 - 1
      const ndcY = -((cy - stageRect.top) / stageRect.height) * 2 + 1
      const worldPt = new THREE.Vector3(ndcX, ndcY, 0.5).unproject(cam)
      const dir = worldPt.sub(cam.position).normalize()
      const dist = -cam.position.z / dir.z
      const hit = cam.position.clone().add(dir.multiplyScalar(dist))
      const rawLen = clamp(PLUG_BOTTOM_Y - hit.y, ROPE_MIN_LEN, ROPE_MAX_LEN)
      sceneRef.current.dragTarget = new THREE.Vector3(
        clamp(hit.x, -1.05, 1.05),
        PLUG_BOTTOM_Y - rawLen,
        0.04
      )
      setLevelDiscrete(MIN_LEVEL + ((rawLen - ROPE_MIN_LEN) / (ROPE_MAX_LEN - ROPE_MIN_LEN)) * (MAX_LEVEL - MIN_LEVEL))
    },
    [setLevelDiscrete]
  )

  const handleTipPointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (fusePhaseRef.current === "burning") return
      audioRef.current?.unlock()
      e.currentTarget.setPointerCapture(e.pointerId)
      sceneRef.current.isDragging = true
      setIsDragging(true)
      applyTipClientPoint(e.clientX, e.clientY)
    },
    [applyTipClientPoint]
  )

  const handleTipPointerMove = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!sceneRef.current.isDragging) return
      applyTipClientPoint(e.clientX, e.clientY)
    },
    [applyTipClientPoint]
  )

  const handleTipPointerEnd = React.useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    sceneRef.current.isDragging = false
    sceneRef.current.dragTarget = null
    setIsDragging(false)
  }, [])

  const handleStagePointerMove = React.useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect) return
    sceneRef.current.pointerTiltX = clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1)
    sceneRef.current.pointerTiltY = clamp(((e.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1)
  }, [])

  const handleStagePointerLeave = React.useCallback(() => {
    sceneRef.current.pointerTiltX = 0
    sceneRef.current.pointerTiltY = 0
    setIsHoveringTip(false)
  }, [])

  const handleToggleSound = React.useCallback(() => {
    const next = !soundEnabled
    if (next) audioRef.current?.unlock()
    if (controlledSound === undefined) setUncontrolledSound(next)
    onSoundChange?.(next)
  }, [soundEnabled, controlledSound, onSoundChange])

  const handleToggleTheme = React.useCallback(() => {
    const next: "light" | "dark" = isDark ? "light" : "dark"
    if (theme === undefined) setUncontrolledTheme(next)
    onThemeChange?.(next)
  }, [isDark, theme, onThemeChange])

  const skyCanvas = (
    <canvas
      ref={skyCanvasRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none select-none",
        embedded ? "absolute inset-0 z-10" : "fixed inset-0 z-10"
      )}
    />
  )

  const sparkCanvas = (
    <canvas
      ref={sparkCanvasRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none select-none",
        embedded ? "absolute inset-0 z-30" : "fixed inset-0 z-30"
      )}
    />
  )

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative flex flex-col items-center justify-end",
        embedded
          ? "w-full h-full min-h-[420px] pb-4 overflow-hidden"
          : "min-h-dvh w-full flex-1 bg-black px-4 pb-6 sm:pb-10 overflow-x-clip",
        className
      )}
    >
      {!embedded && <ThemeToggleButton isDark={isDark} onToggle={handleToggleTheme} />}
      <SoundToggleButton
        isDark={isDark}
        soundEnabled={soundEnabled}
        onToggle={handleToggleSound}
        embedded={embedded}
      />

      <motion.div
        ref={stageRef}
        role="group"
        aria-label="Firework box igniter"
        onPointerMove={handleStagePointerMove}
        onPointerLeave={handleStagePointerLeave}
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: prefersReduced ? 0.16 : 0.4, ease: UI_EASE }}
        className="relative z-20 h-[350px] w-full max-w-[320px] select-none"
      >
        {webglFailed ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-4">
            <Button
              type="button"
              onClick={() => {
                audioRef.current?.unlock()
                audioRef.current?.playIgnition(0.45)
                syncAllLayers()
                queueSkyFireworks(
                  skyStateRef.current,
                  activeLevel,
                  skyStateRef.current.width * 0.5,
                  skyStateRef.current.height * 0.52
                )
                startLayerLoop(skyCanvasRef, skyStateRef)
                onLaunch?.(activeLevel, burstCount)
              }}
              className="rounded-xl bg-[#9F241C] px-6 py-3 text-sm font-semibold text-[#F4E8D2] hover:bg-[#B22D24]"
            >
              {buttonLabel} ({burstAccessible})
            </Button>
            <div className="h-28 flex items-center">
              <Slider
                orientation="vertical"
                inverted
                min={MIN_LEVEL}
                max={MAX_LEVEL}
                step={1}
                value={[activeLevel]}
                onValueChange={(v) => {
                  if (typeof v[0] === "number") setLevelDiscrete(v[0])
                }}
                aria-label="Hanging fuse rope length"
              />
            </div>
          </div>
        ) : (
          <div ref={dockRef} className="relative h-full w-full" style={{ willChange: "transform" }}>
            <canvas
              ref={glCanvasRef}
              aria-hidden="true"
              className="pointer-events-none block h-full w-full"
            />

            <Button
              ref={bombButtonRef}
              type="button"
              variant="unstyled"
              onClick={() => sceneRef.current.triggerBurn?.()}
              aria-label={
                fusePhase === "burning"
                  ? `Launch ${burstAccessible} now`
                  : fusePhase === "spent"
                    ? `Launching ${burstAccessible}`
                    : `${buttonLabel} firework for ${burstAccessible}`
              }
              className="absolute left-1/2 top-[34px] h-[112px] w-[144px] -translate-x-1/2 rounded-[18px] cursor-pointer bg-transparent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
            />

            <div
              ref={tipHandleOverlayRef}
              onPointerDown={handleTipPointerDown}
              onPointerMove={handleTipPointerMove}
              onPointerUp={handleTipPointerEnd}
              onPointerCancel={handleTipPointerEnd}
              onLostPointerCapture={handleTipPointerEnd}
              onMouseEnter={() => setIsHoveringTip(true)}
              onMouseLeave={() => setIsHoveringTip(false)}
              className={cn(
                "absolute left-0 top-0 -ml-[26px] -mt-[26px] flex size-[52px] items-center justify-center rounded-full touch-none",
                fusePhase === "burning" || fusePhase === "spent"
                  ? "pointer-events-none opacity-0"
                  : isDragging
                    ? "cursor-grabbing"
                    : "cursor-ns-resize"
              )}
              style={{ willChange: "transform" }}
            >
              <Slider
                orientation="vertical"
                inverted
                min={MIN_LEVEL}
                max={MAX_LEVEL}
                step={1}
                disabled={fusePhase === "burning"}
                value={[activeLevel]}
                onValueChange={(v) => {
                  if (typeof v[0] === "number") setLevelDiscrete(v[0])
                }}
                aria-label="Hanging fuse rope length"
                aria-valuetext={`${burstAccessible}, rope length ${activeLevel} of ${MAX_LEVEL}`}
                className={cn(
                  "pointer-events-none size-full rounded-full focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-white",
                  "[&_[data-slot=slider-track]]:opacity-0 [&_[data-slot=slider-range]]:opacity-0 [&_[data-slot=slider-thumb]]:opacity-0"
                )}
              />
            </div>
          </div>
        )}

        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {liveStatus}
        </span>
      </motion.div>

      {embedded ? (
        <>
          {skyCanvas}
          {sparkCanvas}
        </>
      ) : mounted ? (
        createPortal(
          <>
            {skyCanvas}
            {sparkCanvas}
          </>,
          document.body
        )
      ) : null}
    </div>
  )
}

export default FireworkCelebrate
