"use client"

import * as React from "react"
import { useCallback, useEffect, useRef, useState } from "react"
import * as T from "three"
import { HDRLoader } from "three/addons/loaders/HDRLoader.js"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { useReducedMotion } from "motion/react"
import { ArrowRight, Check, Moon, RotateCcw, Sun } from "lucide-react"

import { cn } from "@/src/lib/utils"
import { Button } from "@/src/components/ui/button"

/* ─────────────────────────────────────────────────────────────────────────
 * Public Types & Scoped Design Tokens
 * Three.js New Year 2027 Cloth-Bound Pop-Up Book (modeled on the exact
 * craft of once-upon-a-design: linen hardcover, curved Bezier cloth spine,
 * cream leaf edges, rigid 74° die-cut watercolor V-fold cards with real
 * soft shadows, animated waterfall sheen, rolling swaying grass meadow,
 * drifting golden pollen, HDR lighting & shifting dawn sky).
 *
 * - Zero top navigation, zero logo, zero story chrome, zero scroll-jacking.
 * - Single persistent drag-only "Slide into 2027" pill opens (0% -> 100%)
 *   and closes (100% -> 0%) the physical book 1:1.
 * - Cleanly supports Light (sunlit morning -> golden hour) & Dark (twilight
 *   -> rosy golden dawn) modes with a floating monochrome corner toggle.
 * - Zero globals.css dependency, zero dark: Tailwind classes.
 * ───────────────────────────────────────────────────────────────────────── */

export interface SlideInto2027Props {
  /** Controlled theme mode ("light" matches once-upon-a-design sunlit meadow) */
  theme?: "light" | "dark"
  /** Initial uncontrolled theme mode (defaults to "light") */
  initialTheme?: "light" | "dark"
  /** Callback fired when the corner monochrome theme toggle changes */
  onThemeChange?: (theme: "light" | "dark") => void
  /** Omit full-viewport height and floating theme toggle when true */
  embedded?: boolean
  /** Hide floating top-right theme toggle even in standalone mode */
  hideThemeToggle?: boolean
  /** Pill button prompt text */
  label?: string
  /** Revealed New Year numeral floating cleanly in the open sky */
  year?: number | string
  /** Subtitle beneath the revealed year */
  greeting?: string
  /** Optional callback fired right as the book opens fully */
  onComplete?: () => void
  /** Optional callback fired when rewound/closed */
  onReplay?: () => void
  /** Additional classes on root container */
  className?: string
}

const FONT_LINK_ID = "s2027-book-fonts"
const FONT_HREF =
  "https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=Instrument+Serif:ital@0;1&display=swap"

function ensureFonts() {
  if (typeof document === "undefined") return
  if (document.getElementById(FONT_LINK_ID)) return
  const link = document.createElement("link")
  link.id = FONT_LINK_ID
  link.rel = "stylesheet"
  link.href = FONT_HREF
  document.head.appendChild(link)
}

const LIGHT_VARS: React.CSSProperties = {
  "--ny-bg": "#8cc4f4",
  "--ny-title": "#03193c",
  "--ny-sub": "rgba(3, 25, 60, 0.78)",
  "--ny-pill-bg": "rgba(255, 255, 255, 0.56)",
  "--ny-pill-border": "rgba(255, 255, 255, 0.88)",
  "--ny-pill-shadow":
    "0 12px 32px rgba(3, 25, 60, 0.16), 0 2px 6px rgba(3, 25, 60, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.92)",
  "--ny-pill-label": "rgba(3, 25, 60, 0.86)",
  "--ny-thumb-bg": "#ffffff",
  "--ny-thumb-fg": "#03193c",
  "--ny-thumb-shadow": "0 5px 16px rgba(3, 25, 60, 0.22), 0 1px 2px rgba(3, 25, 60, 0.10)",
  "--ny-trail": "rgba(255, 255, 255, 0.86)",
  "--ny-trail-label": "#03193c",
  "--ny-ring-track": "rgba(3, 25, 60, 0.12)",
  "--ny-ring-fill": "#03193c",
  "--ny-toggle-bg": "rgba(255, 255, 255, 0.78)",
  "--ny-toggle-border": "rgba(3, 25, 60, 0.14)",
  "--ny-toggle-fg": "#182033",
} as React.CSSProperties

const DARK_VARS: React.CSSProperties = {
  "--ny-bg": "#0b1830",
  "--ny-title": "#fff6e5",
  "--ny-sub": "rgba(255, 240, 214, 0.82)",
  "--ny-pill-bg": "rgba(12, 24, 46, 0.62)",
  "--ny-pill-border": "rgba(255, 242, 218, 0.32)",
  "--ny-pill-shadow":
    "0 12px 30px rgba(4, 10, 22, 0.44), inset 0 1px 0 rgba(255, 248, 232, 0.24)",
  "--ny-pill-label": "rgba(255, 246, 228, 0.92)",
  "--ny-thumb-bg": "#f5ead4",
  "--ny-thumb-fg": "#0d1b34",
  "--ny-thumb-shadow": "0 5px 16px rgba(4, 10, 22, 0.38)",
  "--ny-trail": "rgba(245, 234, 212, 0.28)",
  "--ny-trail-label": "#fff6e5",
  "--ny-ring-track": "rgba(13, 27, 52, 0.18)",
  "--ny-ring-fill": "#0d1b34",
  "--ny-toggle-bg": "rgba(12, 24, 46, 0.72)",
  "--ny-toggle-border": "rgba(255, 255, 255, 0.18)",
  "--ny-toggle-fg": "#F5F7FF",
} as React.CSSProperties

/* ─────────────────────────────────────────────────────────────────────────
 * Book Dimensions & Fold Math (matched to once-upon-a-design)
 * ───────────────────────────────────────────────────────────────────────── */

const W = 4.07 // page width, gutter to fore-edge
const H = 2.255 // half page depth
const BW = 4.2 // board width
const BH = 2.34 // half board depth
const B = 0.096 // board thickness
const D = 0.032 // thickness of each turning leaf stack
const LEAF = 0.016 // visible card thickness of the turning leaf
const FL = 0.12 // front bound filler
const FR = 0.12 // back bound filler
const N_SPREADS = 3 // total pop-up spreads inside the book (0 = closed, 1..3 = open)
const X0 = -0.02 // board inner edge relative to gutter
const ALPHA = (74 * Math.PI) / 180 // rigid pop-up fold angle
const SA = Math.sin(ALPHA)
const CA = Math.cos(ALPHA)
const ZAXIS = new T.Vector3(0, 0, 1)
const HDRI_SUN = 0.2 * Math.PI
const ENV = 0.9

const THUMB_SIZE = 44
const TRACK_PAD = 4
const DRAG_COMPLETE_THRESHOLD = 0.86
const FLICK_VELOCITY_PX = 520
const AUTO_COMPLETE_THRESHOLD = 0.99

const THUMB_RING_R = 19.5
const THUMB_RING_CIRC = 2 * Math.PI * THUMB_RING_R
const CHAPTER_LABELS = ["Winter Fuji", "Solar Eclipse", "First Sunrise"] as const

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
const lerp = T.MathUtils.lerp
const smooth = (a: number, b: number, x: number) => {
  const u = clamp((x - a) / (b - a), 0, 1)
  return u * u * (3 - 2 * u)
}
const dir = (phi: number) => new T.Vector3(Math.cos(phi), Math.sin(phi), 0)
const nor = (phi: number) => new T.Vector3(-Math.sin(phi), Math.cos(phi), 0)
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

/* ─────────────────────────────────────────────────────────────────────────
 * 3 Cohesive New Year Pop-Up Spreads (1024–1292px watercolor-and-ink)
 *  Spread 1 (/pop/s1/): Fresh Morning Hills & Garden
 *  Spread 2 (/pop/s2/): Alpine Mountains, Waterfall & Bridge
 *  Spread 3 (/pop/s5/): First Sunrise Village (2027 Finale!)
 * ───────────────────────────────────────────────────────────────────────── */

interface PieceSpec {
  url?: string
  procKey?: string
  key: string
  x: number
  z: number
  h: number
  stem?: number
  sway?: number
  water?: number
}

interface SpreadDef {
  pageL: string
  pageR: string
  pieces: ReadonlyArray<PieceSpec>
}

const NY_ART = "/art/newyear-book"

const SPREAD_DEFS: Record<number, SpreadDef> = {
  // Spread I — Winter First Snow & 2027 Fire Goat Shrine (100% custom winter world)
  1: {
    pageL: `${NY_ART}/page-winter-L.webp`,
    pageR: `${NY_ART}/page-winter-R.webp`,
    pieces: [
      { url: `${NY_ART}/fuji-ridge.webp`, key: "fuji", x: 0, z: -1.52, h: 1.08 },
      { url: `${NY_ART}/snow-pine.webp`, key: "pine", x: -2.18, z: -0.06, h: 1.96, sway: 0.004 },
      { url: `${NY_ART}/teahouse.webp`, key: "teahouse", x: 2.08, z: -0.02, h: 1.66 },
      { url: `${NY_ART}/drum-bridge.webp`, key: "bridge", x: 0, z: 0.44, h: 0.94 },
      { url: `${NY_ART}/paper-lantern.webp`, key: "lanternL", x: -2.92, z: 0.56, h: 0.80, stem: 1.24, sway: 0.014 },
      { url: `${NY_ART}/paper-lantern.webp`, key: "lanternR", x: 2.95, z: 0.60, h: 0.78, stem: 1.20, sway: 0.014 },
      { url: `${NY_ART}/stone-lantern.webp`, key: "toro", x: 1.28, z: 0.98, h: 1.08 },
      { url: `${NY_ART}/fire-goat.webp`, key: "goat", x: -1.42, z: 1.18, h: 1.18, sway: 0.006 },
      { url: `${NY_ART}/scarf-fox.webp`, key: "fox", x: -2.86, z: 1.48, h: 1.02, sway: 0.005 },
      { procKey: "goatTag", key: "goatTag", x: -1.42, z: 0.06, h: 0.48, stem: 1.28, sway: 0.010 },
      { procKey: "janTag", key: "janTag", x: 2.16, z: 1.54, h: 0.66, sway: 0.006 },
    ],
  },
  // Spread II — Lush Waterfall Woodland & Aug 2, 2027 Total Solar Eclipse (totally distinct valley!)
  2: {
    pageL: "/pop/s2/pageL.webp",
    pageR: "/pop/s2/pageR.webp",
    pieces: [
      { url: "/pop/s2/mountains.webp", key: "mountains", x: 0, z: -1.52, h: 0.82 },
      { url: "/pop/s2/oak.webp", key: "oak", x: -1.87, z: 0.24, h: 1.92, sway: 0.004 },
      { url: "/pop/s2/birch.webp", key: "birch", x: 1.87, z: 0.24, h: 1.80, sway: 0.004 },
      { url: "/pop/s2/fall1.webp", key: "fall1", x: 0, z: -0.56, h: 1.26, water: 1 },
      { url: "/pop/s2/fall2.webp", key: "fall2", x: 0, z: 0.10, h: 0.82, water: 1 },
      { url: "/pop/s2/fall3.webp", key: "fall3", x: 0, z: 0.74, h: 0.62, water: 1 },
      { url: `${NY_ART}/solar-eclipse.webp`, key: "eclipse", x: -0.96, z: 0.34, h: 1.08, stem: 1.38, sway: 0.009 },
      { url: `${NY_ART}/wave-balloon.webp`, key: "balloon", x: 1.56, z: 0.74, h: 0.88, stem: 1.58, sway: 0.012 },
      { url: "/pop/s2/bridge.webp", key: "woodBridge", x: 0, z: 1.32, h: 0.62 },
      { url: "/pop/s2/log.webp", key: "log", x: -2.92, z: 1.48, h: 0.60 },
      { procKey: "eclipseTag", key: "eclipseTag", x: 2.38, z: 1.28, h: 0.56, sway: 0.006 },
      { procKey: "solstice", key: "solstice", x: 1.12, z: 1.66, h: 0.48, sway: 0.008 },
      { url: "/pop/s2/mushrooms.webp", key: "mushrooms", x: -0.86, z: 1.84, h: 0.48 },
      { url: "/pop/s2/ferns.webp", key: "ferns", x: 2.28, z: 1.78, h: 0.70, sway: 0.01 },
      { url: "/pop/s2/floor.webp", key: "floor", x: -2.25, z: 1.80, h: 0.40, sway: 0.006 },
    ],
  },
  // Spread III — First Sunrise Sakura Festival & 2027 Village Finale (warm golden-blossom world!)
  3: {
    pageL: `${NY_ART}/page-meadow-L.webp`,
    pageR: `${NY_ART}/page-meadow-R.webp`,
    pieces: [
      { url: `${NY_ART}/sunrise-arch.webp`, key: "sunrise", x: 0, z: -1.16, h: 1.86 },
      { url: "/pop/s5/forest.webp", key: "forest", x: -2.02, z: 0.72, h: 0.72 },
      { url: "/pop/s5/rainbow.webp", key: "rainbow", x: 0, z: 0.24, h: 2.18 },
      { url: `${NY_ART}/sakura-tree.webp`, key: "sakura", x: -2.38, z: 0.14, h: 2.04, sway: 0.005 },
      { url: "/pop/s5/cottage.webp", key: "cottage", x: 2.46, z: 0.64, h: 1.58 },
      { url: `${NY_ART}/torii-gate.webp`, key: "torii", x: 0, z: 0.74, h: 1.38 },
      { procKey: "bunting", key: "bunting", x: 0, z: 0.38, h: 0.56, stem: 1.66, sway: 0.008 },
      { url: `${NY_ART}/tancho-crane.webp`, key: "craneL", x: -1.42, z: 0.62, h: 0.76, stem: 1.48, sway: 0.014 },
      { url: `${NY_ART}/tancho-crane.webp`, key: "craneR", x: 1.58, z: 0.56, h: 0.70, stem: 1.54, sway: 0.014 },
      { url: "/pop/s5/flowers.webp", key: "flowers", x: 2.08, z: 1.24, h: 0.68, sway: 0.008 },
      { procKey: "numeral2027", key: "numeral2027", x: 0, z: 1.34, h: 0.94 },
      { procKey: "sparkler", key: "sparklerL", x: -1.52, z: 1.46, h: 0.60, stem: 0.44, sway: 0.016 },
      { procKey: "sparkler", key: "sparklerR", x: 1.52, z: 1.46, h: 0.60, stem: 0.44, sway: 0.016 },
      { url: "/pop/s5/meadow.webp", key: "meadow", x: -2.18, z: 1.72, h: 0.38, sway: 0.008 },
      { url: "/pop/s5/cat.webp", key: "cat", x: -2.98, z: 1.98, h: 0.44 },
    ],
  },
}

/* ─────────────────────────────────────────────────────────────────────────
 * Storybook Die-Cut 2027 Milestone Cutouts (sharp CanvasTextures with
 * warm #faf3e2 cream cardstock borders & sepia ink matching once-upon-a-design!)
 * ───────────────────────────────────────────────────────────────────────── */

function create2027CutoutTextures(yearStr: string): Record<string, T.CanvasTexture> {
  const CREAM = "#faf3e2"
  const INK = "#3a2518"
  const GOLD = "#d49a3a"
  const GOLD_LIGHT = "#f5d47e"
  const CORAL = "#d95b45"
  const TEAL = "#3d8294"
  const NAVY = "#182d52"

  const finish = (c: HTMLCanvasElement) => {
    const tex = new T.CanvasTexture(c)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 8
    return tex
  }

  // 1. Fire Goat Lunar New Year Medallion (Feb 6, 2027)
  const goatC = document.createElement("canvas")
  goatC.width = 512
  goatC.height = 560
  const gg = goatC.getContext("2d")!
  gg.fillStyle = CREAM
  gg.beginPath()
  gg.arc(256, 240, 214, 0, Math.PI * 2)
  gg.fill()
  gg.beginPath()
  gg.roundRect(42, 412, 428, 122, 26)
  gg.fill()
  gg.fillStyle = CORAL
  gg.beginPath()
  gg.arc(256, 240, 192, 0, Math.PI * 2)
  gg.fill()
  gg.fillStyle = "#fff5e2"
  gg.beginPath()
  gg.arc(256, 240, 174, 0, Math.PI * 2)
  gg.fill()
  gg.strokeStyle = GOLD
  gg.lineWidth = 6
  gg.beginPath()
  gg.arc(256, 240, 162, 0, Math.PI * 2)
  gg.stroke()

  gg.strokeStyle = INK
  gg.lineWidth = 5
  gg.lineJoin = "round"
  gg.lineCap = "round"
  gg.fillStyle = GOLD_LIGHT
  for (const sgn of [-1, 1]) {
    gg.beginPath()
    gg.moveTo(256 + sgn * 28, 184)
    gg.quadraticCurveTo(256 + sgn * 108, 108, 256 + sgn * 116, 176)
    gg.quadraticCurveTo(256 + sgn * 84, 152, 256 + sgn * 48, 200)
    gg.closePath()
    gg.fill()
    gg.stroke()
  }
  gg.fillStyle = "#f2dfd0"
  for (const sgn of [-1, 1]) {
    gg.beginPath()
    gg.ellipse(256 + sgn * 68, 232, 34, 15, sgn * -0.45, 0, Math.PI * 2)
    gg.fill()
    gg.stroke()
  }
  gg.fillStyle = "#fffdf6"
  gg.beginPath()
  gg.arc(256, 192, 32, 0, Math.PI * 2)
  gg.arc(224, 204, 24, 0, Math.PI * 2)
  gg.arc(288, 204, 24, 0, Math.PI * 2)
  gg.fill()
  gg.fillStyle = "#fff8ea"
  gg.beginPath()
  gg.ellipse(256, 260, 56, 68, 0, 0, Math.PI * 2)
  gg.fill()
  gg.stroke()
  gg.fillStyle = CORAL
  gg.beginPath()
  gg.ellipse(256, 336, 48, 18, 0, 0, Math.PI * 2)
  gg.fill()
  gg.stroke()
  gg.beginPath()
  gg.arc(236, 256, 8, Math.PI * 1.1, Math.PI * 1.9)
  gg.stroke()
  gg.beginPath()
  gg.arc(276, 256, 8, Math.PI * 1.1, Math.PI * 1.9)
  gg.stroke()
  gg.fillStyle = "#e8988a"
  gg.beginPath()
  gg.arc(224, 272, 10, 0, Math.PI * 2)
  gg.arc(288, 272, 10, 0, Math.PI * 2)
  gg.fill()
  gg.fillStyle = INK
  gg.beginPath()
  gg.ellipse(256, 286, 8, 5, 0, 0, Math.PI * 2)
  gg.fill()
  gg.beginPath()
  gg.moveTo(256, 291)
  gg.lineTo(256, 302)
  gg.moveTo(246, 304)
  gg.quadraticCurveTo(256, 312, 266, 304)
  gg.stroke()
  gg.fillStyle = CORAL
  gg.beginPath()
  gg.roundRect(62, 428, 388, 90, 18)
  gg.fill()
  gg.strokeStyle = GOLD_LIGHT
  gg.lineWidth = 3
  gg.stroke()
  gg.fillStyle = CREAM
  gg.textAlign = "center"
  gg.textBaseline = "middle"
  gg.font = '600 32px "Instrument Sans", system-ui, sans-serif'
  gg.fillText(`FEB 6 · ${yearStr}`, 256, 458)
  gg.font = 'italic 400 30px "Instrument Serif", Georgia, serif'
  gg.fillText("Year of the Fire Goat", 256, 496)

  // 2. Total Solar Eclipse Medallion (Aug 2, 2027)
  const ecC = document.createElement("canvas")
  ecC.width = 512
  ecC.height = 560
  const eg = ecC.getContext("2d")!
  eg.fillStyle = CREAM
  eg.beginPath()
  eg.arc(256, 240, 214, 0, Math.PI * 2)
  eg.fill()
  eg.beginPath()
  eg.roundRect(40, 412, 432, 122, 26)
  eg.fill()
  eg.fillStyle = NAVY
  eg.beginPath()
  eg.arc(256, 240, 192, 0, Math.PI * 2)
  eg.fill()
  eg.save()
  eg.translate(256, 240)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const len = i % 2 === 0 ? 174 : 138
    eg.strokeStyle = i % 2 === 0 ? GOLD_LIGHT : "rgba(255,220,148,0.55)"
    eg.lineWidth = i % 2 === 0 ? 6 : 3
    eg.beginPath()
    eg.moveTo(Math.cos(a) * 86, Math.sin(a) * 86)
    eg.lineTo(Math.cos(a) * len, Math.sin(a) * len)
    eg.stroke()
  }
  const corona = eg.createRadialGradient(0, 0, 74, 0, 0, 142)
  corona.addColorStop(0, "rgba(255,244,196,0.95)")
  corona.addColorStop(0.55, "rgba(245,180,82,0.55)")
  corona.addColorStop(1, "rgba(24,45,82,0)")
  eg.fillStyle = corona
  eg.beginPath()
  eg.arc(0, 0, 142, 0, Math.PI * 2)
  eg.fill()
  eg.fillStyle = "#0f1e3a"
  eg.beginPath()
  eg.arc(0, 0, 82, 0, Math.PI * 2)
  eg.fill()
  eg.strokeStyle = "#fff6d6"
  eg.lineWidth = 4
  eg.stroke()
  eg.fillStyle = "#fffdf2"
  eg.beginPath()
  eg.arc(58, -58, 12, 0, Math.PI * 2)
  eg.fill()
  eg.restore()
  eg.fillStyle = NAVY
  eg.beginPath()
  eg.roundRect(60, 428, 392, 90, 18)
  eg.fill()
  eg.strokeStyle = GOLD_LIGHT
  eg.lineWidth = 3
  eg.stroke()
  eg.fillStyle = GOLD_LIGHT
  eg.textAlign = "center"
  eg.textBaseline = "middle"
  eg.font = '600 32px "Instrument Sans", system-ui, sans-serif'
  eg.fillText(`AUG 2 · ${yearStr}`, 256, 458)
  eg.fillStyle = CREAM
  eg.font = 'italic 400 30px "Instrument Serif", Georgia, serif'
  eg.fillText("Total Solar Eclipse", 256, 496)

  // 3. JAN 1 First Page Vintage Ticket Tag
  const janC = document.createElement("canvas")
  janC.width = 420
  janC.height = 280
  const jg = janC.getContext("2d")!
  jg.fillStyle = CREAM
  jg.beginPath()
  jg.roundRect(14, 14, 392, 252, 22)
  jg.fill()
  jg.strokeStyle = CORAL
  jg.lineWidth = 6
  jg.setLineDash([16, 10])
  jg.strokeRect(36, 36, 348, 208)
  jg.setLineDash([])
  jg.fillStyle = CORAL
  jg.textAlign = "center"
  jg.textBaseline = "middle"
  jg.font = '600 44px "Instrument Sans", system-ui, sans-serif'
  jg.fillText("JAN 1", 210, 108)
  jg.fillStyle = INK
  jg.font = 'italic 400 46px "Instrument Serif", Georgia, serif'
  jg.fillText("Chapter One", 210, 168)
  jg.font = '500 22px "Instrument Sans", system-ui, sans-serif'
  jg.fillStyle = TEAL
  jg.fillText(`PAGE 1 OF 365 · ${yearStr}`, 210, 212)

  // 4. JUN 21 Summer Solstice Charm Card
  const solC = document.createElement("canvas")
  solC.width = 360
  solC.height = 260
  const sg = solC.getContext("2d")!
  sg.fillStyle = CREAM
  sg.beginPath()
  sg.roundRect(12, 12, 336, 236, 24)
  sg.fill()
  sg.strokeStyle = GOLD
  sg.lineWidth = 5
  sg.strokeRect(28, 28, 304, 204)
  sg.fillStyle = GOLD_LIGHT
  sg.beginPath()
  sg.arc(180, 96, 34, 0, Math.PI * 2)
  sg.fill()
  sg.strokeStyle = INK
  sg.lineWidth = 3.5
  sg.stroke()
  sg.fillStyle = INK
  sg.textAlign = "center"
  sg.textBaseline = "middle"
  sg.font = '600 28px "Instrument Sans", system-ui, sans-serif'
  sg.fillText("JUN 21", 180, 164)
  sg.fillStyle = TEAL
  sg.font = 'italic 400 34px "Instrument Serif", Georgia, serif'
  sg.fillText("Summer Solstice", 180, 204)

  // 5. Monumental Die-Cut "2027" Sculpted Cardstock Numeral
  const numC = document.createElement("canvas")
  numC.width = 960
  numC.height = 420
  const ng = numC.getContext("2d")!
  ng.textAlign = "center"
  ng.textBaseline = "middle"
  ng.font = '400 300px "Instrument Serif", Georgia, serif'
  ng.lineJoin = "round"
  ng.strokeStyle = CREAM
  ng.lineWidth = 46
  ng.strokeText(yearStr, 480, 224)
  ng.fillStyle = "#c9a870"
  ng.fillText(yearStr, 484, 232)
  const nGrad = ng.createLinearGradient(200, 90, 760, 340)
  nGrad.addColorStop(0, "#ffe49e")
  nGrad.addColorStop(0.5, "#f0ae4a")
  nGrad.addColorStop(1, "#d95b45")
  ng.fillStyle = nGrad
  ng.fillText(yearStr, 480, 224)
  ng.strokeStyle = INK
  ng.lineWidth = 5
  ng.strokeText(yearStr, 480, 224)

  // 6. Arched Vintage Paper Pennant Bunting ("HELLO · 2027")
  const bunC = document.createElement("canvas")
  bunC.width = 960
  bunC.height = 280
  const bg = bunC.getContext("2d")!
  const letters = ["H", "E", "L", "L", "O", "·", ...yearStr.split("")]
  const colors = [CORAL, GOLD, TEAL, "#729e68", CORAL, GOLD, NAVY, CORAL, GOLD, TEAL]
  bg.strokeStyle = CREAM
  bg.lineWidth = 18
  bg.beginPath()
  bg.moveTo(40, 48)
  bg.quadraticCurveTo(480, 128, 920, 48)
  bg.stroke()
  bg.strokeStyle = INK
  bg.lineWidth = 4
  bg.beginPath()
  bg.moveTo(40, 48)
  bg.quadraticCurveTo(480, 128, 920, 48)
  bg.stroke()

  letters.forEach((ch, idx) => {
    const t = (idx + 0.5) / letters.length
    const x = 64 + t * 832
    const y = (1 - t) * (1 - t) * 48 + 2 * (1 - t) * t * 128 + t * t * 48
    const ang = (t - 0.5) * -0.18
    bg.save()
    bg.translate(x, y)
    bg.rotate(ang)
    bg.fillStyle = CREAM
    bg.beginPath()
    bg.moveTo(-36, -6)
    bg.lineTo(36, -6)
    bg.lineTo(0, 108)
    bg.closePath()
    bg.fill()
    bg.fillStyle = colors[idx % colors.length]
    bg.beginPath()
    bg.moveTo(-29, 0)
    bg.lineTo(29, 0)
    bg.lineTo(0, 94)
    bg.closePath()
    bg.fill()
    bg.strokeStyle = INK
    bg.lineWidth = 3
    bg.stroke()
    bg.fillStyle = CREAM
    bg.textAlign = "center"
    bg.textBaseline = "middle"
    bg.font = '600 32px "Instrument Sans", system-ui, sans-serif'
    bg.fillText(ch, 0, 34)
    bg.restore()
  })

  // 7. Hand-Inked Golden Starburst Sparkler Cutout
  const spC = document.createElement("canvas")
  spC.width = 360
  spC.height = 360
  const spg = spC.getContext("2d")!
  spg.save()
  spg.translate(180, 180)
  spg.fillStyle = CREAM
  spg.beginPath()
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    const rr = i % 2 === 0 ? 156 : 72
    if (i === 0) spg.moveTo(Math.cos(a) * rr, Math.sin(a) * rr)
    else spg.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
  }
  spg.closePath()
  spg.fill()
  const sGrad = spg.createRadialGradient(0, 0, 12, 0, 0, 134)
  sGrad.addColorStop(0, "#fff8db")
  sGrad.addColorStop(0.55, GOLD_LIGHT)
  sGrad.addColorStop(1, CORAL)
  spg.fillStyle = sGrad
  spg.beginPath()
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    const rr = i % 2 === 0 ? 136 : 54
    if (i === 0) spg.moveTo(Math.cos(a) * rr, Math.sin(a) * rr)
    else spg.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
  }
  spg.closePath()
  spg.fill()
  spg.strokeStyle = INK
  spg.lineWidth = 4
  spg.stroke()
  spg.restore()

  // Compact ribbon tags paired with the bespoke Nano Banana Fire Goat & Solar Eclipse art
  const goatTagC = document.createElement("canvas")
  goatTagC.width = 440
  goatTagC.height = 148
  const gtg = goatTagC.getContext("2d")!
  gtg.fillStyle = CREAM
  gtg.beginPath()
  gtg.roundRect(10, 10, 420, 128, 22)
  gtg.fill()
  gtg.fillStyle = CORAL
  gtg.beginPath()
  gtg.roundRect(24, 24, 392, 100, 16)
  gtg.fill()
  gtg.strokeStyle = GOLD_LIGHT
  gtg.lineWidth = 3
  gtg.stroke()
  gtg.fillStyle = CREAM
  gtg.textAlign = "center"
  gtg.textBaseline = "middle"
  gtg.font = '600 30px "Instrument Sans", system-ui, sans-serif'
  gtg.fillText(`FEB 6 · ${yearStr}`, 220, 56)
  gtg.font = 'italic 400 30px "Instrument Serif", Georgia, serif'
  gtg.fillText("Year of the Fire Goat", 220, 94)

  const ecTagC = document.createElement("canvas")
  ecTagC.width = 440
  ecTagC.height = 160
  const etg = ecTagC.getContext("2d")!
  etg.fillStyle = CREAM
  etg.beginPath()
  etg.roundRect(10, 10, 420, 140, 22)
  etg.fill()
  etg.fillStyle = NAVY
  etg.beginPath()
  etg.roundRect(24, 24, 392, 112, 16)
  etg.fill()
  etg.strokeStyle = GOLD_LIGHT
  etg.lineWidth = 3
  etg.stroke()
  etg.fillStyle = GOLD_LIGHT
  etg.textAlign = "center"
  etg.textBaseline = "middle"
  etg.font = '600 30px "Instrument Sans", system-ui, sans-serif'
  etg.fillText(`AUG 2 · ${yearStr}`, 220, 62)
  etg.fillStyle = CREAM
  etg.font = 'italic 400 32px "Instrument Serif", Georgia, serif'
  etg.fillText("Total Solar Eclipse", 220, 102)

  return {
    fireGoat: finish(goatC),
    eclipse: finish(ecC),
    goatTag: finish(goatTagC),
    eclipseTag: finish(ecTagC),
    janTag: finish(janC),
    solstice: finish(solC),
    numeral2027: finish(numC),
    bunting: finish(bunC),
    sparkler: finish(spC),
  }
}

/* ─────────────────────────────────────────────────────────────────────────
 * Realistic 3D-Projected Pyrotechnic Firework Engine (ported verbatim from
 * firework-celebrate.tsx: 5 shell types, quadratic aerodynamic drag,
 * tapered filament trails, hot-white cooling ramp, dragon-egg crackles,
 * mortar launch comets, light & dark mineral-salt palettes).
 * Fires STRICTLY ONCE per mount when the book opens for the first time.
 * ───────────────────────────────────────────────────────────────────────── */

type FwRGB = { r: number; g: number; b: number }
type FwShellKind = "chrysanthemum" | "kamuro" | "peony-pistil" | "crackle-willow" | "brocade-palm"

interface FwPalette {
  outer: FwRGB
  pistil: FwRGB
  tail: FwRGB
  lightOuter: FwRGB
  lightPistil: FwRGB
  lightTail: FwRGB
}

interface FwParticle {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  age: number
  maxAge: number
  gravity: number
  dragCoeff: number
  thickness: number
  baseRGB: FwRGB
  tailRGB: FwRGB
  coolRGB: FwRGB
  trail: Array<{ x: number; y: number }>
  maxTrail: number
  strobe: boolean
  strobeFreq: number
  strobePhase: number
  crackleSplit: boolean
  hasCrackled: boolean
  shedEmbers: boolean
  isSpark: boolean
  depthAlpha: number
  hotTipFrac: number
}

interface FwShell {
  x: number
  y: number
  startX: number
  startY: number
  targetX: number
  targetY: number
  age: number
  flightDuration: number
  kind: FwShellKind
  palette: FwPalette
  depthScale: number
  scale: number
  delay: number
  hasLaunched: boolean
  trail: Array<{ x: number; y: number }>
}

interface FwFlash {
  x: number
  y: number
  age: number
  maxAge: number
  radius: number
  colorRGB: FwRGB
  strength: number
}

const FW_WHITE: FwRGB = { r: 255, g: 252, b: 244 }
const FW_GOLD_SPARK: FwRGB = { r: 255, g: 214, b: 120 }
const FW_GOLD_DARK: FwRGB = { r: 184, g: 92, b: 12 }
const FW_FLAME_ORANGE: FwRGB = { r: 255, g: 126, b: 42 }
const FW_EMBER_DEEP: FwRGB = { r: 118, g: 38, b: 14 }
const FW_MAX_PARTICLES = 3200

const fwHex = (hex: string): FwRGB => ({
  r: parseInt(hex.slice(1, 3), 16),
  g: parseInt(hex.slice(3, 5), 16),
  b: parseInt(hex.slice(5, 7), 16),
})
const fwMix = (a: FwRGB, b: FwRGB, t: number): FwRGB => ({
  r: Math.round(a.r + (b.r - a.r) * t),
  g: Math.round(a.g + (b.g - a.g) * t),
  b: Math.round(a.b + (b.b - a.b) * t),
})
const fwRand = (a: number, b: number) => a + Math.random() * (b - a)
const fwSphereDir = () => {
  const u = Math.random() * 2 - 1
  const phi = Math.random() * Math.PI * 2
  const r = Math.sqrt(Math.max(0, 1 - u * u))
  return { x: r * Math.cos(phi), y: u, z: r * Math.sin(phi) }
}

const FW_PALETTES: ReadonlyArray<FwPalette> = [
  // Solar Gold
  { outer: fwHex("#FFD24C"), pistil: fwHex("#FFF6D4"), tail: fwHex("#D9881E"), lightOuter: fwHex("#B45309"), lightPistil: fwHex("#92400E"), lightTail: fwHex("#78350F") },
  // Strontium Crimson
  { outer: fwHex("#FF3B4E"), pistil: fwHex("#FFC2C8"), tail: fwHex("#B8182A"), lightOuter: fwHex("#BE123C"), lightPistil: fwHex("#9F1239"), lightTail: fwHex("#881337") },
  // Flamingo Rose
  { outer: fwHex("#FF6A9E"), pistil: fwHex("#FFD9E7"), tail: fwHex("#B83264"), lightOuter: fwHex("#DB2777"), lightPistil: fwHex("#BE185D"), lightTail: fwHex("#9D174D") },
  // Electric Cyan
  { outer: fwHex("#2EEBFF"), pistil: fwHex("#D4FAFF"), tail: fwHex("#0C8DA8"), lightOuter: fwHex("#0E7490"), lightPistil: fwHex("#155E75"), lightTail: fwHex("#164E63") },
  // Blazing Tangerine
  { outer: fwHex("#FF7A26"), pistil: fwHex("#FFE0BD"), tail: fwHex("#C2440E"), lightOuter: fwHex("#C2410C"), lightPistil: fwHex("#9A3412"), lightTail: fwHex("#7C2D12") },
]

function createRealisticFireworks() {
  const shells: FwShell[] = []
  const particles: FwParticle[] = []
  const flashes: FwFlash[] = []
  const spriteCache = new Map<string, HTMLCanvasElement>()

  const getSprite = (key: string, rgb: FwRGB, coreWhite: boolean) => {
    const cached = spriteCache.get(key)
    if (cached) return cached
    const c = document.createElement("canvas")
    c.width = c.height = 64
    const g = c.getContext("2d")
    if (!g) return null
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    if (coreWhite) {
      gr.addColorStop(0, "rgba(255,252,240,1)")
      gr.addColorStop(0.18, `rgba(${rgb.r},${rgb.g},${rgb.b},0.84)`)
      gr.addColorStop(0.45, `rgba(${rgb.r},${rgb.g},${rgb.b},0.18)`)
      gr.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`)
    } else {
      gr.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},0.56)`)
      gr.addColorStop(0.32, `rgba(${rgb.r},${rgb.g},${rgb.b},0.20)`)
      gr.addColorStop(0.68, `rgba(${rgb.r},${rgb.g},${rgb.b},0.05)`)
      gr.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`)
    }
    g.fillStyle = gr
    g.fillRect(0, 0, 64, 64)
    spriteCache.set(key, c)
    return c
  }

  const pushP = (p: FwParticle) => {
    if (particles.length >= FW_MAX_PARTICLES) {
      const idx = particles.findIndex((x) => x.isSpark)
      if (idx >= 0) particles.splice(idx, 1)
      else particles.shift()
    }
    particles.push(p)
  }

  const detonate = (sh: FwShell, isLight: boolean) => {
    const outer = isLight ? sh.palette.lightOuter : sh.palette.outer
    const pistil = isLight ? sh.palette.lightPistil : sh.palette.pistil
    const tail = isLight ? sh.palette.lightTail : sh.palette.tail
    const cool = isLight ? tail : fwMix(tail, { r: 22, g: 18, b: 28 }, 0.42)
    const s = sh.scale * sh.depthScale * 1.12
    const depthAlpha = 0.78 + 0.22 * sh.depthScale

    flashes.push(
      { x: sh.x, y: sh.y, age: 0, maxAge: 0.26, radius: 150 * s, colorRGB: outer, strength: isLight ? 0.16 : 0.28 * depthAlpha },
      { x: sh.x, y: sh.y, age: 0, maxAge: 0.08, radius: 26 * s, colorRGB: FW_WHITE, strength: isLight ? 0.15 : 0.28 * depthAlpha },
    )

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
      col: FwRGB
      tCol: FwRGB
      strobeChance: number
      shedChance: number
      crackleChance: number
      yLift?: number
    }) => {
      const squashX = fwRand(0.9, 1.12)
      const squashY = fwRand(0.88, 1.08)
      const rotA = fwRand(0, Math.PI * 2)
      const cosR = Math.cos(rotA)
      const sinR = Math.sin(rotA)
      for (let i = 0; i < opts.count; i++) {
        const d = fwSphereDir()
        const dx0 = d.x * squashX
        const dy0 = d.y * squashY
        const dx = dx0 * cosR - dy0 * sinR
        const dy = dx0 * sinR + dy0 * cosR
        const asym = 0.78 + Math.random() * 0.42
        const spd = fwRand(opts.speedMin, opts.speedMax) * s * asym
        pushP({
          x: sh.x + dx * 2,
          y: sh.y + dy * 2,
          z: 0,
          vx: dx * spd,
          vy: dy * spd + (opts.yLift ?? 0),
          vz: d.z * spd,
          age: 0,
          maxAge: fwRand(opts.lifeMin, opts.lifeMax),
          gravity: opts.gravity * fwRand(0.86, 1.14),
          dragCoeff: opts.dragCoeff * fwRand(0.9, 1.14),
          thickness: opts.thickness * fwRand(0.8, 1.24) * clamp(Math.pow(s, 0.34), 0.9, 1.24),
          baseRGB: opts.col,
          tailRGB: opts.tCol,
          coolRGB: cool,
          trail: [{ x: sh.x, y: sh.y }],
          maxTrail: opts.maxTrail,
          strobe: Math.random() < opts.strobeChance,
          strobeFreq: fwRand(18, 36),
          strobePhase: fwRand(0, Math.PI * 2),
          crackleSplit: Math.random() < opts.crackleChance,
          hasCrackled: false,
          shedEmbers: Math.random() < opts.shedChance,
          isSpark: false,
          depthAlpha,
          hotTipFrac: fwRand(0.24, 0.44),
        })
      }
    }

    if (sh.kind === "kamuro") {
      spawnCloud({ count: 132, speedMin: 185, speedMax: 365, dragCoeff: 0.0118, gravity: 72, lifeMin: 1.55, lifeMax: 2.2, thickness: 1.55, maxTrail: 18, col: outer, tCol: tail, strobeChance: 0.16, shedChance: 0.36, crackleChance: 0.06, yLift: -6 })
      spawnCloud({ count: 38, speedMin: 55, speedMax: 150, dragCoeff: 0.013, gravity: 64, lifeMin: 0.9, lifeMax: 1.4, thickness: 1.25, maxTrail: 10, col: pistil, tCol: outer, strobeChance: 0.42, shedChance: 0.12, crackleChance: 0 })
    } else if (sh.kind === "chrysanthemum") {
      spawnCloud({ count: 140, speedMin: 245, speedMax: 410, dragCoeff: 0.0124, gravity: 62, lifeMin: 1.25, lifeMax: 1.78, thickness: 1.6, maxTrail: 17, col: outer, tCol: tail, strobeChance: 0.18, shedChance: 0.16, crackleChance: 0 })
      spawnCloud({ count: 54, speedMin: 95, speedMax: 195, dragCoeff: 0.0138, gravity: 56, lifeMin: 0.92, lifeMax: 1.35, thickness: 1.35, maxTrail: 10, col: pistil, tCol: outer, strobeChance: 0.28, shedChance: 0.06, crackleChance: 0 })
    } else if (sh.kind === "crackle-willow") {
      spawnCloud({ count: 96, speedMin: 205, speedMax: 360, dragCoeff: 0.0116, gravity: 70, lifeMin: 1.05, lifeMax: 1.5, thickness: 1.55, maxTrail: 15, col: outer, tCol: tail, strobeChance: 0.12, shedChance: 0.26, crackleChance: 0.62, yLift: -4 })
    } else if (sh.kind === "brocade-palm") {
      for (let i = 0; i < 28; i++) {
        const d = fwSphereDir()
        const spd = fwRand(195, 355) * s
        for (let c = 0; c < 2; c++) {
          pushP({
            x: sh.x + fwRand(-3, 3), y: sh.y + fwRand(-3, 3), z: 0,
            vx: d.x * spd + fwRand(-38, 38), vy: d.y * spd - 6 + fwRand(-38, 38), vz: d.z * spd + fwRand(-38, 38),
            age: 0, maxAge: fwRand(1.3, 1.88), gravity: 78 * fwRand(0.86, 1.14), dragCoeff: 0.0115 * fwRand(0.92, 1.12),
            thickness: fwRand(1.3, 1.85) * Math.max(0.8, s * 0.88),
            baseRGB: outer, tailRGB: tail, coolRGB: cool,
            trail: [{ x: sh.x, y: sh.y }], maxTrail: 17,
            strobe: Math.random() < 0.18, strobeFreq: fwRand(18, 32), strobePhase: fwRand(0, Math.PI * 2),
            crackleSplit: false, hasCrackled: false, shedEmbers: Math.random() < 0.65,
            isSpark: false, depthAlpha, hotTipFrac: 0.34,
          })
        }
      }
      spawnCloud({ count: 68, speedMin: 70, speedMax: 185, dragCoeff: 0.0138, gravity: 62, lifeMin: 0.88, lifeMax: 1.35, thickness: 1.25, maxTrail: 9, col: pistil, tCol: outer, strobeChance: 0.52, shedChance: 0.05, crackleChance: 0 })
    } else {
      spawnCloud({ count: 132, speedMin: 275, speedMax: 400, dragCoeff: 0.0118, gravity: 68, lifeMin: 1.2, lifeMax: 1.7, thickness: 1.65, maxTrail: 15, col: outer, tCol: tail, strobeChance: 0.14, shedChance: 0.1, crackleChance: 0 })
      spawnCloud({ count: 48, speedMin: 88, speedMax: 160, dragCoeff: 0.0135, gravity: 62, lifeMin: 0.88, lifeMax: 1.3, thickness: 1.3, maxTrail: 8, col: pistil, tCol: outer, strobeChance: 0.4, shedChance: 0.04, crackleChance: 0 })
    }
  }

  /** Launch a single grand balanced 5-shell sky salvo rising out of the open book gutter */
  const triggerOnce = (w: number, h: number) => {
    const sx = w * 0.5
    const sy = h * 0.68
    const unitScale = clamp(Math.min(w, h) / 760, 0.72, 1.18)
    const layout: ReadonlyArray<{ tx: number; ty: number; delay: number; kind: FwShellKind; scale: number; depth: number; pal: number }> = [
      { tx: 0.24, ty: 0.26, delay: 0.04, kind: "chrysanthemum", scale: 1.05, depth: 0.96, pal: 1 },
      { tx: 0.76, ty: 0.24, delay: 0.22, kind: "peony-pistil", scale: 1.08, depth: 0.98, pal: 3 },
      { tx: 0.50, ty: 0.18, delay: 0.44, kind: "kamuro", scale: 1.24, depth: 1.06, pal: 0 },
      { tx: 0.36, ty: 0.34, delay: 0.72, kind: "crackle-willow", scale: 0.94, depth: 0.90, pal: 2 },
      { tx: 0.65, ty: 0.32, delay: 0.96, kind: "brocade-palm", scale: 0.98, depth: 0.92, pal: 4 },
    ]
    layout.forEach((b) => {
      const tx = w * b.tx + fwRand(-14, 14)
      const ty = h * b.ty + fwRand(-12, 12)
      const dur = clamp(Math.hypot(tx - sx, ty - sy) / 680, 0.38, 0.76)
      shells.push({
        x: sx, y: sy, startX: sx, startY: sy, targetX: tx, targetY: ty,
        age: 0, flightDuration: dur, kind: b.kind, palette: FW_PALETTES[b.pal],
        depthScale: b.depth, scale: b.scale * unitScale, delay: b.delay,
        hasLaunched: false, trail: [],
      })
    })
  }

  const updateAndDraw = (ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number, dt: number, isLight: boolean) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    if (shells.length === 0 && particles.length === 0 && flashes.length === 0) return

    ctx.globalCompositeOperation = isLight ? "source-over" : "lighter"

    // 1. Soft atmospheric burst flash
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i]
      f.age += dt
      if (f.age >= f.maxAge) { flashes.splice(i, 1); continue }
      const p = f.age / f.maxAge
      const ease = 1 - Math.pow(1 - p, 2.5)
      const rad = f.radius * (0.45 + ease * 0.92)
      const sp = getSprite(`fl-${f.colorRGB.r}-${f.colorRGB.g}-${f.colorRGB.b}`, f.colorRGB, false)
      if (sp) {
        ctx.globalAlpha = Math.pow(1 - p, 2.3) * f.strength
        ctx.drawImage(sp, f.x - rad, f.y - rad, rad * 2, rad * 2)
      }
    }

    // 2. Rising mortar comets launched from book spine
    for (let i = shells.length - 1; i >= 0; i--) {
      const sh = shells[i]
      if (sh.delay > 0) { sh.delay -= dt; continue }
      if (!sh.hasLaunched) { sh.hasLaunched = true; sh.trail.push({ x: sh.x, y: sh.y }) }
      sh.age += dt
      const p = clamp(sh.age / sh.flightDuration, 0, 1)
      const easeT = 1 - Math.pow(1 - p, 2.35)
      const archX = Math.sin(p * Math.PI) * ((sh.targetX - sh.startX) * 0.08)
      const loft = Math.sin(p * Math.PI) * 24
      sh.x = sh.startX + (sh.targetX - sh.startX) * easeT + archX
      sh.y = sh.startY + (sh.targetY - sh.startY) * easeT - loft
      sh.trail.push({ x: sh.x, y: sh.y })
      if (sh.trail.length > 18) sh.trail.shift()

      const cometRGB = isLight ? FW_GOLD_DARK : FW_GOLD_SPARK
      ctx.lineCap = "round"
      for (let j = 1; j < sh.trail.length; j++) {
        const f = j / sh.trail.length
        const f2 = f * f
        ctx.globalAlpha = f2 * (isLight ? 0.20 : 0.26)
        ctx.strokeStyle = `rgb(${FW_FLAME_ORANGE.r},${FW_FLAME_ORANGE.g},${FW_FLAME_ORANGE.b})`
        ctx.lineWidth = Math.max(0.7, f * 3.0)
        ctx.beginPath()
        ctx.moveTo(sh.trail[j - 1].x, sh.trail[j - 1].y)
        ctx.lineTo(sh.trail[j].x, sh.trail[j].y)
        ctx.stroke()

        ctx.globalAlpha = f2 * (isLight ? 0.65 : 0.86)
        ctx.strokeStyle = isLight ? `rgb(${cometRGB.r},${cometRGB.g},${cometRGB.b})` : "#FFF3D2"
        ctx.lineWidth = Math.max(0.45, f * 1.45)
        ctx.beginPath()
        ctx.moveTo(sh.trail[j - 1].x, sh.trail[j - 1].y)
        ctx.lineTo(sh.trail[j].x, sh.trail[j].y)
        ctx.stroke()
      }
      const tip = getSprite(`ct-${cometRGB.r}`, cometRGB, true)
      if (tip) {
        ctx.globalAlpha = isLight ? 0.78 : 0.96
        ctx.drawImage(tip, sh.x - 9.5, sh.y - 9.5, 19, 19)
      }
      if (p >= 1) {
        shells.splice(i, 1)
        detonate(sh, isLight)
      }
    }

    // 3. Ballistic stars, tapered filament tails, dragon-egg crackles & ember shedding
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i]
      p.age += dt
      if (p.age >= p.maxAge) { particles.splice(i, 1); continue }
      const life = p.age / p.maxAge
      const spd3 = Math.hypot(p.vx, p.vy, p.vz)
      const drag = 1 / (1 + p.dragCoeff * spd3 * dt)
      p.vx *= drag
      p.vy = p.vy * drag + p.gravity * dt
      p.vz *= drag
      p.z += p.vz * dt
      const persp = clamp(1 + p.z * 0.0011, 0.72, 1.24)
      p.x += p.vx * dt * persp
      p.y += p.vy * dt * persp

      if (p.maxTrail > 0) {
        p.trail.push({ x: p.x, y: p.y })
        if (p.trail.length > p.maxTrail) p.trail.shift()
      }

      if (p.crackleSplit && !p.hasCrackled && life > 0.72) {
        p.hasCrackled = true
        flashes.push({ x: p.x, y: p.y, age: 0, maxAge: 0.09, radius: 16, colorRGB: FW_WHITE, strength: isLight ? 0.18 : 0.44 })
        for (let k = 0; k < 4; k++) {
          const a = fwRand(0, Math.PI * 2)
          const sp = fwRand(48, 96)
          pushP({
            x: p.x, y: p.y, z: 0,
            vx: Math.cos(a) * sp + p.vx * 0.25, vy: Math.sin(a) * sp + p.vy * 0.25, vz: 0,
            age: 0, maxAge: fwRand(0.14, 0.28), gravity: 110, dragCoeff: 0.012, thickness: fwRand(0.75, 1.15),
            baseRGB: FW_WHITE, tailRGB: isLight ? FW_GOLD_DARK : FW_GOLD_SPARK, coolRGB: FW_EMBER_DEEP,
            trail: [{ x: p.x, y: p.y }], maxTrail: 5,
            strobe: true, strobeFreq: 38, strobePhase: fwRand(0, Math.PI * 2),
            crackleSplit: false, hasCrackled: false, shedEmbers: false,
            isSpark: false, depthAlpha: p.depthAlpha * 0.95, hotTipFrac: 0.65,
          })
        }
        particles.splice(i, 1)
        continue
      }

      if (p.shedEmbers && life > 0.15 && life < 0.88 && Math.random() < (isLight ? 0.06 : 0.11) && particles.length < FW_MAX_PARTICLES - 180) {
        pushP({
          x: p.x + fwRand(-0.8, 0.8), y: p.y + fwRand(-0.8, 0.8), z: 0,
          vx: p.vx * 0.12 + fwRand(-14, 14), vy: p.vy * 0.16 + fwRand(8, 26), vz: 0,
          age: 0, maxAge: fwRand(0.16, 0.34), gravity: 88, dragCoeff: 0.016, thickness: fwRand(0.55, 0.95),
          baseRGB: isLight ? FW_GOLD_DARK : FW_GOLD_SPARK, tailRGB: FW_EMBER_DEEP, coolRGB: FW_EMBER_DEEP,
          trail: [], maxTrail: 0,
          strobe: Math.random() < 0.4, strobeFreq: fwRand(26, 44), strobePhase: fwRand(0, Math.PI * 2),
          crackleSplit: false, hasCrackled: false, shedEmbers: false,
          isSpark: true, depthAlpha: p.depthAlpha * 0.56, hotTipFrac: 0.3,
        })
      }

      let alpha = Math.pow(1 - life, 1.55) * p.depthAlpha
      if (p.strobe && life > 0.2) alpha *= Math.sin(p.age * p.strobeFreq + p.strobePhase) > 0.12 ? 1.15 : 0.1
      if (alpha <= 0.012) continue

      const drawRGB = isLight
        ? life < 0.5 ? p.baseRGB : fwMix(p.baseRGB, p.tailRGB, (life - 0.5) * 2)
        : life < p.hotTipFrac * 0.42
          ? fwMix(FW_WHITE, p.baseRGB, life / (p.hotTipFrac * 0.42))
          : life > 0.65
            ? fwMix(p.tailRGB, p.coolRGB, (life - 0.65) / 0.35)
            : fwMix(p.baseRGB, p.tailRGB, (life - p.hotTipFrac * 0.42) / 0.65)

      const tLen = p.trail.length
      if (tLen >= 2) {
        ctx.lineCap = "round"
        for (let j = 1; j < tLen; j++) {
          const seg = j / tLen
          ctx.globalAlpha = Math.min(1, alpha * seg * seg * (isLight ? 0.62 : 0.82))
          const sc = seg > 0.72 ? drawRGB : p.tailRGB
          ctx.strokeStyle = `rgb(${sc.r},${sc.g},${sc.b})`
          ctx.lineWidth = Math.max(0.42, p.thickness * (0.2 + seg * 0.82) * persp)
          ctx.beginPath()
          ctx.moveTo(p.trail[j - 1].x, p.trail[j - 1].y)
          ctx.lineTo(p.trail[j].x, p.trail[j].y)
          ctx.stroke()
        }
      }

      const headRad = Math.max(0.55, p.thickness * 0.68 * persp)
      if (!p.isSpark) {
        const sp = getSprite(`s-${p.baseRGB.r}-${p.baseRGB.g}-${p.baseRGB.b}-${isLight ? "l" : "d"}`, drawRGB, !isLight)
        if (sp) {
          const halo = headRad * (isLight ? 2.4 : 4.1)
          ctx.globalAlpha = Math.min(1, alpha * (isLight ? 0.55 : 0.64))
          ctx.drawImage(sp, p.x - halo, p.y - halo, halo * 2, halo * 2)
        }
      }
      ctx.globalAlpha = Math.min(1, alpha * (p.isSpark ? 0.9 : 1.0))
      ctx.fillStyle = isLight ? `rgb(${drawRGB.r},${drawRGB.g},${drawRGB.b})` : life < p.hotTipFrac ? "#FFF9ED" : `rgb(${drawRGB.r},${drawRGB.g},${drawRGB.b})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, headRad, 0, Math.PI * 2)
      ctx.fill()
    }

    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = "source-over"
  }

  return {
    triggerOnce,
    updateAndDraw,
    dispose: () => spriteCache.clear(),
  }
}

interface PageFrame {
  n: number
  uL: T.Vector3
  nL: T.Vector3
  uR: T.Vector3
  nR: T.Vector3
}

function restBook(n: number) {
  if (n <= 0) return { tl: FL, tr: FR + (N_SPREADS - 1) * D, yp: B + FR + (N_SPREADS - 1) * D, tauL: 0, tauR: 0 }
  const tl = FL + (n - 1) * D
  const tr = FR + (N_SPREADS - n) * D
  return {
    tl,
    tr,
    yp: B + Math.max(tl, tr),
    tauL: Math.asin(Math.max(0, tr - tl) / W),
    tauR: Math.asin(Math.max(0, tl - tr) / W),
  }
}

function poseBook(pRaw: number) {
  const p = clamp(pRaw, 0, N_SPREADS)
  const k = Math.min(N_SPREADS - 1, Math.floor(p))
  const u = smooth(0.06, 0.94, p - k)
  const a = restBook(k)
  const b = restBook(k + 1)
  return {
    k,
    u,
    tl: k === 0 ? a.tl : lerp(a.tl, b.tl, u),
    tr: lerp(a.tr, b.tr, u),
    tauL: lerp(a.tauL, b.tauL, u),
    tauR: lerp(a.tauR, b.tauR, u),
    phi: lerp(-a.tauR, Math.PI + b.tauL, u),
    yp: lerp(a.yp, b.yp, u),
  }
}

function bookFrames(p: number) {
  const s = poseBook(p)
  const moving = s.k > 0 && s.u > 0.0005 && s.u < 0.9995
  const landed = s.k > 0 && s.u >= 0.9995
  const P = new T.Vector3(0, s.yp, 0)
  const leftRot = s.k === 0 ? s.phi : Math.PI + s.tauL
  const rightU = dir(-s.tauR)
  const rightN = nor(-s.tauR)
  const bodyU = dir(s.phi)
  const bodyN = nor(s.phi)
  const leftU = dir(Math.PI + s.tauL)
  const leftN = nor(Math.PI + s.tauL).negate()
  const A: PageFrame | null =
    s.k > 0 && !landed ? { n: s.k, uL: leftU, nL: leftN, uR: bodyU, nR: bodyN } : null
  const BFrame: PageFrame | null =
    s.k === 0 || moving || landed
      ? {
          n: s.k + 1,
          uL: landed ? leftU : bodyU,
          nL: landed ? leftN : bodyN.clone().negate(),
          uR: rightU,
          nR: rightN,
        }
      : null
  return { ...s, moving, landed, P, A, B: BFrame, leftRot, rightRot: -s.tauR, leafRot: s.phi }
}

/* ─────────────────────────────────────────────────────────────────────────
 * Procedural Artisan Textures (1024px Gold-Foil Indigo Linen Cover,
 * Weave, Cream Leaf Edges) — razor-sharp at any DPI!
 * ───────────────────────────────────────────────────────────────────────── */

function createLinenTexture(): T.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = c.height = 256
  const g = c.getContext("2d")!
  const img = g.createImageData(256, 256)
  const r = rng(11)
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const weave = ((x >> 1) + (y >> 1)) & 1 ? 0.06 : -0.035
      const v = 1 + weave + (r() - 0.5) * 0.14 + 0.04 * Math.sin(y * 0.9) * Math.sin(x * 0.13)
      const i = (y * 256 + x) * 4
      img.data[i] = clamp(32 * v, 0, 255)
      img.data[i + 1] = clamp(62 * v, 0, 255)
      img.data[i + 2] = clamp(114 * v, 0, 255)
      img.data[i + 3] = 255
    }
  }
  g.putImageData(img, 0, 0)
  const tex = new T.CanvasTexture(c)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(9, 10)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

function createEdgeTexture(): T.CanvasTexture {
  const c = document.createElement("canvas")
  c.width = 64
  c.height = 256
  const g = c.getContext("2d")!
  g.fillStyle = "#f4e5c8"
  g.fillRect(0, 0, 64, 256)
  const r = rng(7)
  let y = 0
  while (y < 256) {
    const t = 2 + r() * 5
    g.fillStyle = `rgba(${(118 + r() * 48) | 0},${(90 + r() * 38) | 0},${(50 + r() * 28) | 0},${0.16 + r() * 0.3})`
    g.fillRect(0, y, 64, 1)
    if (r() > 0.7) {
      g.fillStyle = "rgba(255,250,236,.58)"
      g.fillRect(0, y + 1, 64, 1)
    }
    y += t
  }
  const tex = new T.CanvasTexture(c)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function createNewYearCoverTexture(yearText: string, baseImg?: HTMLImageElement | null): T.CanvasTexture {
  const cw = 1024
  const ch = 1140
  const c = document.createElement("canvas")
  c.width = cw
  c.height = ch
  const g = c.getContext("2d")!

  if (baseImg && baseImg.naturalWidth > 0) {
    // Draw the heirloom Nano Banana indigo linen gold-foil Fuji cover filling edge-to-edge
    g.drawImage(baseImg, 0, 0, cw, ch)
    const foil = g.createLinearGradient(220, 120, cw - 220, ch - 120)
    foil.addColorStop(0, "#f2cf7e")
    foil.addColorStop(0.5, "#fceab4")
    foil.addColorStop(1, "#cfa24d")
    g.fillStyle = foil
    g.textAlign = "center"
    g.textBaseline = "middle"
    g.shadowColor = "rgba(8, 16, 36, 0.52)"
    g.shadowBlur = 10
    g.shadowOffsetY = 2
    g.font = '400 156px "Instrument Serif", Georgia, serif'
    g.fillText(yearText, cw / 2, ch * 0.255)
    g.font = '500 28px "Instrument Sans", system-ui, sans-serif'
    g.fillText("H A P P Y   N E W   Y E A R", cw / 2, ch * 0.875)
    const tex = new T.CanvasTexture(c)
    tex.colorSpace = T.SRGBColorSpace
    tex.anisotropy = 8
    return tex
  }

  // Deep indigo-navy linen cloth base with subtle weave
  const bg = g.createLinearGradient(0, 0, cw, ch)
  bg.addColorStop(0, "#1c3866")
  bg.addColorStop(0.5, "#23467a")
  bg.addColorStop(1, "#162d54")
  g.fillStyle = bg
  g.fillRect(0, 0, cw, ch)

  const r = rng(2027)
  g.fillStyle = "rgba(255,255,255,0.025)"
  for (let y = 0; y < ch; y += 4) {
    if (r() > 0.4) g.fillRect(0, y, cw, 1)
  }
  for (let x = 0; x < cw; x += 4) {
    if (r() > 0.45) g.fillRect(x, 0, 1, ch)
  }

  // Gold-foil color palette (yellow-shifted so shader turns it metallic foil!)
  const foil = g.createLinearGradient(160, 120, cw - 160, ch - 120)
  foil.addColorStop(0, "#f2cf7e")
  foil.addColorStop(0.48, "#fce6a6")
  foil.addColorStop(1, "#cfa24d")

  g.strokeStyle = foil
  g.fillStyle = foil

  // Ornate double hairline border frame
  g.lineWidth = 6
  g.strokeRect(72, 72, cw - 144, ch - 144)
  g.lineWidth = 2.5
  g.strokeRect(94, 94, cw - 188, ch - 188)

  // Corner diamond rosettes
  const corners = [
    [94, 94],
    [cw - 94, 94],
    [94, ch - 94],
    [cw - 94, ch - 94],
  ]
  for (const [cx, cy] of corners) {
    g.beginPath()
    g.arc(cx, cy, 18, 0, Math.PI * 2)
    g.fillStyle = "#1d3a68"
    g.fill()
    g.lineWidth = 3
    g.stroke()
    g.fillStyle = foil
    g.beginPath()
    g.moveTo(cx, cy - 9)
    g.lineTo(cx + 9, cy)
    g.lineTo(cx, cy + 9)
    g.lineTo(cx - 9, cy)
    g.closePath()
    g.fill()
  }

  // Central gold-foil circular medallion with radiating sun rays & mountain silhouette
  const mx = cw / 2
  const my = ch * 0.50
  const mr = 230

  g.save()
  g.lineWidth = 4
  g.beginPath()
  g.arc(mx, my, mr, 0, Math.PI * 2)
  g.stroke()
  g.lineWidth = 2
  g.beginPath()
  g.arc(mx, my, mr - 16, 0, Math.PI * 2)
  g.stroke()

  // Clip inside medallion for radiating sunrise + crisp alpine crest
  g.beginPath()
  g.arc(mx, my, mr - 22, 0, Math.PI * 2)
  g.clip()

  g.strokeStyle = foil
  g.lineWidth = 3
  for (let i = -8; i <= 8; i++) {
    const a = -Math.PI / 2 + i * 0.17
    g.beginPath()
    g.moveTo(mx + Math.cos(a) * 58, my + 42 + Math.sin(a) * 58)
    g.lineTo(mx + Math.cos(a) * 260, my + 42 + Math.sin(a) * 260)
    g.stroke()
  }

  // Rising sun half-disc
  g.fillStyle = foil
  g.beginPath()
  g.arc(mx, my + 44, 62, Math.PI, 0)
  g.fill()

  // Mountain ridge silhouette filled dark indigo with crisp gold edge
  g.fillStyle = "#1a3560"
  g.beginPath()
  g.moveTo(mx - 240, my + 220)
  g.lineTo(mx - 150, my + 90)
  g.lineTo(mx - 76, my + 124)
  g.lineTo(mx - 12, my + 26)
  g.lineTo(mx + 14, my + 26)
  g.lineTo(mx + 86, my + 120)
  g.lineTo(mx + 158, my + 82)
  g.lineTo(mx + 240, my + 220)
  g.closePath()
  g.fill()
  g.lineWidth = 4
  g.strokeStyle = foil
  g.stroke()

  // Subtle gold wave arcs in medallion foreground
  g.lineWidth = 3
  for (let row = 0; row < 4; row++) {
    const wy = my + 128 + row * 22
    g.beginPath()
    for (let x = mx - 230; x <= mx + 230; x += 4) {
      const y = wy + Math.sin((x + row * 28) * 0.045) * 6
      if (x === mx - 230) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
    g.stroke()
  }
  g.restore()

  // Stamped serif "2027" above medallion
  g.fillStyle = foil
  g.textAlign = "center"
  g.textBaseline = "middle"
  g.font = '400 132px "Instrument Serif", Georgia, serif'
  g.fillText(yearText, mx, ch * 0.215)

  // Stamped spaced caption beneath medallion
  g.font = '500 26px "Instrument Sans", system-ui, sans-serif'
  g.fillText("H A P P Y   N E W   Y E A R", mx, ch * 0.79)

  // Tiny decorative stars scattered politely
  const starPts: ReadonlyArray<[number, number, number]> = [
    [220, 290, 8],
    [cw - 220, 290, 8],
    [200, 620, 6],
    [cw - 200, 620, 6],
    [250, 845, 7],
    [cw - 250, 845, 7],
  ]
  for (const [sx, sy, sr] of starPts) {
    g.beginPath()
    g.moveTo(sx, sy - sr * 1.4)
    g.quadraticCurveTo(sx + sr * 0.2, sy - sr * 0.2, sx + sr * 1.4, sy)
    g.quadraticCurveTo(sx + sr * 0.2, sy + sr * 0.2, sx, sy + sr * 1.4)
    g.quadraticCurveTo(sx - sr * 0.2, sy + sr * 0.2, sx - sr * 1.4, sy)
    g.quadraticCurveTo(sx - sr * 0.2, sy - sr * 0.2, sx, sy - sr * 1.4)
    g.fill()
  }

  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

/* ─────────────────────────────────────────────────────────────────────────
 * Meadow, Rolling Grass & Procedural Shifting Sky Dome
 * ───────────────────────────────────────────────────────────────────────── */

const NOISE_GLSL = `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
`

function groundHeight(x: number, z: number) {
  const back = Math.max(0, -z - 2.2)
  const front = Math.max(0, z - 2.6)
  const side = Math.max(0, Math.abs(x) - 5)
  const away = smooth(0.3, 2.5, Math.max(Math.abs(x) - 4.4, Math.abs(z) - 2.4))
  const roll =
    (0.09 * Math.sin(x * 0.46 + 1.3) * Math.cos(z * 0.33 - 0.4) +
      0.05 * Math.sin(x * 1.1 - z * 0.7)) *
    away
  return -0.043 * back * back - 0.012 * front * front - 0.006 * side * side + roll
}

const sightline = (x: number, z: number) =>
  0.2 + 0.27 * (z - BH) + 1.2 * smooth(BW - 0.2, BW + 1.6, Math.abs(x))
const rectDist = (x: number, z: number, x0: number, x1: number) =>
  Math.max(Math.max(x0 - x, x - x1), Math.abs(z) - BH)

function createMeadowAndSky(scene: T.Scene, mobile: boolean) {
  const U = {
    uTime: { value: 0 },
    uWind: { value: 1 },
    uCover: { value: new T.Vector4(0, 9, 1, 0) },
    uOpen: { value: 0 },
    uSun: { value: new T.Vector3(-0.5, 0.7, 0.5).normalize() },
    uHaze: { value: new T.Color(0xcfe6f7) },
    uWarm: { value: 0 },
    uNight: { value: 0 },
  }

  // Terrain mesh
  const tg = new T.PlaneGeometry(70, 44, 120, 76)
  tg.rotateX(-Math.PI / 2)
  const tp = tg.attributes.position
  for (let i = 0; i < tp.count; i++) tp.setY(i, groundHeight(tp.getX(i), tp.getZ(i)) - 0.012)
  tg.computeVertexNormals()

  const soil = new T.MeshStandardMaterial({ color: 0x5f8f2a, roughness: 1, metalness: 0 })
  soil.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    s.vertexShader =
      "varying vec3 wp;\n" +
      s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n wp = position;")
    s.fragmentShader =
      "varying vec3 wp; uniform vec3 uHaze; uniform float uTime, uWarm, uNight;\n" +
      NOISE_GLSL +
      s.fragmentShader
        .replace(
          "#include <color_fragment>",
          `float n = fbm(wp.xz * 1.7), m = vnoise(wp.xz * 9.);
          vec3 dayCol = mix(vec3(.19, .34, .07), vec3(.36, .54, .13), n) * (.8 + .3 * m);
          dayCol *= .78 + .22 * smoothstep(.3, .62, fbm(wp.xz * .16 + vec2(uTime * .02, 0.)));
          dayCol = mix(dayCol, dayCol * vec3(1.14, .98, .72), uWarm);
          vec3 nightCol = mix(vec3(.04, .09, .09), vec3(.09, .18, .16), n) * (.8 + .3 * m);
          nightCol = mix(nightCol, nightCol * vec3(1.55, 1.05, .82), uWarm * .85);
          diffuseColor.rgb = mix(dayCol, nightCol, uNight);`,
        )
        .replace(
          "#include <tonemapping_fragment>",
          `gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, smoothstep(16., 34., length(wp.xz - vec2(0., 11.))) * .58);
          #include <tonemapping_fragment>`,
        )
  }
  const terrain = new T.Mesh(tg, soil)
  terrain.receiveShadow = true
  scene.add(terrain)

  // Instanced swaying grass blades
  const COUNT = mobile ? 36000 : 110000
  const blade = new T.PlaneGeometry(1, 1, 1, 4)
  blade.translate(0, 0.5, 0)
  const geo = new T.InstancedBufferGeometry()
  geo.index = blade.index
  geo.setAttribute("position", blade.attributes.position)
  geo.setAttribute("uv", blade.attributes.uv)
  blade.dispose()

  const iPos = new Float32Array(COUNT * 3)
  const iParm = new Float32Array(COUNT * 4)
  const iTint = new Float32Array(COUNT * 3)
  const rand = rng(90210)
  const tints = [
    [0.42, 0.58, 0.12],
    [0.55, 0.70, 0.16],
    [0.33, 0.50, 0.09],
    [0.50, 0.64, 0.13],
    [0.66, 0.74, 0.22],
    [0.38, 0.56, 0.14],
  ].map((c) => new T.Color(c[0], c[1], c[2]))

  let n = 0
  while (n < COUNT) {
    const z = -8.5 + 18.5 * Math.pow(rand(), 0.8)
    const x = (rand() - 0.5) * (30 + (7 - z) * 0.6)
    const dShut = rectDist(x, z, -0.24, BW + 0.1)
    if (dShut < 0.05) continue
    const patch =
      0.55 +
      0.9 * Math.pow(0.5 + 0.5 * Math.sin(x * 0.7 + Math.sin(z * 0.9) * 1.3) * Math.cos(z * 0.6 + x * 0.21), 1.5)
    const reach = z > BH ? smooth(0.0, 0.55, dShut) * 0.75 + 0.25 : smooth(0.05, 0.9, dShut)
    let h = (0.26 + rand() * rand() * 0.62) * patch * (0.3 + 0.7 * reach)
    if (z > 3.2) h *= 1 + (z - 3.2) * 0.34
    if (z > BH) h = Math.min(h, sightline(x, z) * (0.75 + 0.5 * rand()))
    if (x > 0 && Math.abs(z) < BH && dShut < 0.7) {
      h = Math.min(h, 0.09 + 0.45 * Math.max(0, dShut - 0.14))
    }
    iPos[n * 3] = x
    iPos[n * 3 + 1] = groundHeight(x, z) - 0.01
    iPos[n * 3 + 2] = z
    iParm[n * 4] = h
    iParm[n * 4 + 1] = (0.035 + rand() * 0.045) * (1 + Math.max(0, -z - 1) * 0.05)
    iParm[n * 4 + 2] = rand() * 6.283
    iParm[n * 4 + 3] = (rand() - 0.3) * 0.5
    const c = tints[(rand() * 6) | 0]
    const v = 0.82 + rand() * 0.32
    iTint[n * 3] = c.r * v
    iTint[n * 3 + 1] = c.g * v
    iTint[n * 3 + 2] = c.b * v
    n++
  }
  geo.setAttribute("iPos", new T.InstancedBufferAttribute(iPos, 3))
  geo.setAttribute("iParm", new T.InstancedBufferAttribute(iParm, 4))
  geo.setAttribute("iTint", new T.InstancedBufferAttribute(iTint, 3))
  geo.instanceCount = COUNT

  const gm = new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 1, metalness: 0 })
  gm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    s.vertexShader =
      `attribute vec3 iPos; attribute vec4 iParm; attribute vec3 iTint;
      uniform float uTime, uWind, uOpen; uniform vec4 uCover;
      varying vec3 gTint; varying float gT; varying vec3 gWorld;
      const float BWd = ${BW.toFixed(3)}, BHd = ${BH.toFixed(3)};\n` +
      s.vertexShader
        .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0., 1., 0.);")
        .replace(
          "#include <begin_vertex>",
          `
          float t = position.y, hgt = iParm.x;
          vec2 face = vec2(cos(iParm.z), sin(iParm.z)), lean = vec2(-face.y, face.x) * iParm.w;
          float gust = .5 + .5 * sin(iPos.x * .21 + uTime * .5 + iPos.z * .09);
          float w = sin(iPos.x * .6 + iPos.z * .4 + uTime * 1.35) * .6 + sin(iPos.x * 1.9 - iPos.z * 1.3 + uTime * 2.4 + iParm.z) * .22;
          vec2 wind = vec2(.9, .3) * w * (.18 + .5 * gust) * uWind;
          float room = 1.;
          if (abs(iPos.z) < BHd + .12 && abs(uCover.z) > .02) {
            float along = (iPos.x - uCover.x) / uCover.z;
            if (along > -.08 && along < BWd + .1) room = clamp((uCover.y + along * uCover.w - iPos.y - .012) / hgt, .0, 1.);
          }
          float dl = max(max(-BWd - .1 - iPos.x, iPos.x + .2), abs(iPos.z) - BHd);
          room = min(room, mix(1., .18 + .82 * smoothstep(.15, 1.1, dl), uOpen * step(iPos.x, 0.) * step(abs(iPos.z), BHd)));
          vec2 off = (lean + wind) * hgt * t * t;
          off += normalize(vec2(-1., sign(iPos.z) * .35)) * (1. - room) * hgt * t * .8;
          vec3 transformed = iPos;
          transformed.xz += face * position.x * iParm.y * (1. - pow(t, 1.6) * .94) + off;
          transformed.y += t * hgt * room * (1. - .35 * dot(lean + wind, lean + wind) * t);
          gTint = iTint; gT = t; gWorld = transformed;`,
        )
    s.fragmentShader =
      "varying vec3 gTint; varying float gT; varying vec3 gWorld; uniform vec3 uHaze; uniform float uTime, uWarm, uOpen, uNight;\n" +
      NOISE_GLSL +
      s.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
          vec3 root = gTint * vec3(.42, .5, .34), tip = gTint * vec3(1.3, 1.22, .95);
          vec3 colDay = mix(root, tip, pow(gT, 1.25));
          colDay *= .76 + .24 * smoothstep(.3, .62, fbm(gWorld.xz * .16 + vec2(uTime * .02, 0.)));
          colDay = mix(colDay, colDay * vec3(1.16, .98, .7), uWarm);
          vec3 colNight = mix(vec3(.04, .10, .12), vec3(.14, .28, .25), pow(gT, 1.3));
          colNight = mix(colNight, colNight * vec3(1.65, 1.05, .80), uWarm * .85);
          diffuseColor.rgb = mix(colDay, colNight, uNight);
          float xl = mix(-.24, -${(BW + 0.12).toFixed(2)}, uOpen);
          float d = max(max(xl - gWorld.x, gWorld.x - ${(BW + 0.12).toFixed(2)}), abs(gWorld.z) - ${BH.toFixed(2)});
          diffuseColor.rgb *= .6 + .4 * smoothstep(-.05, .6, d + gT * .22);`,
        )
        .replace(
          "#include <tonemapping_fragment>",
          `gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, smoothstep(16., 34., length(gWorld.xz - vec2(0., 11.))) * .58);
          #include <tonemapping_fragment>`,
        )
  }
  const lawn = new T.Mesh(geo, gm)
  lawn.frustumCulled = false
  lawn.receiveShadow = true
  scene.add(lawn)

  // ---------- instanced swaying wildflowers (matching once-upon-a-design) ----------
  const tinted = (g: T.BufferGeometry, hex: number) => {
    const c = new T.Color(hex)
    const a = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < a.length; i += 3) {
      a[i] = c.r
      a[i + 1] = c.g
      a[i + 2] = c.b
    }
    g.setAttribute("color", new T.BufferAttribute(a, 3))
    return g.index ? g.toNonIndexed() : g
  }
  const flowerStem = (h: number, r = 0.011) =>
    tinted(new T.CylinderGeometry(r * 0.7, r, h, 5, 1).translate(0, h / 2, 0), 0x5b8a22)

  function daisy() {
    const parts = [flowerStem(1)]
    for (let i = 0; i < 13; i++) {
      const p = new T.SphereGeometry(1, 6, 4)
      p.scale(0.105, 0.012, 0.036)
      p.translate(0.115, 0, 0)
      p.rotateZ(0.22)
      p.rotateY((i / 13) * 6.283)
      p.translate(0, 1, 0)
      parts.push(tinted(p, i % 2 ? 0xfffdf4 : 0xf5f2e6))
    }
    parts.push(tinted(new T.SphereGeometry(0.058, 8, 5).scale(1, 0.55, 1).translate(0, 1.012, 0), 0xf3b619))
    return mergeGeometries(parts)!
  }
  function buttercup() {
    const parts = [flowerStem(1, 0.008)]
    for (let i = 0; i < 5; i++) {
      const p = new T.SphereGeometry(1, 6, 4)
      p.scale(0.06, 0.012, 0.052)
      p.translate(0.058, 0, 0)
      p.rotateZ(0.55)
      p.rotateY((i / 5) * 6.283)
      p.translate(0, 1, 0)
      parts.push(tinted(p, 0xf7cf16))
    }
    parts.push(tinted(new T.SphereGeometry(0.022, 6, 4).translate(0, 1.012, 0), 0xe2a00c))
    return mergeGeometries(parts)!
  }
  function clover() {
    const parts = [
      flowerStem(1, 0.009),
      tinted(new T.IcosahedronGeometry(0.075, 1).scale(1, 1.12, 1).translate(0, 1.05, 0), 0xe27ca8),
    ]
    for (let i = 0; i < 3; i++) {
      const l = new T.SphereGeometry(1, 7, 4)
      l.scale(0.075, 0.008, 0.062)
      l.translate(0.085, 0, 0)
      l.rotateY((i / 3) * 6.283 + 0.4)
      l.translate(0.06, 0.42, 0.03)
      parts.push(tinted(l, 0x4f9431))
    }
    return mergeGeometries(parts)!
  }
  function dandelion() {
    return mergeGeometries([
      flowerStem(1, 0.01),
      tinted(new T.IcosahedronGeometry(0.085, 1).scale(1, 0.62, 1).translate(0, 1.02, 0), 0xf6c20d),
    ])!
  }
  function seedhead() {
    const parts = [flowerStem(1, 0.007)]
    for (let i = 0; i < 6; i++) {
      parts.push(
        tinted(
          new T.SphereGeometry(1, 5, 3)
            .scale(0.016, 0.05, 0.016)
            .translate(i % 2 ? 0.02 : -0.02, 0.76 + i * 0.045, 0),
          0xc9b26a,
        ),
      )
    }
    return mergeGeometries(parts)!
  }

  const fm = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })
  fm.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    s.vertexShader =
      "uniform float uTime, uWind;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec3 fBase = instanceMatrix[3].xyz;
        float sw = sin(fBase.x * .6 + fBase.z * .4 + uTime * 1.35) * .6 + sin(fBase.x * 1.9 - fBase.z * 1.3 + uTime * 2.1) * .25;
        transformed.x += sw * position.y * position.y * .07 * uWind;
        transformed.z += sw * position.y * position.y * .025 * uWind;`,
      )
    s.fragmentShader =
      "uniform float uNight, uWarm;\n" +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, .98, .82), uWarm * .4);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.44, .50, .64), uNight * .75);`,
      )
  }

  const flowerKinds: ReadonlyArray<[T.BufferGeometry, number, number, number]> = [
    [daisy(), mobile ? 90 : 240, 0.34, 0.62],
    [buttercup(), mobile ? 70 : 190, 0.24, 0.44],
    [clover(), mobile ? 50 : 140, 0.18, 0.32],
    [dandelion(), mobile ? 30 : 80, 0.26, 0.46],
    [seedhead(), mobile ? 60 : 170, 0.70, 1.25],
  ]
  const fDummy = new T.Object3D()
  const fRng = rng(4711)
  flowerKinds.forEach(([fg, count, h0, h1], ki) => {
    const fMesh = new T.InstancedMesh(fg, fm, count)
    let fi = 0
    let guard = 0
    while (fi < count && guard++ < count * 60) {
      const cx = (fRng() - 0.5) * 26
      const cz = -5.5 + fRng() * 10.5
      const members = 1 + ((fRng() * 5) | 0)
      for (let m = 0; m < members && fi < count; m++) {
        const x = cx + (fRng() - 0.5) * 1.6
        const z = cz + (fRng() - 0.5) * 1.2
        if (rectDist(x, z, -BW - 0.1, BW + 0.1) < (ki === 4 ? 1.1 : 0.75)) continue
        const h = (h0 + fRng() * (h1 - h0)) * (z > 3.2 ? 1 + (z - 3.2) * 0.3 : 1)
        if (z > BH && h > sightline(x, z) * 1.25) continue
        fDummy.position.set(x, groundHeight(x, z) - 0.02, z)
        fDummy.rotation.set((fRng() - 0.5) * 0.25, fRng() * 6.283, (fRng() - 0.5) * 0.25)
        const s = 0.8 + fRng() * 0.5
        fDummy.scale.set(s, h, s)
        fDummy.updateMatrix()
        fMesh.setMatrixAt(fi++, fDummy.matrix)
      }
    }
    fMesh.count = fi
    fMesh.castShadow = false
    fMesh.receiveShadow = true
    fMesh.frustumCulled = false
    scene.add(fMesh)
  })

  // Floating golden pollen / New Year light motes
  const fr = rng(20271)
  const PN = mobile ? 36 : 92
  const seeds = new Float32Array(PN * 3)
  for (let i = 0; i < PN * 3; i++) seeds[i] = fr()
  const pg = new T.BufferGeometry()
  pg.setAttribute("position", new T.BufferAttribute(new Float32Array(PN * 3), 3))
  const pollen = new T.Points(
    pg,
    new T.PointsMaterial({ color: 0xfff0b8, size: 0.042, transparent: true, opacity: 0.78, depthWrite: false }),
  )
  pollen.frustumCulled = false
  scene.add(pollen)

  // Procedural sky dome with drifting painted clouds + subtle stars in dark mode
  const skyUniforms = {
    ...U,
    uZenith: { value: new T.Color(0x2f84ea) },
    uHorizon: { value: new T.Color(0xcdeaff) },
    uCloudLit: { value: new T.Color(0xffffff) },
    uCloudShade: { value: new T.Color(0xa9c4e2) },
  }
  const sky = new T.Mesh(
    new T.SphereGeometry(90, 32, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: skyUniforms,
      vertexShader:
        "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); gl_Position.z = gl_Position.w; }",
      fragmentShader: `varying vec3 vDir; uniform vec3 uSun, uZenith, uHorizon, uCloudLit, uCloudShade; uniform float uTime, uNight, uWarm;
      ${NOISE_GLSL}
      float cover(vec2 p){ return fbm(p + .35 * vec2(fbm(p * 1.7 + 3.), fbm(p * 1.7 - 5.))); }
      void main(){
        vec3 d = normalize(vDir);
        float e = d.y + .29;
        float up = clamp(e / 1.1, 0., 1.);
        vec3 col = mix(uHorizon, uZenith, pow(up, .62));
        float s = max(dot(d, uSun), 0.);
        col += vec3(1., .88, .66) * (pow(s, 6.) * .18 + pow(s, 90.) * .52 + pow(s, 900.) * 2.1);
        col = mix(col, uHorizon * vec3(1.06, 1., .92), exp(-e * 9.) * .5);

        // Delicate stars in dark mode
        if (uNight > .02) {
          vec2 sg = floor(d.xz / max(e, .14) * 34.);
          float h = hash(sg);
          float st = step(.982, h) * smoothstep(.18, .55, e) * (.6 + .4 * sin(uTime * 1.8 + h * 40.));
          col += vec3(.98, .95, .86) * st * uNight * (1. - .55 * uWarm);
        }

        // Flat distant clouds framing edges while leaving clear open sky for 2027
        vec2 p = d.xz / max(e, .05);
        for (int layer = 0; layer < 2; layer++) {
          float scale = layer == 0 ? .52 : 1.15, speed = layer == 0 ? .008 : .017;
          vec2 q = p * scale + vec2(uTime * speed + float(layer) * 7.3, float(layer) * 3.1);
          float keep = smoothstep(.02, .55, abs(d.x) * 1.25 + max(0., .38 - e));
          float c = cover(q), edge = .6 - .12 * keep - float(layer) * .03;
          float dens = smoothstep(edge, edge + .2, c) * smoothstep(.04, .3, e) * (layer == 0 ? 1. : .55);
          float lit = clamp(1.15 - (cover(q + uSun.xz * .14) - c) * 3.2 - dens * .28, 0., 1.);
          vec3 cc = mix(uCloudShade, uCloudLit, lit) * (1. + .22 * pow(s, 8.));
          col = mix(col, cc, dens * (.52 + .38 * keep) * mix(1., .68, uNight));
        }
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }`,
    }),
  )
  sky.renderOrder = -10
  sky.frustumCulled = false
  scene.add(sky)

  // Day colors (morning blue -> golden hour) & Night colors (indigo -> rosy coral sunrise)
  const dayStart = { z: new T.Color(0x2f84ea), h: new T.Color(0xcdeaff), cs: new T.Color(0xa9c4e2), cl: new T.Color(0xffffff), hz: new T.Color(0xd6ecfa) }
  const dayEnd = { z: new T.Color(0x5282c8), h: new T.Color(0xffd7a2), cs: new T.Color(0xd9a58e), cl: new T.Color(0xffe2bd), hz: new T.Color(0xf6d7ae) }
  const nightStart = { z: new T.Color(0x0b1630), h: new T.Color(0x27426a), cs: new T.Color(0x1b2e4c), cl: new T.Color(0x7090b8), hz: new T.Color(0x1e3252) }
  const nightEnd = { z: new T.Color(0x1c2448), h: new T.Color(0xf29f7e), cs: new T.Color(0x885668), cl: new T.Color(0xffdab4), hz: new T.Color(0xc48272) }

  const tmpZ = new T.Color()
  const tmpH = new T.Color()
  const tmpCS = new T.Color()
  const tmpCL = new T.Color()
  const tmpHZ = new T.Color()
  const tmpZ2 = new T.Color()
  const tmpH2 = new T.Color()
  const tmpCS2 = new T.Color()
  const tmpCL2 = new T.Color()
  const tmpHZ2 = new T.Color()

  return {
    uniforms: U,
    update(
      time: number,
      open: number,
      nightAmt: number,
      cover: { x: number; y: number; dx: number; dy: number },
      wind: number,
      sunDir: T.Vector3,
    ) {
      U.uTime.value = time
      U.uWind.value = wind
      U.uOpen.value = open
      U.uNight.value = nightAmt
      U.uWarm.value = smooth(0.25, 1.0, open)
      U.uCover.value.set(cover.x, cover.y, cover.dx, cover.dy)
      U.uSun.value.copy(sunDir)

      const w = U.uWarm.value
      tmpZ.copy(dayStart.z).lerp(dayEnd.z, w)
      tmpH.copy(dayStart.h).lerp(dayEnd.h, w)
      tmpCS.copy(dayStart.cs).lerp(dayEnd.cs, w)
      tmpCL.copy(dayStart.cl).lerp(dayEnd.cl, w)
      tmpHZ.copy(dayStart.hz).lerp(dayEnd.hz, w)

      tmpZ2.copy(nightStart.z).lerp(nightEnd.z, w)
      tmpH2.copy(nightStart.h).lerp(nightEnd.h, w)
      tmpCS2.copy(nightStart.cs).lerp(nightEnd.cs, w)
      tmpCL2.copy(nightStart.cl).lerp(nightEnd.cl, w)
      tmpHZ2.copy(nightStart.hz).lerp(nightEnd.hz, w)

      skyUniforms.uZenith.value.copy(tmpZ).lerp(tmpZ2, nightAmt)
      skyUniforms.uHorizon.value.copy(tmpH).lerp(tmpH2, nightAmt)
      skyUniforms.uCloudShade.value.copy(tmpCS).lerp(tmpCS2, nightAmt)
      skyUniforms.uCloudLit.value.copy(tmpCL).lerp(tmpCL2, nightAmt)
      U.uHaze.value.copy(tmpHZ).lerp(tmpHZ2, nightAmt)

      // Drift golden pollen / firefly light motes
      const pa = pg.attributes.position as T.BufferAttribute
      for (let i = 0; i < PN; i++) {
        const s0 = seeds[i * 3]
        const s1 = seeds[i * 3 + 1]
        const s2 = seeds[i * 3 + 2]
        const x = ((s0 * 14 - 7) + Math.sin(time * 0.25 + s1 * 20) * 1.4)
        const y = 0.35 + ((s1 * 2.8 + time * 0.14 * (0.5 + s2)) % 2.8)
        const z = (s2 * 7.5 - 3.0) + Math.cos(time * 0.2 + s0 * 15) * 0.6
        pa.setXYZ(i, x, y, z)
      }
      pa.needsUpdate = true
    },
  }
}

/* ─────────────────────────────────────────────────────────────────────────
 * Rigid 74° Pop-Up Spread Engine (exact fold physics from once-upon-a-design)
 * ───────────────────────────────────────────────────────────────────────── */

interface CardRecord extends PieceSpec {
  i: number
  a0: number
  a1: number
  z0: number
  base: number
  cols: [number, number, number]
  pos: T.BufferAttribute
  nrm: T.BufferAttribute
  mesh: T.Mesh
  stemMesh: T.Mesh | null
  contact: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial> | null
}

function buildPopUpSpread(
  pieces: ReadonlyArray<PieceSpec>,
  textures: Record<string, T.Texture>,
  clockTime: { value: number },
  paperBack: T.Color,
  stemMaterial: T.MeshStandardMaterial,
  spreadKey: number,
) {
  const group = new T.Group()
  const tmp = new T.Vector3()
  const tmp2 = new T.Vector3()
  const cVec = new T.Vector3()
  const nMid = new T.Vector3()
  const nPL = new T.Vector3()
  const nPR = new T.Vector3()
  const zVec = new T.Vector3(0, 0, 1)

  const cards: CardRecord[] = []

  // Soft contact shadow texture
  const sc = document.createElement("canvas")
  sc.width = 16
  sc.height = 64
  const sg = sc.getContext("2d")!
  const gr = sg.createLinearGradient(0, 0, 0, 64)
  gr.addColorStop(0, "rgba(0,0,0,0)")
  gr.addColorStop(0.5, "rgba(0,0,0,0.62)")
  gr.addColorStop(1, "rgba(0,0,0,0)")
  sg.fillStyle = gr
  sg.fillRect(0, 0, 16, 64)
  const contactTex = new T.CanvasTexture(sc)

  const makeCardMat = (map: T.Texture, p: PieceSpec, rank: number) => {
    const m = new T.MeshStandardMaterial({
      map,
      alphaTest: 0.45,
      side: T.DoubleSide,
      roughness: 0.94,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -rank,
      polygonOffsetUnits: -rank,
    })
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uClock = clockTime
      shader.uniforms.paperBack = { value: paperBack }
      shader.fragmentShader =
        "uniform float uClock; uniform vec3 paperBack;\n" +
        shader.fragmentShader.replace(
          "#include <map_fragment>",
          `vec2 muv = vMapUv;
          ${p.water ? "muv.y = fract(vMapUv.y + uClock * 0.085);" : ""}
          vec4 sampledDiffuseColor = texture2D(map, muv);
          diffuseColor *= sampledDiffuseColor;
          if (!gl_FrontFacing) diffuseColor.rgb = paperBack * (.93 + .07 * diffuseColor.g);`,
        )
    }
    m.customProgramCacheKey = () => `nycard_${spreadKey}_${p.water ? "w" : ""}`
    return m
  }

  const list = pieces.map((p, i) => {
    const img = textures[p.key].image as { width: number; height: number }
    const wa = (p.h * img.width) / img.height
    const ac = p.x / SA
    const a0 = ac - wa / 2
    const a1 = ac + wa / 2
    const z0 = p.z - CA * Math.abs(ac)
    const mid = a0 < 0 && a1 > 0 ? 0 : (a0 + a1) / 2
    return { ...p, i, a0, a1, z0, mid, base: p.stem || 0 }
  }).sort((a, b) => a.z0 - b.z0)

  list.forEach((p, rank) => {
    const g = new T.BufferGeometry()
    const cols: [number, number, number] = [p.a0, p.mid, p.a1]
    const pos = new T.BufferAttribute(new Float32Array(18), 3)
    const nrm = new T.BufferAttribute(new Float32Array(18), 3)
    const uv: number[] = []
    for (let r = 0; r < 2; r++) {
      for (const a of cols) uv.push((a - p.a0) / (p.a1 - p.a0), r)
    }
    g.setAttribute("position", pos)
    g.setAttribute("normal", nrm)
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2))
    g.setIndex([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4])
    const mesh = new T.Mesh(g, makeCardMat(textures[p.key], p, rank))
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    group.add(mesh)

    let stemMesh: T.Mesh | null = null
    if (p.stem) {
      const sGeo = new T.BufferGeometry()
      sGeo.setAttribute("position", new T.BufferAttribute(new Float32Array(12), 3))
      sGeo.setAttribute("normal", new T.BufferAttribute(new Float32Array(12), 3))
      sGeo.setIndex([0, 1, 3, 0, 3, 2])
      stemMesh = new T.Mesh(sGeo, stemMaterial)
      stemMesh.castShadow = true
      stemMesh.frustumCulled = false
      group.add(stemMesh)
    }

    let contact: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial> | null = null
    if (!p.stem) {
      const cg = new T.BufferGeometry()
      cg.setAttribute("position", new T.BufferAttribute(new Float32Array(18), 3))
      cg.setAttribute("uv", new T.Float32BufferAttribute(uv, 2))
      cg.setIndex([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4])
      contact = new T.Mesh(
        cg,
        new T.MeshBasicMaterial({
          color: 0x241508,
          alphaMap: contactTex,
          transparent: true,
          depthWrite: false,
          opacity: 0,
          toneMapped: false,
        }),
      )
      contact.frustumCulled = false
      contact.renderOrder = 1
      group.add(contact)
    }

    cards.push({ ...p, cols, pos, nrm, mesh, stemMesh, contact })
  })

  function update(P: T.Vector3, uL: T.Vector3, nL: T.Vector3, uR: T.Vector3, nR: T.Vector3, time: number, wind: number) {
    // Exact V-fold normal & crease solve matching once-upon-a-design
    const dHalf = Math.max(-1, Math.min(1, uL.dot(uR)))
    const openCos = Math.sqrt(Math.max(0, (1 - dHalf) * 0.5))
    const shut = smooth(0.88, 0.995, 1 - openCos)
    const upDir = tmp.copy(uL).add(uR)
    const len = upDir.length()
    if (len < 1e-4) {
      cVec.set(0, 1, 0)
    } else {
      cVec.copy(upDir).normalize()
      // Fold cleanly flat toward the cover edge when shutting
      cVec.copy(nL).add(nR).normalize()
      // Raise straight up smoothly as book opens past ~35°
      const rise = smooth(0.08, 0.92, openCos)
      tmp2.set(0, 1, 0)
      cVec.lerp(tmp2, rise).normalize()
      // Slight backward tilt toward viewer when shut so zero z-clipping
      if (shut > 0.01) cVec.lerp(nR, shut * 0.6).normalize()
    }
    nMid.copy(zVec)
    nPL.crossVectors(cVec, uL).normalize()
    nPR.crossVectors(uR, cVec).normalize()
    if (nPL.z < 0) nPL.negate()
    if (nPR.z < 0) nPR.negate()

    const alive = smooth(0.10, 0.86, openCos)
    const shade = 0.42 * smooth(0.18, 0.88, openCos)

    for (const k of cards) {
      const sway = alive * ((k.sway || 0) * wind * Math.sin(time * (1.1 + (k.i % 3) * 0.25) + k.i * 1.7))
      for (let r = 0; r < 2; r++) {
        for (let j = 0; j < 3; j++) {
          const a = k.cols[j]
          const t = k.base + r * k.h
          const side = a < 0 || (a === 0 && j === 0) ? -1 : 1
          const aa = a === 0 ? 0 : Math.max(0.02, Math.abs(a) + side * sway * t)
          const i = r * 3 + j
          tmp
            .copy(P)
            .addScaledVector(side < 0 ? uL : uR, aa * SA)
            .addScaledVector(zVec, k.z0 + aa * CA)
            .addScaledVector(cVec, t * alive)
            .addScaledVector(side < 0 ? nL : nR, 0.002 + r * 0.0004)
          k.pos.setXYZ(i, tmp.x, tmp.y, tmp.z)
          const nn = a === 0 ? nMid : side < 0 ? nPL : nPR
          k.nrm.setXYZ(i, nn.x, nn.y, nn.z)
        }
      }
      k.pos.needsUpdate = k.nrm.needsUpdate = true
      k.mesh.castShadow = shut < 0.96

      if (k.stemMesh) {
        const am = (k.a0 + k.a1) / 2
        const sd = am < 0 ? -1 : 1
        const u = sd < 0 ? uL : uR
        const n = sd < 0 ? nL : nR
        const nn = sd < 0 ? nPL : nPR
        const sp = k.stemMesh.geometry.attributes.position as T.BufferAttribute
        const sn = k.stemMesh.geometry.attributes.normal as T.BufferAttribute
        for (let r = 0; r < 2; r++) {
          for (let j = 0; j < 2; j++) {
            const t = r * (k.base + k.h * 0.3) * alive
            const aa = Math.abs(am) + (j ? 0.026 : -0.026) + sd * sway * t
            tmp
              .copy(P)
              .addScaledVector(u, aa * SA)
              .addScaledVector(zVec, k.z0 + aa * CA)
              .addScaledVector(cVec, t)
              .addScaledVector(n, 0.0012)
            sp.setXYZ(r * 2 + j, tmp.x, tmp.y, tmp.z)
            sn.setXYZ(r * 2 + j, nn.x, nn.y, nn.z)
          }
        }
        sp.needsUpdate = sn.needsUpdate = true
      }

      if (k.contact) {
        k.contact.visible = shade > 0.01
        k.contact.material.opacity = shade
        const cp = k.contact.geometry.attributes.position as T.BufferAttribute
        for (let r = 0; r < 2; r++) {
          for (let j = 0; j < 3; j++) {
            const a = k.cols[j]
            const side = a < 0 || (a === 0 && j === 0) ? -1 : 1
            const u = side < 0 ? uL : uR
            tmp2.copy(zVec).multiplyScalar(SA).addScaledVector(u, -CA)
            tmp
              .copy(P)
              .addScaledVector(u, Math.abs(a) * SA)
              .addScaledVector(zVec, k.z0 + Math.abs(a) * CA)
              .addScaledVector(tmp2, (r ? -1 : 1) * 0.22)
              .addScaledVector(side < 0 ? nL : nR, 0.001)
            cp.setXYZ(r * 3 + j, tmp.x, tmp.y, tmp.z)
          }
        }
        cp.needsUpdate = true
      }
    }
    group.visible = alive > 0.002
  }

  return { group, update, contactTex }
}

/* ─────────────────────────────────────────────────────────────────────────
 * Cloth-Bound Hardcover Book Rig with Real Turning Leaves (3 Spreads!)
 * ───────────────────────────────────────────────────────────────────────── */

function buildHardcoverBook(paper: T.Texture, coverTex: T.Texture) {
  const root = new T.Group()
  const linen = new T.MeshStandardMaterial({ map: createLinenTexture(), roughness: 0.93 })
  const edges = createEdgeTexture()

  const makePageQuad = (face: number, mirrorX: boolean) => {
    const g = new T.PlaneGeometry(W, 2 * H, 8, 1)
    g.rotateX(face > 0 ? -Math.PI / 2 : Math.PI / 2)
    g.translate(W / 2, 0, 0)
    const uv = g.attributes.uv
    for (let i = 0; i < uv.count; i++) {
      if (mirrorX) uv.setX(i, 1 - uv.getX(i))
      if (face < 0) uv.setY(i, 1 - uv.getY(i))
    }
    const m = new T.Mesh(g, new T.MeshStandardMaterial({ map: paper, roughness: 1 }))
    m.receiveShadow = true
    return m
  }

  const makeBlock = () => {
    const g = new T.BoxGeometry(W, 1, 2 * H)
    g.translate(W / 2, -0.5, 0)
    const mat = new T.MeshStandardMaterial({ map: edges.clone(), roughness: 1 })
    const m = new T.Mesh(g, mat)
    m.castShadow = m.receiveShadow = true
    return m
  }

  const makeBoard = () => {
    const g = new RoundedBoxGeometry(BW, B, 2 * BH, 3, 0.022)
    g.translate(X0 + BW / 2, 0, 0)
    const m = new T.Mesh(g, linen)
    m.castShadow = m.receiveShadow = true
    return m
  }

  const right = new T.Group()
  const rBlock = makeBlock()
  const rBoard = makeBoard()
  const rPage = makePageQuad(1, false)
  rPage.position.y = 0.0018
  rBlock.position.y = -0.001
  right.add(rBlock, rBoard, rPage)

  const left = new T.Group()
  const lBlock = makeBlock()
  lBlock.geometry = lBlock.geometry.clone().translate(0, 1, 0)
  lBlock.position.y = 0.001
  const lBoard = makeBoard()
  const lPage = makePageQuad(-1, true)
  lPage.position.y = -0.0018

  // Gold-foil jacket specular shader hook
  const jacketMat = new T.MeshStandardMaterial({ map: coverTex, roughness: 0.84, metalness: 0 })
  jacketMat.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        float foil = smoothstep(.14, .44, diffuseColor.r - diffuseColor.b);
        roughnessFactor = mix(.9, .34, foil);`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = .42 * foil;`,
      )
  }
  const jacket = new T.Mesh(
    new T.PlaneGeometry(BW - 0.1, 2 * BH - 0.1).rotateX(-Math.PI / 2).translate(X0 + BW / 2, 0, 0),
    jacketMat,
  )
  jacket.receiveShadow = true
  left.add(lBlock, lBoard, lPage, jacket)

  // Stiff physical turning leaf between spreads
  const leaf = new T.Group()
  const card = new T.Mesh(
    new T.BoxGeometry(W, LEAF, 2 * H).translate(W / 2, 0, 0),
    new T.MeshStandardMaterial({ color: 0xf6ead2, roughness: 1 }),
  )
  card.castShadow = true
  const front = makePageQuad(1, false)
  const back = makePageQuad(-1, true)
  front.position.y = LEAF / 2 + 0.0012
  back.position.y = -LEAF / 2 - 0.0012
  leaf.add(card, front, back)

  // 3 subtle artisan cloth index tabs riding on each spread's leaf
  const tabColors = [0x4a9ab8, 0x58a882, 0xd88848]
  const tabs = tabColors.map((color, i) => {
    const o = new T.Mesh(
      new RoundedBoxGeometry(0.36, 0.014, 0.48, 2, 0.006),
      new T.MeshStandardMaterial({ color, roughness: 0.82 }),
    )
    o.castShadow = true
    o.userData = { z: -1.1 + i * 1.1 }
    root.add(o)
    return o
  })

  // Curved Bezier cloth spine connecting left & right boards
  const SEG = 14
  const spineGeo = new T.BufferGeometry()
  const spinePos = new T.BufferAttribute(new Float32Array((SEG + 1) * 4 * 3), 3)
  spineGeo.setAttribute("position", spinePos)
  const idx: number[] = []
  for (let i = 0; i < SEG; i++) {
    const a = i * 4
    const b = a + 4
    idx.push(
      a, b, a + 1, a + 1, b, b + 1,
      a + 2, a + 3, b + 2, a + 3, b + 3, b + 2,
      a, a + 2, b, a + 2, b + 2, b,
      a + 1, b + 1, a + 3, a + 3, b + 1, b + 3,
    )
  }
  spineGeo.setIndex(idx)
  const spine = new T.Mesh(
    spineGeo,
    new T.MeshStandardMaterial({ color: 0x203e70, roughness: 0.94, side: T.DoubleSide }),
  )
  spine.castShadow = true
  spine.frustumCulled = false

  root.add(right, left, leaf, spine)

  const q = new T.Vector3()
  const tA = new T.Vector3()
  const tB = new T.Vector3()

  function update(pBook: number, pageTextures: Record<number, { L: T.Texture; R: T.Texture }>) {
    const s = bookFrames(pBook)
    const { P, moving, landed } = s

    right.position.copy(P)
    right.rotation.z = s.rightRot
    left.position.copy(P)
    left.rotation.z = s.leftRot
    leaf.position.copy(P)
    leaf.rotation.z = s.leafRot
    leaf.visible = moving

    rBlock.scale.y = Math.max(0.001, s.tr)
    rBlock.material.map?.repeat.set(1, s.tr * 6.5)
    rBoard.position.y = -s.tr - B / 2

    lBlock.scale.y = Math.max(0.001, s.tl)
    lBlock.material.map?.repeat.set(1, s.tl * 6.5)
    lBoard.position.y = s.tl + B / 2
    jacket.position.y = s.tl + B + 0.002

    const nL = s.k === 0 ? 1 : landed ? s.k + 1 : s.k
    const nR = s.k === 0 ? 1 : moving || landed ? s.k + 1 : s.k
    const setTex = (mesh: T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial>, n: number, side: "L" | "R") => {
      const tex = pageTextures[n]?.[side] || paper
      if (mesh.material.map !== tex) {
        mesh.material.map = tex
        mesh.material.needsUpdate = true
      }
    }
    setTex(lPage, nL, "L")
    setTex(rPage, nR, "R")
    if (moving) {
      setTex(front, s.k, "R")
      setTex(back, s.k + 1, "L")
    }

    // Hinge-to-hinge spine curve
    const a0 = q.set(X0, -s.tr - B / 2, 0).applyAxisAngle(ZAXIS, right.rotation.z).add(P).clone()
    const b0 = q.set(X0, s.tl + B / 2, 0).applyAxisAngle(ZAXIS, left.rotation.z).add(P).clone()
    const m = Math.max(0.05, a0.distanceTo(b0) * 0.5)
    tA.copy(dir(right.rotation.z)).multiplyScalar(-m).add(a0)
    tB.copy(dir(left.rotation.z)).multiplyScalar(-m).add(b0)
    const curve = new T.CubicBezierCurve3(a0, tA, tB, b0)
    for (let i = 0; i <= SEG; i++) {
      const pt = curve.getPoint(i / SEG)
      const tan = curve.getTangent(i / SEG)
      const nx = -tan.y
      const ny = tan.x
      const h = B * 0.46
      for (let j = 0; j < 4; j++) {
        const zz = j % 2 ? BH - 0.005 : -BH + 0.005
        const sgn = j < 2 ? 1 : -1
        spinePos.setXYZ(i * 4 + j, pt.x + nx * h * sgn, pt.y + ny * h * sgn, zz)
      }
    }
    spinePos.needsUpdate = true
    spineGeo.computeVertexNormals()

    // Attach colored cloth index tabs cleanly onto each leaf/stack
    const turned = s.k === 0 ? 0 : landed ? s.k : s.k - 1
    const firstRight = moving || landed ? s.k + 1 : Math.max(1, s.k)
    const activePage = Math.max(1, Math.round(pBook))
    tabs.forEach((tab, i) => {
      const n = i + 1
      let host: T.Object3D
      let y: number
      if (moving && n === s.k) {
        host = leaf
        y = 0
      } else if (n <= turned) {
        host = left
        y = (turned - n) * D + D * 0.5
      } else {
        host = right
        y = -(n - firstRight) * D - D * 0.5
      }
      if (tab.parent !== host) host.add(tab)
      tab.position.set(W + 0.12 + (activePage === n ? 0.06 : 0), y, tab.userData.z)
    })

    const cover = {
      x: -Math.sin(s.leftRot) * (s.tl + B),
      y: P.y + Math.cos(s.leftRot) * (s.tl + B),
      dx: Math.cos(s.leftRot),
      dy: Math.sin(s.leftRot),
    }
    return { ...s, cover }
  }

  return { root, update }
}

/* ─────────────────────────────────────────────────────────────────────────
 * React Component
 * ───────────────────────────────────────────────────────────────────────── */

export function SlideInto2027({
  theme: controlledTheme,
  initialTheme = "light",
  onThemeChange,
  embedded = false,
  hideThemeToggle = false,
  label = "Slide into 2027",
  year = 2027,
  greeting = "Happy New Year!",
  onComplete,
  onReplay,
  className,
}: SlideInto2027Props) {
  const prefersReducedMotion = useReducedMotion()

  const [uncontrolledTheme, setUncontrolledTheme] = useState<"light" | "dark">(initialTheme)
  const resolvedTheme = controlledTheme ?? uncontrolledTheme
  const isDark = resolvedTheme === "dark"

  const [isDragging, setIsDragging] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const [trailStage, setTrailStage] = useState(0)
  const [ariaProgress, setAriaProgress] = useState(0)
  const [ready, setReady] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)

  const hostRef = useRef<HTMLDivElement | null>(null)
  const canvasHostRef = useRef<HTMLDivElement | null>(null)
  const fwCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)
  const thumbRef = useRef<HTMLButtonElement | null>(null)
  const detentRingRef = useRef<HTMLSpanElement | null>(null)
  const ringProgRef = useRef<SVGCircleElement | null>(null)
  const trailRef = useRef<HTMLDivElement | null>(null)
  const trailLabelRef = useRef<HTMLDivElement | null>(null)
  const labelWrapRef = useRef<HTMLDivElement | null>(null)
  const arrowRef = useRef<HTMLSpanElement | null>(null)
  const checkRef = useRef<HTMLSpanElement | null>(null)
  const shimmerRef = useRef<HTMLDivElement | null>(null)
  const hintRingRef = useRef<HTMLDivElement | null>(null)
  const titleWrapRef = useRef<HTMLDivElement | null>(null)
  const greetingRef = useRef<HTMLParagraphElement | null>(null)
  const lastPageRef = useRef(0)
  const lastTrailStageRef = useRef(0)
  const prevProgressRef = useRef(0)
  const stretchRef = useRef(0)

  const isDarkRef = useRef(isDark)
  const nightCurRef = useRef(isDark ? 1 : 0)
  const reducedRef = useRef(Boolean(prefersReducedMotion))
  const completedRef = useRef(false)

  const dragRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startProgress: 0,
    movedPx: 0,
    lastX: 0,
    lastTime: 0,
    velocityPx: 0,
    progress: 0,
    targetProgress: 0,
    vel: 0,
    nudgePx: 0,
    nudgeVel: 0,
    snapMode: "none" as "none" | "complete" | "reset",
    maxTravel: 220,
    trackInnerW: 274,
    mouseX: 0,
    mouseY: 0,
    targetMouseX: 0,
    targetMouseY: 0,
  })

  const callbacksRef = useRef({ onComplete, onReplay })
  useEffect(() => {
    callbacksRef.current = { onComplete, onReplay }
  }, [onComplete, onReplay])

  useEffect(() => {
    ensureFonts()
  }, [])

  useEffect(() => {
    isDarkRef.current = isDark
  }, [isDark])

  useEffect(() => {
    reducedRef.current = Boolean(prefersReducedMotion)
  }, [prefersReducedMotion])

  const measureMaxTravel = useCallback(() => {
    const track = trackRef.current
    if (!track) return dragRef.current.maxTravel
    const w = track.getBoundingClientRect().width
    const innerW = Math.max(120, w - 2)
    const max = Math.max(80, innerW - THUMB_SIZE - TRACK_PAD * 2)
    dragRef.current.trackInnerW = innerW
    dragRef.current.maxTravel = max
    return max
  }, [])

  const triggerDetentPulse = useCallback(() => {
    if (reducedRef.current) return
    const ring = detentRingRef.current
    if (!ring) return
    ring.style.transition = "none"
    ring.style.opacity = "0.7"
    ring.style.transform = "scale(1)"
    requestAnimationFrame(() => {
      if (!detentRingRef.current) return
      detentRingRef.current.style.transition =
        "opacity 420ms cubic-bezier(0.23, 1, 0.32, 1), transform 420ms cubic-bezier(0.23, 1, 0.32, 1)"
      detentRingRef.current.style.opacity = "0"
      detentRingRef.current.style.transform = "scale(1.52)"
    })
  }, [])

  const applyHudToProgress = useCallback(
    (pRaw: number, nudgePx: number) => {
      const p = clamp(pRaw, 0, 1)
      const d = dragRef.current
      const maxTravel = d.maxTravel
      const innerW = d.trackInnerW
      const tx = clamp(p * maxTravel + nudgePx, 0, maxTravel + 8)
      const thumbLeft = TRACK_PAD + tx
      const thumbRight = thumbLeft + THUMB_SIZE

      // Velocity-reactive tactile squash & stretch (skipped under reduced motion)
      const dp = Math.abs(p - prevProgressRef.current)
      prevProgressRef.current = p
      const targetStretch = reducedRef.current ? 0 : clamp(dp * 2.8, 0, 0.085)
      stretchRef.current += (targetStretch - stretchRef.current) * 0.24
      const s = stretchRef.current
      const baseScale = d.active ? 1.04 : 1.0
      const sx = baseScale * (1 + s)
      const sy = baseScale * (1 - s * 0.56)

      if (thumbRef.current) {
        thumbRef.current.style.transform = `translate3d(${tx.toFixed(2)}px, 0, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`
      }
      if (ringProgRef.current) {
        ringProgRef.current.style.strokeDashoffset = (THUMB_RING_CIRC * (1 - p)).toFixed(2)
      }
      if (trailRef.current) {
        const fillW = Math.min(innerW, thumbRight + 1)
        trailRef.current.style.width = `${fillW.toFixed(1)}px`
        trailRef.current.style.opacity = `${clamp(p * 1.6 + (nudgePx > 1 ? 0.22 : 0), 0, 1).toFixed(3)}`
      }
      // Wipe-reveal chapter label strictly behind the white thumb
      if (trailLabelRef.current) {
        const rightClip = Math.max(0, innerW - thumbLeft + 2)
        trailLabelRef.current.style.clipPath = `inset(0 ${rightClip.toFixed(1)}px 0 0)`
        trailLabelRef.current.style.opacity = smooth(0.03, 0.12, p).toFixed(3)
      }
      // Wipe-away initial prompt strictly ahead of the white thumb
      if (labelWrapRef.current) {
        const leftClip = Math.max(0, thumbRight - 2)
        labelWrapRef.current.style.clipPath = `inset(0 0 0 ${leftClip.toFixed(1)}px)`
        labelWrapRef.current.style.opacity = (1 - smooth(0.76, 0.94, p)).toFixed(3)
      }
      // Smooth arrow -> check morph at open completion
      const checkT = smooth(0.91, 0.98, p)
      if (arrowRef.current) {
        arrowRef.current.style.opacity = (1 - checkT).toFixed(3)
        arrowRef.current.style.transform = `translate3d(${(clamp(nudgePx * 0.25, 0, 3) + p * 1.2).toFixed(2)}px, 0, 0) scale(${(1 - checkT * 0.05).toFixed(3)})`
      }
      if (checkRef.current) {
        checkRef.current.style.opacity = checkT.toFixed(3)
        checkRef.current.style.transform = `scale(${(0.95 + checkT * 0.05).toFixed(3)})`
      }
      if (shimmerRef.current) {
        shimmerRef.current.style.opacity = clamp(1 - p * 2.8, 0, 1).toFixed(3)
      }

      // Minimalist "2027" title blooms cleanly in the open sky on the final sunrise spread!
      if (titleWrapRef.current) {
        const rT = smooth(0.82, 1.0, p)
        titleWrapRef.current.style.opacity = rT.toFixed(3)
        titleWrapRef.current.style.transform = reducedRef.current
          ? "none"
          : `translate3d(0, ${((1 - rT) * 18).toFixed(2)}px, 0) scale(${(0.96 + rT * 0.04).toFixed(3)})`
      }
      if (greetingRef.current) {
        const gT = smooth(0.88, 1.0, p)
        greetingRef.current.style.opacity = gT.toFixed(3)
        greetingRef.current.style.transform = reducedRef.current
          ? "none"
          : `translate3d(0, ${((1 - gT) * 10).toFixed(2)}px, 0)`
      }
      // Milestone detent pulse & trail reel transitions (only triggers React state on threshold cross!)
      const pageIdx = Math.round(p * N_SPREADS)
      if (pageIdx !== lastPageRef.current) {
        if (pageIdx > 0 && lastPageRef.current !== pageIdx) {
          triggerDetentPulse()
        }
        lastPageRef.current = pageIdx
      }

      const nextStage = p >= 0.95 ? 3 : p >= 5 / 6 ? 2 : p >= 0.5 ? 1 : 0
      if (nextStage !== lastTrailStageRef.current) {
        lastTrailStageRef.current = nextStage
        setTrailStage(nextStage)
      }
    },
    [triggerDetentPulse],
  )

  const triggerNudgeHint = useCallback(() => {
    dragRef.current.nudgeVel = 220
    if (hintRingRef.current) {
      hintRingRef.current.style.transition = "none"
      hintRingRef.current.style.opacity = "0.78"
      hintRingRef.current.style.transform = "scale(1)"
      requestAnimationFrame(() => {
        if (!hintRingRef.current) return
        hintRingRef.current.style.transition =
          "opacity 500ms cubic-bezier(0.23, 1, 0.32, 1), transform 500ms cubic-bezier(0.23, 1, 0.32, 1)"
        hintRingRef.current.style.opacity = "0"
        hintRingRef.current.style.transform = "scale(1.06, 1.18)"
      })
    }
  }, [])

  const handleToggleTheme = useCallback(() => {
    const next = resolvedTheme === "dark" ? "light" : "dark"
    if (controlledTheme === undefined) {
      setUncontrolledTheme(next)
    }
    onThemeChange?.(next)
  }, [controlledTheme, onThemeChange, resolvedTheme])

  const handleReset = useCallback(() => {
    const d = dragRef.current
    d.active = false
    d.snapMode = "reset"
    d.targetProgress = 0
    completedRef.current = false
    setIsOpen(false)
    setAriaProgress(0)
    callbacksRef.current.onReplay?.()
  }, [])

  // Pointer parallax inside scene
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || dragRef.current.active || reducedRef.current) return
      const el = hostRef.current
      if (!el) return
      const r = el.getBoundingClientRect()
      dragRef.current.targetMouseX = clamp(((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, -1, 1)
      dragRef.current.targetMouseY = clamp(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1, -1, 1)
    }
    window.addEventListener("pointermove", onMove, { passive: true })
    return () => window.removeEventListener("pointermove", onMove)
  }, [])

  // ─── Strictly Drag/Swipe Handlers (No Click-to-Jump!) ────────────────────
  const onThumbPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 && e.pointerType === "mouse") return
      e.preventDefault()
      e.stopPropagation()

      const maxTravel = measureMaxTravel()
      if (maxTravel <= 0) return

      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // ignore
      }

      const d = dragRef.current
      d.active = true
      d.pointerId = e.pointerId
      d.startX = e.clientX
      d.startProgress = d.progress
      d.movedPx = 0
      d.lastX = e.clientX
      d.lastTime = performance.now()
      d.velocityPx = 0
      d.snapMode = "none"
      d.nudgePx = 0
      d.nudgeVel = 0
      setIsDragging(true)
    },
    [measureMaxTravel],
  )

  const onThumbPointerMove = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current
    if (!d.active || e.pointerId !== d.pointerId) return

    const now = performance.now()
    const dt = Math.max((now - d.lastTime) / 1000, 0.004)
    const dx = e.clientX - d.startX
    d.movedPx = Math.max(d.movedPx, Math.abs(dx))

    const rawVel = (e.clientX - d.lastX) / dt
    d.velocityPx = d.velocityPx * 0.55 + rawVel * 0.45
    d.lastX = e.clientX
    d.lastTime = now

    const nextProgress = clamp(d.startProgress + dx / d.maxTravel, 0, 1)
    d.progress = nextProgress
    d.targetProgress = nextProgress

    if (nextProgress >= AUTO_COMPLETE_THRESHOLD && !completedRef.current) {
      completedRef.current = true
      setIsOpen(true)
      setAriaProgress(100)
      callbacksRef.current.onComplete?.()
    } else if (nextProgress < 0.85 && completedRef.current) {
      completedRef.current = false
      setIsOpen(false)
    }
  }, [])

  const endDrag = useCallback(
    (pointerId: number, currentTarget: HTMLButtonElement | null) => {
      const d = dragRef.current
      if (!d.active || pointerId !== d.pointerId) return
      d.active = false
      setIsDragging(false)

      if (currentTarget) {
        try {
          if (currentTarget.hasPointerCapture(pointerId)) {
            currentTarget.releasePointerCapture(pointerId)
          }
        } catch {
          // ignore
        }
      }

      if (d.movedPx < 10) {
        if (d.progress < 0.5) {
          d.targetProgress = 0
          triggerNudgeHint()
        }
        return
      }

      if (d.progress >= DRAG_COMPLETE_THRESHOLD || (d.progress >= 0.72 && d.velocityPx > FLICK_VELOCITY_PX)) {
        d.snapMode = "complete"
        d.targetProgress = 1
        setAriaProgress(100)
        if (!completedRef.current) {
          completedRef.current = true
          setIsOpen(true)
          callbacksRef.current.onComplete?.()
        }
      } else if (d.velocityPx < -FLICK_VELOCITY_PX * 0.75) {
        // Fast backward flick steps back one spread
        const prevStop = Math.max(0, Math.floor(d.progress * N_SPREADS)) / N_SPREADS
        d.snapMode = prevStop === 0 ? "reset" : "none"
        d.targetProgress = prevStop
        completedRef.current = false
        setIsOpen(false)
        setAriaProgress(Math.round(prevStop * 100))
      } else if (d.velocityPx > FLICK_VELOCITY_PX * 0.75) {
        // Fast forward flick turns ahead one spread
        const nextStop = Math.min(N_SPREADS, Math.ceil(d.progress * N_SPREADS)) / N_SPREADS
        d.snapMode = nextStop === 1 ? "complete" : "none"
        d.targetProgress = nextStop
        setAriaProgress(Math.round(nextStop * 100))
        if (nextStop >= 1 && !completedRef.current) {
          completedRef.current = true
          setIsOpen(true)
          callbacksRef.current.onComplete?.()
        }
      } else {
        // Snap cleanly onto the nearest spread (0, 1/3, 2/3, 1) so pages never stay half-flipped
        const nearestStop = Math.round(d.progress * N_SPREADS) / N_SPREADS
        d.snapMode = nearestStop >= 1 ? "complete" : nearestStop <= 0 ? "reset" : "none"
        d.targetProgress = nearestStop
        setAriaProgress(Math.round(nearestStop * 100))
        if (nearestStop >= 1 && !completedRef.current) {
          completedRef.current = true
          setIsOpen(true)
          callbacksRef.current.onComplete?.()
        } else if (nearestStop < 1 && completedRef.current) {
          completedRef.current = false
          setIsOpen(false)
        }
      }
    },
    [triggerNudgeHint],
  )

  const onThumbPointerUp = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => endDrag(e.pointerId, e.currentTarget),
    [endDrag],
  )

  const onThumbPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => endDrag(e.pointerId, e.currentTarget),
    [endDrag],
  )

  const onTrackClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (thumbRef.current?.contains(e.target as Node)) return
      triggerNudgeHint()
    },
    [triggerNudgeHint],
  )

  const onThumbKeyDown = useCallback((e: React.KeyboardEvent<HTMLButtonElement>) => {
    const d = dragRef.current
    if (e.key === "ArrowRight") {
      e.preventDefault()
      const next = clamp(d.targetProgress + 0.16, 0, 1)
      d.targetProgress = next
      d.snapMode = next >= 0.99 ? "complete" : "none"
      setAriaProgress(Math.round(next * 100))
      if (next >= DRAG_COMPLETE_THRESHOLD && !completedRef.current) {
        completedRef.current = true
        setIsOpen(true)
        callbacksRef.current.onComplete?.()
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault()
      const next = clamp(d.targetProgress - 0.16, 0, 1)
      d.targetProgress = next
      d.snapMode = next <= 0.01 ? "reset" : "none"
      setAriaProgress(Math.round(next * 100))
      if (next < 0.85 && completedRef.current) {
        completedRef.current = false
        setIsOpen(false)
      }
    } else if (e.key === "End") {
      e.preventDefault()
      d.snapMode = "complete"
      d.targetProgress = 1
      setAriaProgress(100)
      if (!completedRef.current) {
        completedRef.current = true
        setIsOpen(true)
        callbacksRef.current.onComplete?.()
      }
    } else if (e.key === "Home") {
      e.preventDefault()
      d.snapMode = "reset"
      d.targetProgress = 0
      completedRef.current = false
      setIsOpen(false)
      setAriaProgress(0)
    }
  }, [])

  // Keep thumb maxTravel synced
  useEffect(() => {
    measureMaxTravel()
    const el = trackRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const ro = new ResizeObserver(() => measureMaxTravel())
    ro.observe(el)
    return () => ro.disconnect()
  }, [measureMaxTravel])

  // ─── Three.js Pop-Up Book Scene Lifecycle ────────────────────────────────
  useEffect(() => {
    const host = hostRef.current
    const canvasHost = canvasHostRef.current
    if (!host || !canvasHost) return

    // Create a fresh canvas per effect mount so React Strict Mode / HMR never
    // re-attaches WebGLRenderer to a previously lost/disposed context.
    const canvas = document.createElement("canvas")
    canvas.style.display = "block"
    canvas.style.width = "100%"
    canvas.style.height = "100%"
    canvasHost.appendChild(canvas)

    const onContextLost = (e: Event) => {
      e.preventDefault()
    }
    canvas.addEventListener("webglcontextlost", onContextLost)

    let disposed = false
    let rafId = 0
    const mobile = window.innerWidth < 800 || window.matchMedia("(pointer:coarse)").matches

    let renderer: T.WebGLRenderer
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })
    } catch {
      canvas.removeEventListener("webglcontextlost", onContextLost)
      if (canvas.parentNode === canvasHost) canvasHost.removeChild(canvas)
      setLoadFailed(true)
      return
    }
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.toneMapping = T.NeutralToneMapping
    renderer.toneMappingExposure = 1.0

    const scene = new T.Scene()
    const cam = new T.PerspectiveCamera(36, 1, 1.5, 240)
    const clockTime = { value: 0 }
    const paperBack = new T.Color(0xf4ead4)
    const stemMaterial = new T.MeshStandardMaterial({ color: 0xf1e6cf, roughness: 1, side: T.DoubleSide })

    const sun = new T.DirectionalLight(0xfff2dc, 2.8)
    sun.castShadow = true
    Object.assign(sun.shadow.camera, { left: -6.4, right: 6.4, bottom: -4.6, top: 5.6, near: 1, far: 40 })
    sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048)
    sun.shadow.bias = -0.0004
    sun.shadow.normalBias = 0.01
    const fill = new T.HemisphereLight(0xdcecff, 0x9fb46a, 0.28)
    scene.add(sun, sun.target, fill)

    const meadow = createMeadowAndSky(scene, mobile)
    const fireworks = createRealisticFireworks()
    const fwCtx = fwCanvasRef.current?.getContext("2d") ?? null

    const loader = new T.TextureLoader()
    const loadTex = async (url: string) => {
      const t = await loader.loadAsync(url)
      t.colorSpace = T.SRGBColorSpace
      t.anisotropy = 8
      return t
    }

    let envTex: T.Texture | null = null
    let coverTex: T.CanvasTexture | null = null
    let book: ReturnType<typeof buildHardcoverBook> | null = null
    const spreads: Record<number, ReturnType<typeof buildPopUpSpread>> = {}
    const pageTextures: Record<number, { L: T.Texture; R: T.Texture }> = {}
    const loadedTextures: T.Texture[] = []

    let w = 1
    let h = 1
    let r = 1
    let portrait = false
    const syncSize = () => {
      w = Math.max(1, host.clientWidth || window.innerWidth)
      h = Math.max(1, host.clientHeight || window.innerHeight)
      r = w / h
      portrait = r <= 1
      const pr = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 1.5, 2400 / w)
      renderer.setPixelRatio(pr)
      renderer.setSize(w, h, false)
      cam.aspect = r
      const fwc = fwCanvasRef.current
      if (fwc) {
        const fwDpr = Math.min(window.devicePixelRatio || 1, 2)
        fwc.width = Math.max(1, Math.round(w * fwDpr))
        fwc.height = Math.max(1, Math.round(h * fwDpr))
      }
    }
    syncSize()
    const ro = new ResizeObserver(syncSize)
    ro.observe(host)

    const focus = new T.Vector3()
    const sunDir = new T.Vector3()
    let lastNow = performance.now()
    let elapsed = 0

    const init = async () => {
      try {
        // Wait briefly for Instrument Serif/Sans so gold-foil cover text uses the crisp serif!
        if (typeof document !== "undefined" && document.fonts?.load) {
          await Promise.race([
            Promise.all([
              document.fonts.load('400 132px "Instrument Serif"'),
              document.fonts.load('500 26px "Instrument Sans"'),
            ]),
            new Promise((resolve) => setTimeout(resolve, 650)),
          ]).catch(() => {})
        }

        const [paper, coverBaseTex, hdr] = await Promise.all([
          loadTex("/art/paper.webp"),
          loadTex(`${NY_ART}/cover-base.webp`).catch(() => null),
          new HDRLoader().loadAsync("/env/spaichingen_hill.hdr").catch(() => null),
        ])

        if (disposed) {
          paper.dispose()
          coverBaseTex?.dispose()
          hdr?.dispose()
          return
        }

        coverTex = createNewYearCoverTexture(
          String(year),
          (coverBaseTex?.image as HTMLImageElement | undefined) ?? null,
        )
        coverBaseTex?.dispose()
        const cutoutTexMap = create2027CutoutTextures(String(year))
        loadedTextures.push(coverTex, paper, ...Object.values(cutoutTexMap))
        renderer.initTexture(paper)
        renderer.initTexture(coverTex)
        Object.values(cutoutTexMap).forEach((t) => renderer.initTexture(t))

        // Load all 3 spreads' pages & pop-up layers in parallel so scrubbing feels instant
        const spreadEntries = await Promise.all(
          [1, 2, 3].map(async (n) => {
            const def = SPREAD_DEFS[n]
            const imgPieces = def.pieces.filter((sp) => Boolean(sp.url))
            const [pL, pR, ...pieceTexs] = await Promise.all([
              loadTex(def.pageL),
              loadTex(def.pageR),
              ...imgPieces.map((sp) => loadTex(sp.url!)),
            ])
            return { n, def, imgPieces, pL, pR, pieceTexs }
          }),
        )

        if (disposed) {
          spreadEntries.forEach(({ pL, pR, pieceTexs }) => {
            pL.dispose()
            pR.dispose()
            pieceTexs.forEach((t) => t.dispose())
          })
          return
        }

        if (hdr) {
          hdr.mapping = T.EquirectangularReflectionMapping
          const pmrem = new T.PMREMGenerator(renderer)
          envTex = pmrem.fromEquirectangular(hdr).texture
          scene.environment = envTex
          hdr.dispose()
          pmrem.dispose()
        } else {
          fill.intensity = 1.4
        }

        book = buildHardcoverBook(paper, coverTex)
        scene.add(book.root)

        for (const { n, def, imgPieces, pL, pR, pieceTexs } of spreadEntries) {
          loadedTextures.push(pL, pR, ...pieceTexs)
          renderer.initTexture(pL)
          renderer.initTexture(pR)
          pageTextures[n] = { L: pL, R: pR }

          const texMap: Record<string, T.Texture> = {}
          imgPieces.forEach((sp, i) => {
            texMap[sp.key] = pieceTexs[i]
            renderer.initTexture(pieceTexs[i])
          })
          def.pieces.forEach((sp) => {
            if (sp.procKey && cutoutTexMap[sp.procKey]) {
              texMap[sp.key] = cutoutTexMap[sp.procKey]
            }
          })
          const spObj = buildPopUpSpread(def.pieces, texMap, clockTime, paperBack, stemMaterial, n)
          spObj.group.visible = false
          book.root.add(spObj.group)
          spreads[n] = spObj
        }
        setReady(true)

        let fireworksFiredOnce = false

        const tick = (now: number) => {
          if (disposed) return
          rafId = requestAnimationFrame(tick)
          const dt = Math.min((now - lastNow) / 1000, 0.05)
          lastNow = now
          elapsed += dt

          const d = dragRef.current
          if (!d.active) {
            const stiffness = d.snapMode === "complete" ? 240 : d.snapMode === "reset" ? 190 : 180
            const damping = d.snapMode === "complete" ? 26 : 22
            const force = (d.targetProgress - d.progress) * stiffness
            d.vel = (d.vel + force * dt) * Math.max(0, 1 - damping * dt)
            d.progress = clamp(d.progress + d.vel * dt, 0, 1)
            if (Math.abs(d.progress - d.targetProgress) < 0.001 && Math.abs(d.vel) < 0.004) {
              d.progress = d.targetProgress
              d.vel = 0
              d.snapMode = "none"
            }
          }

          if (Math.abs(d.nudgePx) > 0.04 || Math.abs(d.nudgeVel) > 0.2) {
            d.nudgeVel = (d.nudgeVel - d.nudgePx * 280 * dt) * Math.max(0, 1 - 18 * dt)
            d.nudgePx += d.nudgeVel * dt
          } else {
            d.nudgePx = 0
            d.nudgeVel = 0
          }

          const kp = Math.min(1, dt * 6)
          d.mouseX += (d.targetMouseX - d.mouseX) * kp
          d.mouseY += (d.targetMouseY - d.mouseY) * kp
          nightCurRef.current += ((isDarkRef.current ? 1 : 0) - nightCurRef.current) * Math.min(1, dt * 6.5)

          const p = d.progress
          const pBook = p * N_SPREADS
          const open = smooth(0, 1, pBook)
          const wind = reducedRef.current ? 0 : 1
          const time = reducedRef.current ? 0 : elapsed
          clockTime.value = time

          applyHudToProgress(p, d.nudgePx)

          if (book) {
            const st = book.update(pBook, pageTextures)
            for (const key in spreads) spreads[key].group.visible = false
            for (const frame of [st.A, st.B]) {
              if (!frame) continue
              const sp = spreads[frame.n]
              if (!sp) continue
              sp.update(st.P, frame.uL, frame.nL, frame.uR, frame.nR, time, wind)
            }

            // Warm morning -> midday -> late afternoon -> golden hour across all 3 spreads!
            const gold = smooth(0.32, 1.0, p)
            const night = nightCurRef.current
            sunDir.set(-0.50 - 0.30 * p, 0.78 - 0.48 * p, 0.42 - 0.08 * p).normalize()
            sun.target.position.set(lerp(2.0, 0, open), 0, 0)
            sun.position.copy(sun.target.position).addScaledVector(sunDir, 16)

            const sunDayR = 1.0
            const sunDayG = 0.95 - 0.18 * gold
            const sunDayB = 0.86 - 0.36 * gold
            const sunNgtR = lerp(0.56, 1.0, gold)
            const sunNgtG = lerp(0.68, 0.72, gold)
            const sunNgtB = lerp(0.95, 0.56, gold)
            sun.color.setRGB(
              lerp(sunDayR, sunNgtR, night),
              lerp(sunDayG, sunNgtG, night),
              lerp(sunDayB, sunNgtB, night),
            )
            sun.intensity = lerp(3.4 + 0.5 * gold, 1.3 + 2.0 * gold, night)
            fill.color.setRGB(
              lerp(0.86 + 0.14 * gold, lerp(0.28, 0.88, gold), night),
              lerp(0.92 - 0.10 * gold, lerp(0.38, 0.62, gold), night),
              lerp(1.0 - 0.28 * gold, lerp(0.62, 0.64, gold), night),
            )
            if (scene.environment) {
              scene.environmentRotation.y = HDRI_SUN - Math.atan2(sunDir.z, sunDir.x)
              scene.environmentIntensity = ENV * lerp(1.42 - 0.38 * gold, 0.36 + 0.52 * gold, night)
              fill.intensity = lerp(0.22 + 0.18 * gold, 0.42 + 0.18 * gold, night)
            }

            meadow.update(time, p, night, st.cover, wind, sunDir)

            // Pop realistic fireworks STRICTLY ONCE when the book opens for the first time
            if (!reducedRef.current && !fireworksFiredOnce && pBook >= 0.50) {
              fireworksFiredOnce = true
              fireworks.triggerOnce(w, h)
            }
            if (fwCtx) {
              const fwDpr = Math.min(window.devicePixelRatio || 1, 2)
              fireworks.updateAndDraw(fwCtx, w, h, fwDpr, dt, night < 0.45)
            }
          }

          // Camera matches once-upon-a-design framing: book sits majestically below clean open sky!
          const elev = lerp(portrait ? 0.80 : 0.66, portrait ? 0.52 : 0.34, open)
          cam.fov = portrait ? 44 : 36
          const tanH = Math.tan((cam.fov * Math.PI) / 360) * r
          const coverFrac = portrait ? Math.min(0.74, 0.56 / r) : Math.min(0.36, 0.60 / r)
          const spreadFrac = portrait ? 0.92 : Math.min(0.72, 1.18 / r)
          const dist = lerp(BW / coverFrac, (2 * BW + 0.5) / spreadFrac, open) / (2 * tanH)
          const yCenter = lerp(portrait ? 0.59 : 0.59, portrait ? 0.62 : 0.645, open)

          focus.set(lerp(BW / 2, 0, open), 0.28, 0)
          cam.position.set(
            focus.x + d.mouseX * 0.24 * wind,
            focus.y + dist * Math.sin(elev) + d.mouseY * 0.10 * wind,
            focus.z + dist * Math.cos(elev),
          )
          cam.lookAt(focus)
          cam.setViewOffset(w, h, 0, (0.5 - yCenter) * h, w, h)
          cam.updateMatrixWorld()

          renderer.render(scene, cam)
        }

        rafId = requestAnimationFrame(tick)
      } catch {
        if (!disposed) setLoadFailed(true)
      }
    }

    void init()

    return () => {
      disposed = true
      cancelAnimationFrame(rafId)
      ro.disconnect()
      scene.traverse((obj) => {
        const mesh = obj as T.Mesh
        if (mesh.geometry) mesh.geometry.dispose()
        const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []
        mats.forEach((m) => m.dispose())
      })
      loadedTextures.forEach((t) => t.dispose())
      Object.values(spreads).forEach((sp) => sp.contactTex.dispose())
      fireworks.dispose()
      envTex?.dispose()
      stemMaterial.dispose()
      renderer.dispose()
      canvas.removeEventListener("webglcontextlost", onContextLost)
      if (canvas.parentNode === canvasHost) {
        canvasHost.removeChild(canvas)
      }
    }
  }, [applyHudToProgress, year])

  const themeVars = isDark ? DARK_VARS : LIGHT_VARS
  const shouldShowToggle = !embedded && !hideThemeToggle

  return (
    <div
      ref={hostRef}
      style={{
        ...themeVars,
        backgroundColor: "var(--ny-bg)",
        fontFamily: "'Instrument Sans', system-ui, sans-serif",
      }}
      className={cn(
        "relative w-full overflow-hidden select-none",
        embedded ? "h-full min-h-[580px]" : "min-h-dvh h-dvh flex-1",
        className,
      )}
    >
      <style>{`
        @keyframes s27-book-shimmer {
          0% { transform: translateX(-140%) skewX(-18deg); opacity: 0; }
          18% { opacity: 0.72; }
          54% { transform: translateX(260%) skewX(-18deg); opacity: 0; }
          100% { transform: translateX(260%) skewX(-18deg); opacity: 0; }
        }
        @keyframes s27-arrow-nudge {
          0%, 72%, 100% { transform: translate3d(0, 0, 0); }
          82% { transform: translate3d(2.5px, 0, 0); }
          90% { transform: translate3d(-0.5px, 0, 0); }
        }
        .s27-shimmer-bar {
          animation: s27-book-shimmer 4.4s cubic-bezier(0.23, 1, 0.32, 1) infinite;
        }
        .s27-arrow-idle {
          animation: s27-arrow-nudge 3.2s cubic-bezier(0.23, 1, 0.32, 1) infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .s27-shimmer-bar,
          .s27-arrow-idle {
            animation: none;
          }
          .s27-shimmer-bar {
            opacity: 0;
          }
        }
        @media (hover: hover) and (pointer: fine) {
          .s27-thumb-btn:hover {
            transform: scale(1.04);
          }
          .s27-reset-btn:hover {
            transform: scale(1.06);
          }
          .s27-toggle-btn:hover {
            opacity: 1;
            transform: scale(1.04);
          }
        }
      `}</style>

      {/* Full-bleed Three.js Pop-Up Book Canvas Host (fresh canvas per mount) */}
      <div
        ref={canvasHostRef}
        className="absolute inset-0 h-full w-full"
        role="img"
        aria-label={`Interactive 3D pop-up storybook for ${year}`}
      />

      {/* Realistic pyrotechnic fireworks overlay canvas (fires ONCE on first open) */}
      <canvas
        ref={fwCanvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
      />

      {/* Fallback message only if WebGL fails */}
      {loadFailed && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-[var(--ny-title)]">
          WebGL is required to display the 3D pop-up book.
        </div>
      )}

      {/* Subtle clean sky fade while WebGL textures initialize */}
      {!ready && !loadFailed && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{ backgroundColor: "var(--ny-bg)" }}
        />
      )}

      {/* Floating extreme top-right monochrome theme toggle (standalone only) */}
      {shouldShowToggle && (
        <Button
          type="button"
          variant="unstyled"
          onClick={handleToggleTheme}
          aria-label={isDark ? "Switch to bright morning meadow mode" : "Switch to twilight sunrise mode"}
          style={{
            backgroundColor: "var(--ny-toggle-bg)",
            borderColor: "var(--ny-toggle-border)",
            color: "var(--ny-toggle-fg)",
          }}
          className="s27-toggle-btn fixed top-2.5 right-2.5 sm:top-3 sm:right-3 z-50 flex size-8 items-center justify-center rounded-full border backdrop-blur-md opacity-90 transition-[transform,opacity] duration-200 focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <span className="relative flex size-4 items-center justify-center">
            {isDark ? (
              <Sun className="size-3.5 text-white" strokeWidth={1.75} />
            ) : (
              <Moon className="size-3.5 text-zinc-900" strokeWidth={1.75} />
            )}
          </span>
        </Button>
      )}

      {/* Minimalist open-sky New Year title — ZERO top chrome, ZERO overlap on mountains! */}
      <div
        ref={titleWrapRef}
        style={{ opacity: 0, willChange: "transform, opacity" }}
        className="pointer-events-none absolute inset-x-0 top-[9%] sm:top-[10%] z-10 flex flex-col items-center justify-center px-5 text-center"
      >
        <h1
          style={{
            fontFamily: "'Instrument Serif', Georgia, serif",
            color: "var(--ny-title)",
          }}
          className="text-[76px] sm:text-[108px] md:text-[132px] font-normal leading-[1.02] tracking-[-0.03em]"
        >
          {year}
        </h1>
        <p
          ref={greetingRef}
          style={{
            opacity: 0,
            color: "var(--ny-sub)",
          }}
          className="mt-1 sm:mt-1.5 text-[15px] sm:text-[17px] font-normal leading-[24px] tracking-[-0.01em]"
        >
          {greeting}
        </p>
      </div>

      {/* ONLY Control: Persistent Drag-Only Slide Pill turning through all 3 spreads 1:1 */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[max(24px,env(safe-area-inset-bottom))] sm:bottom-[30px] z-20 flex flex-col items-center justify-center px-5">
        <div className="flex items-center justify-center gap-2.5">
        <div className="pointer-events-auto relative">
          <div
            ref={hintRingRef}
            aria-hidden="true"
            style={{ borderColor: "var(--ny-pill-border)", opacity: 0 }}
            className="pointer-events-none absolute inset-0 rounded-full border-2"
          />

          <div
            ref={trackRef}
            onClick={onTrackClick}
            style={{
              backgroundColor: "var(--ny-pill-bg)",
              borderColor: "var(--ny-pill-border)",
              boxShadow: "var(--ny-pill-shadow)",
              cursor: isDragging ? "grabbing" : "default",
            }}
            className="relative flex h-[54px] w-[276px] sm:w-[316px] max-w-[calc(100vw-88px)] items-center overflow-hidden rounded-full border backdrop-blur-[16px]"
          >
            {/* Luminous filled trail following thumb */}
            <div
              ref={trailRef}
              aria-hidden="true"
              style={{
                width: `${THUMB_SIZE + TRACK_PAD}px`,
                opacity: 0,
                backgroundColor: "var(--ny-trail)",
              }}
              className="pointer-events-none absolute top-[1px] bottom-[1px] left-[1px] z-[2] rounded-full"
            />

            {/* Specular idle sheen sweep */}
            <div
              ref={shimmerRef}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[3] overflow-hidden rounded-full"
            >
              <div
                className="s27-shimmer-bar absolute top-0 bottom-0 left-0 w-[68px]"
                style={{
                  background: isDark
                    ? "linear-gradient(90deg, transparent 0%, rgba(255,240,206,0.22) 50%, transparent 100%)"
                    : "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.85) 50%, transparent 100%)",
                }}
              />
            </div>

            {/* Revealed chapter label inside filled trail (clipped strictly behind white thumb) */}
            <div
              ref={trailLabelRef}
              aria-hidden="true"
              style={{
                color: "var(--ny-trail-label)",
                clipPath: "inset(0 100% 0 0)",
                opacity: 0,
              }}
              className="pointer-events-none absolute inset-0 z-[4] flex items-center pl-[18px] pr-[58px]"
            >
              <div className="relative h-[22px] w-full overflow-hidden text-[12.5px] sm:text-[13.5px] font-medium leading-[22px] tracking-[-0.015em]">
                {([CHAPTER_LABELS[0], CHAPTER_LABELS[1], CHAPTER_LABELS[2], `Happy ${year}!`] as const).map(
                  (txt, idx) => {
                    const offsetY = idx === trailStage ? 0 : idx < trailStage ? -18 : 18
                    return (
                      <span
                        key={txt}
                        style={{
                          opacity: idx === trailStage ? 1 : 0,
                          transform: `translate3d(0, ${offsetY}px, 0)`,
                        }}
                        className="absolute inset-y-0 left-0 flex items-center whitespace-nowrap transition-[transform,opacity] duration-[250ms] ease-[cubic-bezier(0.23,1,0.32,1)]"
                      >
                        {txt}
                      </span>
                    )
                  },
                )}
              </div>
            </div>

            {/* Idle prompt label (wiped away cleanly ahead of white thumb) */}
            <div
              ref={labelWrapRef}
              style={{
                color: "var(--ny-pill-label)",
                paddingLeft: `${THUMB_SIZE + TRACK_PAD + 10}px`,
                paddingRight: "20px",
              }}
              className="pointer-events-none absolute inset-0 z-[4] flex items-center justify-center"
            >
              <span className="text-[13.5px] sm:text-[14px] font-medium leading-[22px] tracking-[-0.01em] whitespace-nowrap">
                {label}
              </span>
            </div>

            <Button
              ref={thumbRef}
              type="button"
              variant="unstyled"
              role="slider"
              aria-label={label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={ariaProgress}
              aria-valuetext={
                ariaProgress >= 100
                  ? `Book opened to ${year}`
                  : `Drag right to open the ${year} pop-up book (${ariaProgress}%)`
              }
              onPointerDown={onThumbPointerDown}
              onPointerMove={onThumbPointerMove}
              onPointerUp={onThumbPointerUp}
              onPointerCancel={onThumbPointerCancel}
              onKeyDown={onThumbKeyDown}
              style={{
                left: `${TRACK_PAD}px`,
                width: `${THUMB_SIZE}px`,
                height: `${THUMB_SIZE}px`,
                backgroundColor: "var(--ny-thumb-bg)",
                color: "var(--ny-thumb-fg)",
                boxShadow: "var(--ny-thumb-shadow)",
                cursor: isDragging ? "grabbing" : "grab",
                touchAction: "none",
              }}
              className="s27-thumb-btn relative z-10 flex shrink-0 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-white/60 will-change-transform"
            >
              {/* Detent pulse ring fired when snapping across spread milestones */}
              <span
                ref={detentRingRef}
                aria-hidden="true"
                style={{ borderColor: "var(--ny-thumb-bg)", opacity: 0 }}
                className="pointer-events-none absolute inset-0 rounded-full border-2"
              />
              {/* Precision SVG circular progress ring synced 1:1 with drag */}
              <svg
                aria-hidden="true"
                viewBox="0 0 44 44"
                className="pointer-events-none absolute inset-0 size-full -rotate-90"
              >
                <circle
                  cx="22"
                  cy="22"
                  r={THUMB_RING_R}
                  fill="none"
                  stroke="var(--ny-ring-track)"
                  strokeWidth="1.75"
                />
                <circle
                  ref={ringProgRef}
                  cx="22"
                  cy="22"
                  r={THUMB_RING_R}
                  fill="none"
                  stroke="var(--ny-ring-fill)"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeDasharray={THUMB_RING_CIRC.toFixed(2)}
                  strokeDashoffset={THUMB_RING_CIRC.toFixed(2)}
                />
              </svg>
              {/* Arrow glides gently at idle, morphs smoothly to Check at 100% */}
              <span
                ref={arrowRef}
                className={cn(
                  "pointer-events-none absolute inset-0 flex items-center justify-center",
                  !isDragging && !isOpen && "s27-arrow-idle",
                )}
              >
                <ArrowRight className="size-[17px]" strokeWidth={2} />
              </span>
              <span
                ref={checkRef}
                style={{ opacity: 0, transform: "scale(0.95)" }}
                className="pointer-events-none absolute inset-0 flex items-center justify-center"
              >
                <Check className="size-[17px]" strokeWidth={2.25} />
              </span>
            </Button>
          </div>
        </div>

        {isOpen && (
          <Button
            type="button"
            variant="unstyled"
            onClick={handleReset}
            aria-label="Close pop-up book"
            style={{
              backgroundColor: "var(--ny-pill-bg)",
              borderColor: "var(--ny-pill-border)",
              color: "var(--ny-pill-label)",
              boxShadow: "var(--ny-pill-shadow)",
            }}
            className="s27-reset-btn pointer-events-auto flex size-10 shrink-0 items-center justify-center rounded-full border backdrop-blur-[14px] transition-[transform] duration-200 focus-visible:ring-2 focus-visible:ring-white/50"
          >
            <RotateCcw className="size-4" strokeWidth={1.85} />
          </Button>
        )}
        </div>
      </div>
    </div>
  )
}

export default SlideInto2027
