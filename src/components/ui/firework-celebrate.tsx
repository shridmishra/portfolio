"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { Fraunces } from "next/font/google"
import { motion, useReducedMotion } from "motion/react"
import { Moon, Sun } from "lucide-react"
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
    const baseR = isDark ? 164 : 226
    const baseG = isDark ? 42 : 208
    const baseB = isDark ? 34 : 180

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const h = heights[y * S + x]
        const shade = (h - 0.45) * (isDark ? 38 : 30)
        const ex = Math.min(x, S - 1 - x) / (S * 0.16)
        const ey = Math.min(y, S - 1 - y) / (S * 0.16)
        const edge = Math.min(1, Math.min(ex, ey))
        const wear = (1 - edge) * (1 - edge) * (isDark ? 34 : 26)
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
          : "rgba(255, 248, 232, 0.24)"
        : isDark
          ? "rgba(42, 6, 4, 0.13)"
          : "rgba(116, 86, 54, 0.10)"
      ctx.lineWidth = 0.7 + hash2(i, 61) * 0.7
      ctx.beginPath()
      ctx.moveTo(fx, fy)
      ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len)
      ctx.stroke()
    }

    if (includeKraftSeam) {
      ctx.fillStyle = isDark ? "rgba(104, 68, 42, 0.28)" : "rgba(164, 42, 34, 0.16)"
      ctx.fillRect(0, S * 0.48, S, 18)
      ctx.fillStyle = "rgba(0,0,0,0.16)"
      ctx.fillRect(0, S * 0.48, S, 2)
      ctx.fillStyle = "rgba(255,230,210,0.08)"
      ctx.fillRect(0, S * 0.48 + 18, S, 1.5)
    }

    const botGrad = ctx.createRadialGradient(S * 0.5, S * 1.02, 8, S * 0.5, S * 1.02, 120)
    botGrad.addColorStop(0, isDark ? "rgba(190, 174, 152, 0.20)" : "rgba(112, 92, 74, 0.15)")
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

  const inkRGB = isDark ? "248, 236, 214" : "158, 32, 24"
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
    ctx.fillStyle = isDark ? "rgba(154, 38, 30, 0.3)" : "rgba(220, 200, 170, 0.3)"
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
  const baseR = isDark ? 196 : 168
  const baseG = isDark ? 56 : 44
  const baseB = isDark ? 42 : 34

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
          : "bg-white/85 border border-black/15 text-zinc-900 hover:bg-white"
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
  skyMode = "auto",
  className,
}: FireworkCelebrateProps) {
  const prefersReduced = useReducedMotion() ?? false
  const [uncontrolledTheme, setUncontrolledTheme] = React.useState<"light" | "dark">(initialTheme)
  const activeTheme = theme ?? uncontrolledTheme
  const isDark = activeTheme === "dark"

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

    const hemi = new THREE.HemisphereLight(0xfff4e6, 0x261d19, 0.72)
    scene.add(hemi)

    const keyLight = new THREE.DirectionalLight(0xfff0dc, 2.2)
    keyLight.position.set(3.2, 4.0, 5.2)
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0xaac8f4, 1.45)
    rimLight.position.set(-4.5, 2.2, -2.0)
    scene.add(rimLight)

    const underFill = new THREE.DirectionalLight(0xf0b090, 0.56)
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
      color: isDarkRef.current ? 0x7c5c3d : 0xb5342b,
      roughness: 0.92,
      metalness: 0.0,
      normalMap: paperBundle.normalTex,
      normalScale: new THREE.Vector2(0.3, 0.3),
    })
    // Recessed matte kraft cardboard mortar tray crowning the top face of the box
    const topTrayGeo = new THREE.BoxGeometry(BOX_W * 0.84, 0.024, BOX_D * 0.78)
    const topTrayMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0x8f6b48 : 0xc4a47c,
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
      color: isDarkRef.current ? 0x9b754f : 0xb58d62,
      roughness: 0.92,
      metalness: 0.0,
      normalMap: paperBundle.normalTex,
      normalScale: new THREE.Vector2(0.35, 0.35),
    })
    const tubeRimMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0xd2b38a : 0xdcc09a,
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
      color: isDarkRef.current ? 0x5c442f : 0x8f7152,
      roughness: 0.95,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    const placeholderCapMat = new THREE.MeshStandardMaterial({
      color: isDarkRef.current ? 0x76583b : 0xb08e68,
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
      color: 0xb69564,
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
      tapeMat.color.setHex(dark ? 0x7c5c3d : 0xb5342b)
      topTrayMat.color.setHex(dark ? 0x8f6b48 : 0xc4a47c)
      tubeWallMat.color.setHex(dark ? 0x9b754f : 0xb58d62)
      tubeRimMat.color.setHex(dark ? 0xd2b38a : 0xdcc09a)
      placeholderRingMat.color.setHex(dark ? 0x5c442f : 0x8f7152)
      placeholderCapMat.color.setHex(dark ? 0x76583b : 0xb08e68)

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
