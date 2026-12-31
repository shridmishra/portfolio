"use client"

import * as React from "react"
import { useState, useEffect, useRef, useCallback } from "react"
import * as THREE from "three"
import { motion, AnimatePresence, useReducedMotion } from "motion/react"
import { Sun, Moon, RotateCcw } from "lucide-react"

import { cn } from "@/src/lib/utils"
import { Button } from "@/src/components/ui/button"

/* ─────────────────────────────────────────────────────────────────────────
 * Types & Scoped Design Tokens
 * Pure Three.js r188 + GLSL liquid water & cobalt heart-drop shader scene.
 * Zero globals.css dependency, zero dark: Tailwind classes.
 * ───────────────────────────────────────────────────────────────────────── */

export interface ThankYou1000Props {
  className?: string
  theme?: "light" | "dark"
  initialTheme?: "light" | "dark"
  onThemeChange?: (theme: "light" | "dark") => void
  embedded?: boolean
  hideThemeToggle?: boolean
  /** Skip falling drops and continuously loop only the ink-pulling return animation */
  pullOnly?: boolean
  /** Select pulling visual variation (1: Braided Venom canopy, 2: Gossamer spider-symbiote) */
  pullVariant?: 1 | 2
  /** Compact height for stacked comparison previews */
  compact?: boolean
  /** Minimal left-aligned Newsreader greeting rendered as rippling water */
  greeting?: string
  /** Monumental Geist numeral starting muted gray and filling with water + hearts */
  milestoneNumber?: string
}

const FONT_LINK_ID = "ty1k-google-fonts"
const FONT_HREF =
  "https://fonts.googleapis.com/css2?family=Geist:wght@500;600;700;800&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;1,6..72,400;1,6..72,500&display=swap"

const MAX_FALLING = 24
const MAX_SPLASH = 18
const MAX_PENDANTS = 4

const LIGHT_TOKENS: React.CSSProperties = {
  "--ty-bg": "#FAFAFC",
  "--ty-fg": "#171B24",
  "--ty-toggle-bg": "rgba(255, 255, 255, 0.88)",
  "--ty-toggle-border": "rgba(18, 22, 34, 0.11)",
  "--ty-toggle-fg": "#171B24",
} as React.CSSProperties

const DARK_TOKENS: React.CSSProperties = {
  "--ty-bg": "#07090F",
  "--ty-fg": "#EEF1F7",
  "--ty-toggle-bg": "rgba(13, 17, 28, 0.86)",
  "--ty-toggle-border": "rgba(255, 255, 255, 0.14)",
  "--ty-toggle-fg": "#F2F5FA",
} as React.CSSProperties

function ensureFonts() {
  if (typeof document === "undefined") return
  if (document.getElementById(FONT_LINK_ID)) return
  const link = document.createElement("link")
  link.id = FONT_LINK_ID
  link.rel = "stylesheet"
  link.href = FONT_HREF
  document.head.appendChild(link)
}

/* ─────────────────────────────────────────────────────────────────────────
 * 2D Euclidean Distance Transform + Smooth Gaussian Field Blur
 * ───────────────────────────────────────────────────────────────────────── */

function edt1d(
  f: Float32Array,
  n: number,
  d: Float32Array,
  v: Int32Array,
  z: Float32Array,
) {
  let k = 0
  v[0] = 0
  z[0] = -1e20
  z[1] = 1e20
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = 1e20
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    const dx = q - v[k]
    d[q] = dx * dx + f[v[k]]
  }
}

function edt2d(binaryMask: Uint8Array, w: number, h: number): Float32Array {
  const INF = 1e10
  const grid = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) grid[i] = binaryMask[i] ? 0 : INF
  const maxDim = Math.max(w, h)
  const f = new Float32Array(maxDim)
  const d = new Float32Array(maxDim)
  const v = new Int32Array(maxDim)
  const z = new Float32Array(maxDim + 1)
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = grid[y * w + x]
    edt1d(f, h, d, v, z)
    for (let y = 0; y < h; y++) grid[y * w + x] = d[y]
  }
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) f[x] = grid[row + x]
    edt1d(f, w, d, v, z)
    for (let x = 0; x < w; x++) grid[row + x] = Math.sqrt(d[x])
  }
  return grid
}

function separableBoxBlur(
  src: Float32Array,
  tmp: Float32Array,
  dst: Float32Array,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.max(1, Math.round(radius))
  const inv = 1 / (r * 2 + 1)
  for (let y = 0; y < height; y++) {
    const row = y * width
    let sum = 0
    for (let k = -r; k <= r; k++) {
      sum += src[row + (k < 0 ? 0 : k >= width ? width - 1 : k)]
    }
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum * inv
      const addIdx = x + r + 1
      const subIdx = x - r
      sum += src[row + (addIdx >= width ? width - 1 : addIdx)]
      sum -= src[row + (subIdx < 0 ? 0 : subIdx)]
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0
    for (let k = -r; k <= r; k++) {
      sum += tmp[(k < 0 ? 0 : k >= height ? height - 1 : k) * width + x]
    }
    for (let y = 0; y < height; y++) {
      dst[y * width + x] = sum * inv
      const addIdx = y + r + 1
      const subIdx = y - r
      sum += tmp[(addIdx >= height ? height - 1 : addIdx) * width + x]
      sum -= tmp[(subIdx < 0 ? 0 : subIdx) * width + x]
    }
  }
}

function gaussian3Pass(
  src: Float32Array,
  tmp: Float32Array,
  out: Float32Array,
  w: number,
  h: number,
  radius: number,
) {
  const mid = new Float32Array(src.length)
  separableBoxBlur(src, tmp, out, w, h, radius)
  separableBoxBlur(out, tmp, mid, w, h, radius)
  separableBoxBlur(mid, tmp, out, w, h, radius)
}

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/* ─────────────────────────────────────────────────────────────────────────
 * Offscreen Scene Field Generator (Geist "1000" + Watery Newsreader "thank you")
 * ───────────────────────────────────────────────────────────────────────── */

interface DripAnchor {
  u: number
  v: number
  stemR: number
  entryU: number
  entryV: number
  channelU: Float32Array // 24 interior U samples descending from entryV -> numBotV
}

interface ReturnAnchor {
  dstU: number
  dstV: number
  srcU: number
  srcV: number
  digitSrcU: number
  digitSrcV: number
}

interface SceneFields {
  fieldW: number
  fieldH: number
  numBytes: Uint8Array    // RGBA8: r=alpha, g=innerDepth, b=outerDist, a=domeBlur
  greetBytes: Uint8Array  // RGBA8: r=blobField, g=wideDome, b=shadowBlur, a=sharpAlpha
  hitMask: Uint8Array     // 1 inside Geist "1000" or watery "thank you"
  numHitMask: Uint8Array  // 1 strictly inside Geist "1000"
  numMinU: number
  numMaxU: number
  numBotV: number
  numTopV: number
  greetMinU: number
  greetMaxU: number
  greetBotV: number
  greetTopV: number
  digitCenters: Array<{ minU: number; maxU: number; centerU: number }>
  dripAnchors: DripAnchor[]
  returnAnchors: ReturnAnchor[]
  greetBotAnchors: Array<{ u: number; v: number }>
  greetTopAnchors: Array<{ u: number; v: number }>
  numRimAnchors: Array<{ u: number; v: number }>
  heartData: Float32Array // 8 floats: [u, v, sizeUv, tilt, depth, threshold, seed, tint]
  heartCount: number
  uniformSizeUv: number
}

function buildSceneFields(
  greeting: string,
  milestoneNumber: string,
  viewW: number,
  viewH: number,
  embedded: boolean,
): SceneFields {
  const aspect = viewW / Math.max(1, viewH)
  const fieldW = Math.min(1024, Math.max(512, Math.round(viewW * 0.68)))
  const fieldH = Math.min(1600, Math.max(288, Math.round(fieldW / Math.max(0.32, aspect))))
  const count = fieldW * fieldH

  const displayGreeting = greeting.trim() || "thank you"
  const displayNumber = milestoneNumber.trim() || "1000"

  const geistStack = '"Geist", "Inter", "Helvetica Neue", Arial, sans-serif'
  const newsreaderStack = '"Newsreader", "EB Garamond", Georgia, serif'

  // ── 1. Geist Bold "1000" Basin Mask & Exact SDF Cavity ──
  const numCanvas = document.createElement("canvas")
  numCanvas.width = fieldW
  numCanvas.height = fieldH
  const nCtx = numCanvas.getContext("2d", { willReadFrequently: true })!
  nCtx.clearRect(0, 0, fieldW, fieldH)

  const targetNumW = fieldW * (aspect < 0.9 ? 0.94 : 0.88)
  const targetNumH = fieldH * (embedded ? 0.56 : 0.52)

  const probeN = 260
  nCtx.font = `700 ${probeN}px ${geistStack}`
  const numTracking = -0.052
  const measureNum = (txt: string, sz: number) => {
    const sp = sz * numTracking
    let total = 0
    const widths: number[] = []
    for (let i = 0; i < txt.length; i++) {
      const w = nCtx.measureText(txt[i]).width
      widths.push(w)
      total += w
      if (i < txt.length - 1) total += sp
    }
    return { total, widths, sp }
  }

  const pn = measureNum(displayNumber, probeN)
  const pmN = nCtx.measureText(displayNumber)
  const pAsc = pmN.actualBoundingBoxAscent || probeN * 0.72
  const pDesc = pmN.actualBoundingBoxDescent || probeN * 0.02
  const pH = Math.max(1, pAsc + pDesc)

  const numPx = Math.max(
    48,
    Math.floor(probeN * Math.min(targetNumW / Math.max(1, pn.total), targetNumH / pH)),
  )

  nCtx.font = `700 ${numPx}px ${geistStack}`
  nCtx.textBaseline = "alphabetic"
  nCtx.fillStyle = "#FFFFFF"
  // Subtle rounded join softens sharp geometric corners just enough for plump water meniscus curves
  nCtx.strokeStyle = "#FFFFFF"
  nCtx.lineJoin = "round"
  nCtx.lineCap = "round"
  nCtx.lineWidth = Math.max(1.5, numPx * 0.018)

  const fn = measureNum(displayNumber, numPx)
  const fmN = nCtx.measureText(displayNumber)
  const nAsc = fmN.actualBoundingBoxAscent || numPx * 0.72
  const nDesc = fmN.actualBoundingBoxDescent || numPx * 0.02
  const nInkH = nAsc + nDesc
  const startNX = (fieldW - fn.total) * 0.5
  const centerRatioY = embedded ? 0.60 : 0.585
  const baseNY = fieldH * centerRatioY + (nInkH * 0.5 - nDesc)

  const digitCenters: Array<{ minU: number; maxU: number; centerU: number }> = []
  let cx = startNX
  for (let i = 0; i < displayNumber.length; i++) {
    const ch = displayNumber[i]
    nCtx.strokeText(ch, cx, baseNY)
    nCtx.fillText(ch, cx, baseNY)
    digitCenters.push({
      minU: cx / fieldW,
      maxU: (cx + fn.widths[i]) / fieldW,
      centerU: (cx + fn.widths[i] * 0.5) / fieldW,
    })
    cx += fn.widths[i] + fn.sp
  }

  const nData = nCtx.getImageData(0, 0, fieldW, fieldH).data
  const nAlpha = new Float32Array(count)
  const nInside = new Uint8Array(count)
  const nOutside = new Uint8Array(count)
  let minGX = fieldW
  let maxGX = 0
  let minGY = fieldH
  let maxGY = 0

  for (let y = 0; y < fieldH; y++) {
    for (let x = 0; x < fieldW; x++) {
      const i = y * fieldW + x
      const a = nData[i * 4 + 3] / 255
      nAlpha[i] = a
      if (a >= 0.48) {
        nInside[i] = 1
        if (x < minGX) minGX = x
        if (x > maxGX) maxGX = x
        if (y < minGY) minGY = y
        if (y > maxGY) maxGY = y
      } else {
        nOutside[i] = 1
      }
    }
  }

  const distOut = edt2d(nInside, fieldW, fieldH)
  const distIn = edt2d(nOutside, fieldW, fieldH)
  let maxIn = 1
  for (let i = 0; i < count; i++) {
    if (nInside[i] && distIn[i] > maxIn) maxIn = distIn[i]
  }
  const outerMax = Math.max(22, numPx * 0.25)
  const tmp = new Float32Array(count)
  const nDome = new Float32Array(count)
  gaussian3Pass(nAlpha, tmp, nDome, fieldW, fieldH, Math.max(2, Math.round(numPx * 0.03)))

  // ── 2. Watery Newsreader Italic "thank you" — LEFT-ALIGNED to the '1' of "1000"! ──
  const gCanvas = document.createElement("canvas")
  gCanvas.width = fieldW
  gCanvas.height = fieldH
  const gCtx = gCanvas.getContext("2d", { willReadFrequently: true })!
  gCtx.clearRect(0, 0, fieldW, fieldH)

  const probeG = 140
  gCtx.font = `italic 400 ${probeG}px ${newsreaderStack}`
  const pmG = gCtx.measureText(displayGreeting)
  const gTargetW = (maxGX - minGX) * (aspect < 0.9 ? 0.58 : 0.42)
  const gTargetH = fieldH * (embedded ? 0.090 : aspect < 0.9 ? 0.074 : 0.088)
  const gPx = Math.max(
    18,
    Math.min(
      fieldH * 0.105,
      probeG * Math.min(gTargetW / Math.max(1, pmG.width), gTargetH / (probeG * 0.85)),
    ),
  )

  gCtx.font = `italic 400 ${gPx}px ${newsreaderStack}`
  gCtx.textBaseline = "alphabetic"
  gCtx.fillStyle = "#FFFFFF"
  // Delicate rounded thickening keeps Newsreader hairlines poised while giving liquid volume
  gCtx.strokeStyle = "#FFFFFF"
  gCtx.lineJoin = "round"
  gCtx.lineCap = "round"
  gCtx.lineWidth = Math.max(1.0, gPx * 0.020)

  const gm = gCtx.measureText(displayGreeting)
  const leftLead = gm.actualBoundingBoxLeft || 0
  // Keep "thank you" tight, natural, and left-aligned flush with the left edge of "1"
  const gStartX = minGX + leftLead + 1
  const gBaseY = Math.max(gPx * 1.2, minGY - fieldH * (aspect < 0.9 ? 0.145 : 0.165))

  // Measure per-letter x spans with natural kerning (no wide letter spacing)
  const charSpans: Array<{ ch: string; x0: number; x1: number }> = []
  let gx = gStartX
  for (let i = 0; i < displayGreeting.length; i++) {
    const ch = displayGreeting[i]
    const w = gCtx.measureText(ch).width
    charSpans.push({ ch, x0: gx, x1: gx + w })
    gx += w
  }

  gCtx.strokeText(displayGreeting, gStartX, gBaseY)
  gCtx.fillText(displayGreeting, gStartX, gBaseY)

  const gRaw = gCtx.getImageData(0, 0, fieldW, fieldH).data
  const gAlpha = new Float32Array(count)
  let gMinX = fieldW
  let gMaxX = 0
  let gMinY = fieldH
  let gMaxY = 0
  for (let y = 0; y < fieldH; y++) {
    for (let x = 0; x < fieldW; x++) {
      const i = y * fieldW + x
      const a = gRaw[i * 4 + 3] / 255
      gAlpha[i] = a
      if (a > 0.35) {
        if (x < gMinX) gMinX = x
        if (x > gMaxX) gMaxX = x
        if (y < gMinY) gMinY = y
        if (y > gMaxY) gMaxY = y
      }
    }
  }
  const greetMinU = gMinX < gMaxX ? gMinX / fieldW : 0.1
  const greetMaxU = gMinX < gMaxX ? gMaxX / fieldW : 0.5
  const greetTopV = gMinY < gMaxY ? 1 - gMinY / fieldH : 0.8
  const greetBotV = gMinY < gMaxY ? 1 - gMaxY / fieldH : 0.65

  const gBlob = new Float32Array(count)
  const gDome = new Float32Array(count)
  const gShadow = new Float32Array(count)
  gaussian3Pass(gAlpha, tmp, gBlob, fieldW, fieldH, Math.max(1, Math.round(gPx * 0.015)))
  gaussian3Pass(gAlpha, tmp, gDome, fieldW, fieldH, Math.max(3, Math.round(gPx * 0.062)))
  gaussian3Pass(gAlpha, tmp, gShadow, fieldW, fieldH, Math.max(4, Math.round(gPx * 0.095)))

  // Find lowest ink tip per target drip character ('y', 'h'/'k', 'o'/'u') for exact capillary drop attachment
  const findTip = (xStart: number, xEnd: number): DripAnchor | null => {
    const x0 = Math.max(0, Math.floor(xStart))
    const x1 = Math.min(fieldW - 1, Math.ceil(xEnd))
    const y0 = Math.max(0, Math.floor(gBaseY - gPx * 0.5))
    const y1 = Math.min(fieldH - 1, Math.ceil(gBaseY + gPx * 0.72))
    let lowestY = -1
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (gAlpha[y * fieldW + x] > 0.45 && y > lowestY) lowestY = y
      }
    }
    if (lowestY < 0) return null
    let sx = 0
    let sc = 0
    const band = Math.max(2, gPx * 0.04)
    for (let y = Math.max(y0, Math.floor(lowestY - band)); y <= lowestY; y++) {
      for (let x = x0; x <= x1; x++) {
        if (gAlpha[y * fieldW + x] > 0.48) {
          sx += x
          sc++
        }
      }
    }
    if (sc === 0) return null
    return {
      u: sx / sc / fieldW,
      // Tuck slightly inside the actual stroke curve so zero dangling stem sticks out!
      v: 1 - (lowestY - gPx * 0.015) / fieldH,
      stemR: Math.max(0.0018, Math.min(0.0042, (gPx * 0.022) / fieldH)),
      entryU: sx / sc / fieldW,
      entryV: 1 - minGY / fieldH,
      channelU: new Float32Array(24),
    }
  }

  // Compute exact guaranteed solid top-rim entry point & descending interior stroke channel inside "1000"!
  const traceEntryAndChannel = (anc: DripAnchor, targetDigitIdx: number) => {
    const col = digitCenters[Math.min(Math.max(0, targetDigitIdx), digitCenters.length - 1)]
    const preferredX = col ? Math.round(col.centerU * fieldW) : Math.round(anc.u * fieldW)
    const searchLo = col ? Math.max(minGX, Math.floor(col.minU * fieldW)) : minGX
    const searchHi = col ? Math.min(maxGX, Math.ceil(col.maxU * fieldW)) : maxGX
    let entryX = preferredX
    let entryY = minGY

    // Find solid top-rim entrance squarely inside THIS anchor's target digit (0='1', 1='0', 2='0', 3='0')
    let found = false
    const maxSearch = Math.max(8, searchHi - searchLo)
    for (let dist = 0; dist <= maxSearch && !found; dist++) {
      const tries = dist === 0 ? [preferredX] : [preferredX - dist, preferredX + dist]
      for (const tx of tries) {
        if (tx < searchLo || tx > searchHi) continue
        for (let y = minGY; y <= Math.min(maxGY, minGY + Math.round(fieldH * 0.18)); y++) {
          const i = y * fieldW + tx
          if (nAlpha[i] > 0.85 && distIn[i] > Math.max(2.0, maxIn * 0.22)) {
            entryX = tx
            entryY = y
            found = true
            break
          }
        }
        if (found) break
      }
    }

    const ch = new Float32Array(24)
    let curX = entryX
    const ySpan = Math.max(1, maxGY - entryY)
    const stepWin = Math.max(4, Math.round(maxIn * 0.9))
    for (let k = 0; k < 24; k++) {
      const targetY = Math.round(entryY + (k / 23) * ySpan)
      let bestX = curX
      let bestScore = -1e9
      const x0 = Math.max(searchLo, curX - stepWin)
      const x1 = Math.min(searchHi, curX + stepWin)
      for (let x = x0; x <= x1; x++) {
        const idx = targetY * fieldW + x
        if (nAlpha[idx] < 0.72) continue
        const sc = distIn[idx] - Math.abs(x - curX) * 0.18
        if (sc > bestScore) {
          bestScore = sc
          bestX = x
        }
      }
      curX = bestX
      ch[k] = curX / fieldW
    }

    anc.entryU = entryX / fieldW
    anc.entryV = 1 - entryY / fieldH
    anc.channelU = ch
  }

  // Lock ALL 4 calm drip anchors ('h' right-leg, 'n', 'y', 'u') strictly to dead-vertical
  // ink columns with FULL heart-width clearance inside solid strokes of "1000" (no clipped half-hearts!).
  const lastU = [...charSpans].reverse().find((c) => c.ch.toLowerCase() === "u")
  const pickChars = [
    charSpans.find((c) => c.ch.toLowerCase() === "h") ?? charSpans[1] ?? charSpans[0],
    charSpans.find((c) => c.ch.toLowerCase() === "n") ?? charSpans[2],
    charSpans.find((c) => c.ch.toLowerCase() === "y") ?? charSpans[5],
    lastU ?? charSpans[charSpans.length - 1],
  ]
  const dripAnchors: DripAnchor[] = []
  const heartClearPx = Math.max(4, maxIn * 0.56)
  for (let idx = 0; idx < pickChars.length; idx++) {
    const sp = pickChars[idx]
    if (!sp) continue
    const tip = findTip(sp.x0 - gPx * 0.04, sp.x1 + gPx * 0.04)
    if (tip) {
      // On 'h' (idx === 0), strictly search its RIGHT leg/hand so it falls dead-center down "1"'s trunk!
      const spanW = sp.x1 - sp.x0
      const x0 = Math.max(
        minGX + 2,
        Math.floor(idx === 0 ? sp.x0 + spanW * 0.48 : sp.x0 - gPx * 0.02),
      )
      const x1 = Math.min(maxGX - 2, Math.ceil(sp.x1 + gPx * 0.02))
      let bestX = Math.round(tip.u * fieldW)
      let bestScore = -1
      // Determine this letter's true lowest ink pixel so we NEVER pick an upper bowl/arch/crossbar!
      const letterLowScan = Math.ceil(gBaseY + gPx * 0.72)
      let letterMinLowY = -1
      for (let tx = x0; tx <= x1; tx++) {
        for (let y = letterLowScan; y >= Math.floor(gBaseY - gPx * 0.20); y--) {
          if (y >= 0 && y < fieldH && gAlpha[y * fieldW + tx] > 0.48) {
            if (y > letterMinLowY) letterMinLowY = y
            break
          }
        }
      }
      // Require candidate column's lowest ink to sit near the letter's real BOTTOM edge (baseline / descender)
      const bottomCutoff = letterMinLowY >= 0 ? letterMinLowY - gPx * 0.16 : gBaseY - gPx * 0.04

      for (let tx = x0; tx <= x1; tx++) {
        let strokeLowY = -1
        for (let y = letterLowScan; y >= Math.floor(gBaseY - gPx * 0.20); y--) {
          if (y >= 0 && y < fieldH && gAlpha[y * fieldW + tx] > 0.48) {
            strokeLowY = y
            break
          }
        }
        // STRICTLY reject columns whose lowest ink is up on the top/middle of the letter!
        if (strokeLowY < bottomCutoff) continue

        let clearHits = 0
        let solidHits = 0
        for (let y = minGY; y <= maxGY; y += 2) {
          const i = y * fieldW + tx
          if (nAlpha[i] > 0.80) {
            solidHits++
            if (distIn[i] >= heartClearPx) clearHits += 2
          }
        }
        const tallEnough = solidHits > (maxGY - minGY) * 0.28
        const tipBonus = (strokeLowY - bottomCutoff) * 0.8
        const sc = clearHits + solidHits + tipBonus + (tallEnough ? 48 : 0)
        if (sc > bestScore) {
          bestScore = sc
          bestX = tx
        }
      }
      tip.u = bestX / fieldW
      // Exact lowest ink pixel directly at THIS vertical column — anchored cleanly AT the bottom edge!
      let colLowY = -1
      for (let y = letterLowScan; y >= Math.floor(gBaseY - gPx * 0.20); y--) {
        if (y >= 0 && y < fieldH && gAlpha[y * fieldW + bestX] > 0.48) {
          colLowY = y
          break
        }
      }
      // Shift slightly downward (+canvas Y) so hearts form cleanly UNDERNEATH the letter, never on top!
      if (colLowY >= 0) {
        tip.v = 1 - (colLowY + gPx * 0.025) / fieldH
      } else if (letterMinLowY >= 0) {
        tip.v = 1 - (letterMinLowY + gPx * 0.025) / fieldH
      }

      traceEntryAndChannel(tip, idx)
      // Strict vertical dead-drop entry directly below tip.u (0px horizontal jump!)
      const tx = Math.max(0, Math.min(fieldW - 1, Math.round(tip.u * fieldW)))
      let hitY = minGY
      let foundSolid = false
      let colSolid = 0
      for (let y = minGY; y <= maxGY; y++) {
        if (nAlpha[y * fieldW + tx] > 0.72) {
          if (!foundSolid) {
            hitY = y
            foundSolid = true
          }
          colSolid++
        }
      }
      if (foundSolid && colSolid > (maxGY - minGY) * 0.22) {
        tip.entryU = tip.u
        tip.entryV = 1 - hitY / fieldH
        dripAnchors.push(tip)
      } else {
        // Fallback: skip thin outer beak/edge so no half-cut hearts drop!
        dripAnchors.push({ ...tip, entryU: tip.u, entryV: -1 })
      }
    }
  }
  while (dripAnchors.length < MAX_PENDANTS) {
    const idx = dripAnchors.length
    const uFallback = (minGX + (maxGX - minGX) * (0.06 + idx * 0.11)) / fieldW
    const fb: DripAnchor = {
      u: uFallback,
      v: 1 - gBaseY / fieldH,
      stemR: 0.003,
      entryU: uFallback,
      entryV: 1 - minGY / fieldH,
      channelU: new Float32Array(24).fill(uFallback),
    }
    traceEntryAndChannel(fb, idx)
    dripAnchors.push(fb)
  }

  // Build 4 independent return-column anchors strictly on 't', 'h', 'y', 'u'
  // paired with the nearest solid wet upper rim pixel inside "1000" (ZERO floating bases!).
  const retChars = [
    charSpans.find((c) => c.ch.toLowerCase() === "t") ?? charSpans[0],
    charSpans.find((c) => c.ch.toLowerCase() === "h") ?? charSpans[1] ?? charSpans[0],
    charSpans.find((c) => c.ch.toLowerCase() === "y") ?? charSpans[Math.min(5, charSpans.length - 1)],
    lastU ?? charSpans[charSpans.length - 1],
  ]
  const returnAnchors: ReturnAnchor[] = []
  for (let rIdx = 0; rIdx < 4; rIdx++) {
    const sp = retChars[rIdx]
    const spanW = sp ? sp.x1 - sp.x0 : gPx * 0.4
    const scanStart = Math.max(0, Math.floor((sp ? sp.x0 : minGX) + (rIdx === 1 ? spanW * 0.48 : spanW * 0.08)))
    const scanEnd = Math.min(fieldW - 1, Math.ceil((sp ? sp.x1 : minGX + 20) - spanW * 0.06))
    const letterLowScan = Math.ceil(gBaseY + gPx * 0.72)
    let bestX = Math.round((scanStart + scanEnd) * 0.5)
    let bestLowY = -1
    for (let tx = scanStart; tx <= scanEnd; tx++) {
      for (let y = letterLowScan; y >= Math.floor(gBaseY - gPx * 0.25); y--) {
        if (y >= 0 && y < fieldH && gAlpha[y * fieldW + tx] > 0.48) {
          if (y > bestLowY) {
            bestLowY = y
            bestX = tx
          }
          break
        }
      }
    }
    const dstU = bestX / fieldW
    // Tuck slightly inside actual letter ink so column kisses seamlessly with zero white gap
    const dstV = bestLowY >= 0 ? 1 - (bestLowY - gPx * 0.04) / fieldH : 1 - gBaseY / fieldH

    // Search horizontally from bestX for nearest tall solid "1000" top rim directly below
    // (skip thin horizontal beak of "1" so columns never float above empty space!)
    let srcX = bestX
    let srcY = minGY + 8
    let foundSolid = false
    const maxShift = Math.round(fieldW * 0.22)
    const minStemHeight = (maxGY - minGY) * 0.34
    const maxRimY = minGY + (maxGY - minGY) * 0.28
    for (let dx = 0; dx <= maxShift && !foundSolid; dx++) {
      const tries = dx === 0 ? [bestX] : [bestX + dx, bestX - dx]
      for (const tx of tries) {
        if (tx < minGX + 2 || tx > maxGX - 2) continue
        let firstSolidY = -1
        let colCount = 0
        for (let y = minGY; y <= maxGY; y++) {
          if (nAlpha[y * fieldW + tx] > 0.72) {
            if (firstSolidY < 0) firstSolidY = y
            colCount++
          }
        }
        if (firstSolidY >= 0 && firstSolidY <= maxRimY && colCount > minStemHeight) {
          srcX = tx
          srcY = Math.min(maxGY - 2, firstSolidY + 2)
          foundSolid = true
          break
        }
      }
    }
    if (!foundSolid) {
      // Fallback: strict tall-stem pass relaxing rim depth
      for (let dx = 0; dx <= maxShift && !foundSolid; dx++) {
        const tries = dx === 0 ? [bestX] : [bestX + dx, bestX - dx]
        for (const tx of tries) {
          if (tx < minGX + 2 || tx > maxGX - 2) continue
          let firstSolidY = -1
          let colCount = 0
          for (let y = minGY; y <= maxGY; y++) {
            if (nAlpha[y * fieldW + tx] > 0.72) {
              if (firstSolidY < 0) firstSolidY = y
              colCount++
            }
          }
          if (firstSolidY >= 0 && colCount > (maxGY - minGY) * 0.22) {
            srcX = tx
            srcY = Math.min(maxGY - 2, firstSolidY + 8)
            foundSolid = true
            break
          }
        }
      }
    }
    // Also compute digit-aligned upper rim source (1, 0₁, 0₂, 0₃) for sweeping parallel ribbons (Variant 3)
    const dCol = digitCenters[Math.min(rIdx, Math.max(0, digitCenters.length - 1))]
    let dSrcX = dCol ? Math.round(dCol.centerU * fieldW) : srcX
    let dSrcY = minGY + 8
    if (dCol) {
      const sLo = Math.max(minGX + 1, Math.floor(dCol.minU * fieldW))
      const sHi = Math.min(maxGX - 1, Math.ceil(dCol.maxU * fieldW))
      const prefX = Math.round(dCol.centerU * fieldW)
      let foundD = false
      for (let off = 0; off <= Math.round((sHi - sLo) * 0.5) && !foundD; off++) {
        const cands = off === 0 ? [prefX] : [prefX + off, prefX - off]
        for (const tx of cands) {
          if (tx < sLo || tx > sHi) continue
          let fY = -1
          let cnt = 0
          for (let y = minGY; y <= maxGY; y++) {
            if (nAlpha[y * fieldW + tx] > 0.72) {
              if (fY < 0) fY = y
              cnt++
            }
          }
          if (fY >= 0 && fY <= maxRimY && cnt > minStemHeight) {
            dSrcX = tx
            dSrcY = Math.min(maxGY - 2, fY + 8)
            foundD = true
            break
          }
        }
      }
      if (!foundD) {
        for (let off = 0; off <= Math.round((sHi - sLo) * 0.5) && !foundD; off++) {
          const cands = off === 0 ? [prefX] : [prefX + off, prefX - off]
          for (const tx of cands) {
            if (tx < sLo || tx > sHi) continue
            let fY = -1
            let cnt = 0
            for (let y = minGY; y <= maxGY; y++) {
              if (nAlpha[y * fieldW + tx] > 0.72) {
                if (fY < 0) fY = y
                cnt++
              }
            }
            if (fY >= 0 && cnt > (maxGY - minGY) * 0.14) {
              dSrcX = tx
              dSrcY = Math.min(maxGY - 2, fY + 8)
              foundD = true
              break
            }
          }
        }
      }
    }
    returnAnchors.push({
      dstU,
      dstV: bestLowY >= 0 ? 1 - (bestLowY - gPx * 0.06) / fieldH : 1 - gBaseY / fieldH,
      srcU: srcX / fieldW,
      srcV: 1 - srcY / fieldH,
      digitSrcU: dSrcX / fieldW,
      digitSrcV: 1 - dSrcY / fieldH,
    })
  }

  // Build 8 EXACT ink anchors covering ALL letters of "thank you" (bottom + crown tops)
  // so Venom tendrils erupt from & lock seamlessly into EVERY single letter (zero floating gaps!).
  const nonSpaceChars = charSpans.filter((c) => c.ch.trim().length > 0 && c.x1 > c.x0 + 1)
  const greetBotAnchors: Array<{ u: number; v: number }> = []
  const greetTopAnchors: Array<{ u: number; v: number }> = []
  for (let gi = 0; gi < 8; gi++) {
    const sp = nonSpaceChars.length > 0
      ? nonSpaceChars[Math.min(nonSpaceChars.length - 1, Math.round((gi / 7) * (nonSpaceChars.length - 1)))]
      : null
    const x0 = sp ? Math.max(0, Math.floor(sp.x0 + (sp.x1 - sp.x0) * 0.14)) : Math.round(gMinX + (gMaxX - gMinX) * (gi / 7))
    const x1 = sp ? Math.min(fieldW - 1, Math.ceil(sp.x1 - (sp.x1 - sp.x0) * 0.14)) : x0
    const yTopScan = Math.max(0, Math.floor(gMinY - 2))
    const yBotScan = Math.min(fieldH - 1, Math.ceil(gMaxY + 2))
    let botX = Math.round((x0 + x1) * 0.5)
    let botY = -1
    let topX = botX
    let topY = fieldH + 1
    // Pick median/solid bottom and crown pixels inside this letter's real ink
    for (let tx = x0; tx <= x1; tx++) {
      for (let y = yBotScan; y >= yTopScan; y--) {
        if (gAlpha[y * fieldW + tx] > 0.52) {
          if (y > botY) {
            botY = y
            botX = tx
          }
          break
        }
      }
      for (let y = yTopScan; y <= yBotScan; y++) {
        if (gAlpha[y * fieldW + tx] > 0.52) {
          if (y < topY) {
            topY = y
            topX = tx
          }
          break
        }
      }
    }
    // Tuck cleanly INSIDE the actual ink contour (zero white hairline gap!)
    greetBotAnchors.push({
      u: botX / fieldW,
      v: botY >= 0 ? 1 - (botY - gPx * 0.08) / fieldH : 1 - gBaseY / fieldH,
    })
    greetTopAnchors.push({
      u: topX / fieldW,
      v: topY <= fieldH ? 1 - (topY + gPx * 0.08) / fieldH : 1 - (gBaseY - gPx * 0.5) / fieldH,
    })
  }

  // Build 8 EXACT solid top-rim anchors distributed across ALL 4 digits ('1', '0₁', '0₂', '0₃')
  // (2 per digit: left/right shoulders or stem) so webs erupt across the full width of "1000"!
  const numRimAnchors: Array<{ u: number; v: number }> = []
  for (let ni = 0; ni < 8; ni++) {
    const dIdx = Math.min(Math.max(0, digitCenters.length - 1), Math.floor(ni / 2))
    const dCol = digitCenters[dIdx]
    const sideFrac = ni % 2 === 0 ? 0.28 : 0.72
    let prefX = dCol
      ? Math.round((dCol.minU + (dCol.maxU - dCol.minU) * (dIdx === 0 ? (ni % 2 === 0 ? 0.56 : 0.78) : sideFrac)) * fieldW)
      : Math.round(minGX + (maxGX - minGX) * (ni / 7))
    const sLo = dCol ? Math.max(minGX + 1, Math.floor(dCol.minU * fieldW)) : minGX + 1
    const sHi = dCol ? Math.min(maxGX - 1, Math.ceil(dCol.maxU * fieldW)) : maxGX - 1
    prefX = Math.max(sLo, Math.min(sHi, prefX))
    let rx = prefX
    let ry = minGY + 10
    let foundRim = false
    const maxRimDepth = minGY + (maxGY - minGY) * 0.28
    for (let off = 0; off <= Math.round((sHi - sLo) * 0.6) && !foundRim; off++) {
      const cands = off === 0 ? [prefX] : [prefX + off, prefX - off]
      for (const tx of cands) {
        if (tx < sLo || tx > sHi) continue
        let fY = -1
        let cnt = 0
        for (let y = minGY; y <= maxGY; y++) {
          if (nAlpha[y * fieldW + tx] > 0.75) {
            if (fY < 0) fY = y
            cnt++
          }
        }
        if (fY >= 0 && fY <= maxRimDepth && cnt > (maxGY - minGY) * 0.22) {
          rx = tx
          ry = Math.min(maxGY - 2, fY + 2)
          foundRim = true
          break
        }
      }
    }
    if (!foundRim && returnAnchors[dIdx]) {
      numRimAnchors.push({ u: returnAnchors[dIdx].digitSrcU, v: returnAnchors[dIdx].digitSrcV })
    } else {
      numRimAnchors.push({ u: rx / fieldW, v: 1 - ry / fieldH })
    }
  }

  // Pack textures bottom-up in WebGL UV coordinates (flipY = false for ArrayBufferView!)
  const numBytes = new Uint8Array(count * 4)
  const greetBytes = new Uint8Array(count * 4)
  const hitMask = new Uint8Array(count)
  const numHitMask = new Uint8Array(count)

  for (let y = 0; y < fieldH; y++) {
    const fy = fieldH - 1 - y
    for (let x = 0; x < fieldW; x++) {
      const s = y * fieldW + x
      const d = fy * fieldW + x
      const o = d * 4

      const aV = nAlpha[s]
      const inV = nInside[s] ? Math.min(1, distIn[s] / maxIn) : 0
      const outV = nOutside[s] ? Math.min(1, distOut[s] / outerMax) : 0
      const dV = Math.min(1, Math.max(0, nDome[s]))

      numBytes[o] = Math.round(aV * 255)
      numBytes[o + 1] = Math.round(inV * 255)
      numBytes[o + 2] = Math.round(outV * 255)
      numBytes[o + 3] = Math.round(dV * 255)

      const gb = Math.min(1, Math.max(0, gBlob[s]))
      const gd = Math.min(1, Math.max(0, gDome[s]))
      const gs = Math.min(1, Math.max(0, gShadow[s]))
      const ga = Math.min(1, Math.max(0, gAlpha[s]))

      greetBytes[o] = Math.round(gb * 255)
      greetBytes[o + 1] = Math.round(gd * 255)
      greetBytes[o + 2] = Math.round(gs * 255)
      greetBytes[o + 3] = Math.round(ga * 255)

      if (aV >= 0.42) {
        numHitMask[d] = 1
        hitMask[d] = 1
      } else if (gb >= 0.38) {
        hitMask[d] = 1
      }
    }
  }

  const numMinU = minGX / fieldW
  const numMaxU = maxGX / fieldW
  const numTopV = 1 - minGY / fieldH
  const numBotV = 1 - maxGY / fieldH
  // Convert outer edge pixel scale for crisp ~1.5px flat muted border
  const borderHalf = 0.0
  void borderHalf

  // ── 3. Phase-Locked Medial-Axis Dual-Ring Heart Packing (zero overlaps, zero holes!) ──
  const rng = mulberry32(10002026)
  const strokeW = Math.max(12, maxIn * 2.0)
  // Rendered heart in HEART_VERT has vLocal = rotPos * 1.12, and sdHeartLiquid(p) = 0 spans
  // |p.x| <= 0.655, |p.y| <= 0.566 -> true visual half-width = sizeUv * 1.48 * (0.655 / 1.12) = sizeUv * 0.865.
  // Size hearts to ~0.42 * strokeW diameter so TWO phase-locked rows fit side-by-side with crisp water gaps!
  const visibleR = Math.max(6, strokeW * 0.21)
  const heartDiam = visibleR * 2.0
  const arcStepTarget = Math.max(heartDiam * 1.42, strokeW * 0.62)
  const placedPts: Array<{ x: number; y: number; inD: number }> = []

  const addPtChecked = (px: number, py: number, minGap: number) => {
    const ix = Math.round(px)
    const iy = Math.round(py)
    if (ix < minGX + 1 || ix > maxGX - 1 || iy < minGY + 1 || iy > maxGY - 1) return false
    const idx = iy * fieldW + ix
    if (nAlpha[idx] < 0.55) return false
    const mg2 = minGap * minGap
    for (let k = 0; k < placedPts.length; k++) {
      const q = placedPts[k]
      const dx = px - q.x
      const dy = py - q.y
      if (dx * dx + dy * dy < mg2) return false
    }
    placedPts.push({ x: px, y: py, inD: distIn[idx] })
    return true
  }

  for (let dIdx = 0; dIdx < digitCenters.length; dIdx++) {
    const ch = displayNumber[dIdx]
    const col = digitCenters[dIdx]
    const cx = (col.minU + col.maxU) * 0.5 * fieldW
    const cy = (minGY + maxGY) * 0.5
    const xLo = Math.max(minGX, Math.floor(col.minU * fieldW) - 2)
    const xHi = Math.min(maxGX, Math.ceil(col.maxU * fieldW) + 2)

    if (ch === "0") {
      // Raycast exact inner & outer contour radii around this '0' center at 360 angles
      const N_ANG = 360
      const rxMax = Math.max(10, (xHi - xLo) * 0.65)
      const ryMax = Math.max(10, (maxGY - minGY) * 0.65)
      const rMax = Math.hypot(rxMax, ryMax)
      const rMidArr = new Float32Array(N_ANG)
      const thickArr = new Float32Array(N_ANG)
      const midPts: Array<{ x: number; y: number }> = []

      for (let a = 0; a < N_ANG; a++) {
        // Angle 0 starts at PI/2 (exact dead-bottom center of '0')
        const theta = Math.PI * 0.5 + (a / N_ANG) * Math.PI * 2
        const dx = Math.cos(theta)
        const dy = Math.sin(theta)
        let rIn = -1
        let rOut = -1
        for (let r = 2; r <= rMax; r += 0.5) {
          const sx = Math.round(cx + dx * r)
          const sy = Math.round(cy + dy * r)
          if (sx < xLo || sx > xHi || sy < minGY - 2 || sy > maxGY + 2) {
            if (rIn >= 0) break
            continue
          }
          if (nAlpha[sy * fieldW + sx] > 0.55) {
            if (rIn < 0) rIn = r
            rOut = r
          } else if (rIn >= 0) {
            break
          }
        }
        if (rIn < 0 || rOut <= rIn) {
          rMidArr[a] = 0
          thickArr[a] = 0
          midPts.push({ x: cx, y: cy })
        } else {
          const rm = 0.5 * (rIn + rOut)
          rMidArr[a] = rm
          thickArr[a] = rOut - rIn
          midPts.push({ x: cx + dx * rm, y: cy + dy * rm })
        }
      }

      // Compute ONE shared midline cumulative arc-length table so outer & inner rings
      // share the exact same step count and stay 100% phase-locked around all 360 deg!
      const midCum = new Float32Array(N_ANG + 1)
      for (let a = 0; a < N_ANG; a++) {
        const p0 = midPts[a]
        const p1 = midPts[(a + 1) % N_ANG]
        midCum[a + 1] = midCum[a] + Math.hypot(p1.x - p0.x, p1.y - p0.y)
      }
      const midTotal = midCum[N_ANG]
      if (midTotal < heartDiam) continue

      const nSteps = Math.max(10, Math.round(midTotal / arcStepTarget))
      const stepArc = midTotal / nSteps

      const sampleAtArc = (targetS: number, sideSign: 1 | -1) => {
        const sWrapped = ((targetS % midTotal) + midTotal) % midTotal
        let a = 0
        while (a < N_ANG - 1 && midCum[a + 1] < sWrapped) a++
        const seg = Math.max(0.001, midCum[a + 1] - midCum[a])
        const f = Math.max(0, Math.min(1, (sWrapped - midCum[a]) / seg))
        const a1 = (a + 1) % N_ANG
        const rm = rMidArr[a] + (rMidArr[a1] - rMidArr[a]) * f
        const th = thickArr[a] + (thickArr[a1] - thickArr[a]) * f
        if (th <= 0) return
        const theta = Math.PI * 0.5 + ((a + f) / N_ANG) * Math.PI * 2
        const rad = rm + sideSign * Math.min(th * 0.24, visibleR * 1.15)
        addPtChecked(cx + Math.cos(theta) * rad, cy + Math.sin(theta) * rad, visibleR * 1.48)
      }

      // Outer ring on integer indices, inner ring locked exactly halfway between!
      for (let k = 0; k < nSteps; k++) {
        sampleAtArc(k * stepArc, 1)
      }
      for (let k = 0; k < nSteps; k++) {
        sampleAtArc((k + 0.5) * stepArc, -1)
      }
    } else if (ch === "1") {
      // Scan the lower vertical stem (y = 72% height) and STOP at the first white gap
      // so tight negative tracking never bleeds sR into the adjacent '0'!
      const scanY = Math.round(minGY + (maxGY - minGY) * 0.72)
      let sL = -1
      let sR = -1
      for (let x = xLo; x <= Math.min(fieldW - 1, xHi); x++) {
        if (nAlpha[scanY * fieldW + x] > 0.6) {
          if (sL < 0) sL = x
          sR = x
        } else if (sL >= 0) {
          break
        }
      }
      if (sL >= 0 && sR > sL) {
        const stemCx = 0.5 * (sL + sR)
        const stemW = sR - sL
        // Match the exact dual-column staggered density & ±0.24 offset used inside each '0'
        const colOff = Math.min(stemW * 0.24, visibleR * 1.15)
        const colStep = Math.max(heartDiam * 1.42, stemW * 0.62)
        const yBot = maxGY - Math.max(3, visibleR * 1.05)
        const yTop = minGY + Math.max(3, visibleR * 1.0)
        if (stemW >= heartDiam * 1.35) {
          for (let y = yBot; y >= yTop; y -= colStep) {
            addPtChecked(stemCx - colOff, y, visibleR * 1.42)
          }
          for (let y = yBot - colStep * 0.5; y >= yTop; y -= colStep) {
            addPtChecked(stemCx + colOff, y, visibleR * 1.42)
          }
        } else {
          for (let y = yBot; y >= yTop; y -= colStep * 0.85) {
            addPtChecked(stemCx, y, visibleR * 1.42)
          }
        }
        // Center one heart inside the top-left horizontal beak of '1'
        const midY = Math.round(cy)
        let bxSum = 0
        let bySum = 0
        let bCnt = 0
        for (let y = minGY + 1; y <= midY; y++) {
          for (let x = xLo; x < Math.floor(sL - 2); x++) {
            if (nAlpha[y * fieldW + x] > 0.65) {
              bxSum += x
              bySum += y
              bCnt++
            }
          }
        }
        if (bCnt > 20) addPtChecked(bxSum / bCnt, bySum / bCnt, visibleR * 1.42)
      }
    } else {
      // General clean staggered fallback for any non-1/0 digit
      const rowH = arcStepTarget * 0.84
      let row = 0
      for (let y = maxGY - visibleR; y >= minGY + visibleR; y -= rowH) {
        const xOff = row % 2 === 1 ? arcStepTarget * 0.5 : 0
        for (let x = xLo + xOff; x <= xHi; x += arcStepTarget) {
          addPtChecked(x, y, visibleR * 1.52)
        }
        row++
      }
    }
  }

  // Single uniform crisp heart size matching true sdHeartLiquid zero-contour radius (0.865 * sizeUv)
  const vSpan = Math.max(0.05, numTopV - numBotV)
  const uniformSizeUv = Math.max(0.0115, Math.min(0.032, visibleR / 0.865 / fieldH))
  const chosen = placedPts.map((pt, idx) => {
    const seed = rng()
    const layerSlot = idx % 3
    const depth = layerSlot === 0 ? 0.38 + rng() * 0.14 : layerSlot === 1 ? 0.60 + rng() * 0.14 : 0.80 + rng() * 0.20
    return {
      u: pt.x / fieldW,
      v: 1 - pt.y / fieldH,
      sizeUv: uniformSizeUv,
      tilt: (rng() - 0.5) * 0.10,
      depth,
      seed,
      tint: rng(),
    }
  })

  // Strict uniform bottom-to-top arrival thresholds across ALL four digits together!
  const ord = chosen.map((h, i) => ({
    i,
    score: (h.v - numBotV) / vSpan + (h.seed - 0.5) * 0.025,
  }))
  ord.sort((a, b) => a.score - b.score)
  const thresholds = new Float32Array(chosen.length)
  for (let r = 0; r < ord.length; r++) {
    thresholds[ord[r].i] = r / Math.max(1, ord.length - 1)
  }

  const finalHearts = chosen.map((h, i) => ({ ...h, threshold: thresholds[i] }))
  finalHearts.sort((a, b) => a.depth - b.depth)

  const heartData = new Float32Array(finalHearts.length * 8)
  for (let i = 0; i < finalHearts.length; i++) {
    const h = finalHearts[i]
    const o = i * 8
    heartData[o] = h.u
    heartData[o + 1] = h.v
    heartData[o + 2] = h.sizeUv
    heartData[o + 3] = h.tilt
    heartData[o + 4] = h.depth
    heartData[o + 5] = h.threshold
    heartData[o + 6] = h.seed
    heartData[o + 7] = h.tint
  }

  return {
    fieldW,
    fieldH,
    numBytes,
    greetBytes,
    hitMask,
    numHitMask,
    numMinU,
    numMaxU,
    numBotV,
    numTopV,
    greetMinU,
    greetMaxU,
    greetBotV,
    greetTopV,
    digitCenters,
    dripAnchors,
    returnAnchors,
    greetBotAnchors,
    greetTopAnchors,
    numRimAnchors,
    heartData,
    heartCount: finalHearts.length,
    uniformSizeUv,
  }
}

/* ─────────────────────────────────────────────────────────────────────────
 * GLSL Shaders (Three.js GLSL1 — Max Compatibility Across Metal/ANGLE/WebGL)
 * Directly inspired by LiquidDrainButton (duck basin) & WaterTextFooter (Bisleri)
 * ───────────────────────────────────────────────────────────────────────── */

const FULL_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const SIM_FRAG_BODY = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uPrevState;
uniform sampler2D uNumField;
uniform sampler2D uGreetField;
uniform vec2 uTexel;
uniform float uAspect;
uniform float uDamping;
uniform float uTension;
uniform int uImpulseCount;
uniform vec4 uImpulses[8];
uniform vec2 uImpulseDirs[8];

float sampleEnv(vec2 uv) {
  float n = texture2D(uNumField, uv).r;
  float g = texture2D(uGreetField, uv).r;
  return max(n, g * 1.15);
}

#ifdef PACKED_16
vec2 packSigned(float v) {
  float n = clamp(v * 0.5 + 0.5, 0.0, 1.0);
  float hi = floor(n * 255.0);
  float lo = clamp(floor((n * 255.0 - hi) * 255.0 + 0.5), 0.0, 255.0);
  return vec2(hi / 255.0, lo / 255.0);
}
float unpackSigned(vec2 p) {
  return (p.x + p.y / 255.0) * 2.0 - 1.0;
}
vec2 readState(vec2 uv) {
  vec4 s = texture2D(uPrevState, clamp(uv, uTexel * 0.5, 1.0 - uTexel * 0.5));
  return vec2(unpackSigned(s.rg), unpackSigned(s.ba));
}
vec4 writeState(float h, float hPrev) {
  return vec4(packSigned(h), packSigned(hPrev));
}
#else
vec2 readState(vec2 uv) {
  return texture2D(uPrevState, clamp(uv, uTexel * 0.5, 1.0 - uTexel * 0.5)).rg;
}
vec4 writeState(float h, float hPrev) {
  return vec4(h, hPrev, 0.0, 1.0);
}
#endif

float sampleSealed(vec2 uv, float hCenter) {
  vec2 cuv = clamp(uv, uTexel * 0.5, 1.0 - uTexel * 0.5);
  if (sampleEnv(cuv) < 0.30) return hCenter;
  return readState(cuv).x;
}

float safeTanh(float x) {
  float cx = clamp(x, -10.0, 10.0);
  float e = exp(-2.0 * abs(cx));
  return sign(cx) * (1.0 - e) / (1.0 + e);
}

void main() {
  if (sampleEnv(vUv) < 0.30) {
    gl_FragColor = writeState(0.0, 0.0);
    return;
  }

  vec2 c = readState(vUv);
  float h = c.x;
  float hPrev = c.y;

  float hL = sampleSealed(vUv + vec2(-uTexel.x, 0.0), h);
  float hR = sampleSealed(vUv + vec2( uTexel.x, 0.0), h);
  float hU = sampleSealed(vUv + vec2(0.0,  uTexel.y), h);
  float hD = sampleSealed(vUv + vec2(0.0, -uTexel.y), h);
  float hUL = sampleSealed(vUv + vec2(-uTexel.x,  uTexel.y), h);
  float hUR = sampleSealed(vUv + vec2( uTexel.x,  uTexel.y), h);
  float hDL = sampleSealed(vUv + vec2(-uTexel.x, -uTexel.y), h);
  float hDR = sampleSealed(vUv + vec2( uTexel.x, -uTexel.y), h);

  float avg = (hL + hR + hU + hD) * 0.20 + (hUL + hUR + hDL + hDR) * 0.05;
  float next = h + (h - hPrev) * uDamping + (avg - h) * uTension;

  for (int i = 0; i < 8; i++) {
    if (i >= uImpulseCount) break;
    vec4 imp = uImpulses[i];
    vec2 diff = (vUv - imp.xy) * vec2(uAspect, 1.0);
    float dist = length(diff);
    float r = max(imp.z, 0.008);
    float q = dist / r;
    if (q < 3.4) {
      float core = exp(-q * q * 1.25);
      float qC = q - 1.10;
      float crest = exp(-(qC * qC) * 2.9) * 0.46;
      vec2 dirU = diff / max(dist, 0.0005);
      float dipole = dot(dirU, uImpulseDirs[i]) * 0.36 * exp(-q * q * 0.85);
      next += imp.w * (core - crest + dipole);
    }
  }

  next = safeTanh(next * 1.15) * 0.90;
  gl_FragColor = writeState(next, h);
}
`

const SHARED_WATER_GLSL = `
float safePow(float x, float e) {
  return pow(max(x, 0.0001), e);
}

// Smooth C² cubic B-spline lookup (eliminates bilinear diamonds on curved liquid edges)
vec4 sampleCubicBSpline(sampler2D tex, vec2 uv, vec2 texSize) {
  vec2 minUv = 0.5 / texSize;
  vec2 maxUv = 1.0 - minUv;
  vec2 px = uv * texSize - 0.5;
  vec2 i = floor(px);
  vec2 f = px - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 omf = 1.0 - f;
  vec2 w0 = (omf * omf * omf) * (1.0 / 6.0);
  vec2 w1 = (3.0 * f3 - 6.0 * f2 + 4.0) * (1.0 / 6.0);
  vec2 w2 = (-3.0 * f3 + 3.0 * f2 + 3.0 * f + 1.0) * (1.0 / 6.0);
  vec2 w3 = f3 * (1.0 / 6.0);
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 uv0 = (i - 0.5 + w1 / g0) / texSize;
  vec2 uv1 = (i + 1.5 + w3 / g1) / texSize;
  vec4 s00 = texture2D(tex, clamp(vec2(uv0.x, uv0.y), minUv, maxUv));
  vec4 s10 = texture2D(tex, clamp(vec2(uv1.x, uv0.y), minUv, maxUv));
  vec4 s01 = texture2D(tex, clamp(vec2(uv0.x, uv1.y), minUv, maxUv));
  vec4 s11 = texture2D(tex, clamp(vec2(uv1.x, uv1.y), minUv, maxUv));
  return mix(mix(s11, s01, g0.x), mix(s10, s00, g0.x), g0.y);
}

float readWaveFast(sampler2D tex, vec2 uv, vec2 simTexel, vec2 simSize) {
#ifdef PACKED_16
  vec2 st = uv * simSize - 0.5;
  vec2 i = floor(st);
  vec2 f = fract(st);
  vec2 base = clamp((i + 0.5) * simTexel, simTexel * 0.5, 1.0 - simTexel * 0.5);
  vec4 s00 = texture2D(tex, base);
  vec4 s10 = texture2D(tex, clamp(base + vec2(simTexel.x, 0.0), simTexel * 0.5, 1.0 - simTexel * 0.5));
  vec4 s01 = texture2D(tex, clamp(base + vec2(0.0, simTexel.y), simTexel * 0.5, 1.0 - simTexel * 0.5));
  vec4 s11 = texture2D(tex, clamp(base + simTexel, simTexel * 0.5, 1.0 - simTexel * 0.5));
  float a = (s00.r + s00.g / 255.0) * 2.0 - 1.0;
  float b = (s10.r + s10.g / 255.0) * 2.0 - 1.0;
  float c = (s01.r + s01.g / 255.0) * 2.0 - 1.0;
  float d = (s11.r + s11.g / 255.0) * 2.0 - 1.0;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
#else
  return sampleCubicBSpline(tex, uv, simSize).r;
#endif
}

float causticWeb(vec2 p, float t) {
  vec2 v = p;
  float acc = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i + 1);
    float ph = t * (0.45 + fi * 0.09);
    v = vec2(
      v.x + sin(v.y * 1.25 + ph) * 0.58,
      v.y + cos(v.x * 1.18 - ph * 0.82) * 0.58
    );
    float c = abs(sin(v.x) * sin(v.y));
    acc += 1.0 / (1.0 + c * 7.2);
  }
  return safePow(clamp(acc * 0.36, 0.0, 1.0), 2.25);
}

// Photographic studio reflection dome from LiquidDrainButton (duck basin button!)
// Negative-fill dark contrast baffles make clear rippling water unmistakable!
vec3 envStudio(vec3 R, float lightMix) {
  vec3 dir = normalize(R);
  float up = clamp(dir.z * 0.5 + 0.5, 0.0, 1.0);
  vec3 lEnv = mix(vec3(0.84, 0.90, 0.97), vec3(0.995, 0.998, 1.0), smoothstep(0.24, 0.88, up));
  vec3 dEnv = mix(vec3(0.05, 0.10, 0.22), vec3(0.36, 0.52, 0.78), smoothstep(0.24, 0.88, up));

  // Curved trapezoidal overhead softbox (matches BOTH uploaded cobalt drop reference photos!)
  float box1 = smoothstep(0.58, 0.90, dot(dir, normalize(vec3(-0.34, 0.46, 0.82))));
  float box2 = smoothstep(0.75, 0.94, dot(dir, normalize(vec3(0.58, -0.44, 0.68))));
  // Negative-fill dark bands make waves pop starkly
  float baffle = smoothstep(0.54, 0.90, dot(dir, normalize(vec3(-0.18, -0.78, 0.56))));
  float sideDark = smoothstep(0.62, 0.92, dot(dir, normalize(vec3(0.84, 0.16, 0.50))));

  lEnv = mix(lEnv, vec3(0.32, 0.50, 0.82), baffle * 0.38);
  lEnv = mix(lEnv, vec3(0.42, 0.60, 0.88), sideDark * 0.28);
  lEnv = mix(lEnv, vec3(1.0), clamp(box1 * 0.98 + box2 * 0.82, 0.0, 1.0));

  dEnv = mix(dEnv, vec3(0.01, 0.03, 0.10), baffle * 0.66);
  dEnv = mix(dEnv, vec3(0.95, 0.98, 1.0), box1 * 0.90);
  dEnv = mix(dEnv, vec3(0.66, 0.82, 1.0), box2 * 0.72);
  return mix(dEnv, lEnv, lightMix);
}

// Reference macro cobalt-ink glass shading (curved trapezoid softbox + Beer-Lambert depth)
vec3 shadeCobaltGlass(vec3 N, float depth01, float themeMix, float crispness) {
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 R = reflect(-V, N);

  vec2 q = R.xy - vec2(-0.48, 0.51);
  float rot = 0.28;
  mat2 rm = mat2(cos(rot), -sin(rot), sin(rot), cos(rot));
  vec2 qr = rm * q;
  qr.x *= 1.0 + qr.y * 0.44;
  float softD = max(abs(qr.x) - 0.160, abs(qr.y) - 0.128);
  float mainBox = 1.0 - smoothstep(-0.022 / crispness, 0.048 / crispness, softD);

  // Subtle pinpoint catchlight on opposing upper-right lobe for wet jewel dimension
  vec2 pin = R.xy - vec2(0.42, 0.48);
  float pinGlint = exp(-dot(pin, pin) * 48.0) * 0.55;

  vec2 r2 = R.xy - vec2(0.56, -0.58);
  float rimArc = exp(-dot(r2, r2) * 15.0) * smoothstep(0.12, 0.84, 1.0 - max(N.z, 0.0));

  // Negative-fill dark band deepens belly contrast right like the uploaded studio photos
  vec2 bf = R.xy - vec2(0.14, 0.18);
  float darkBaffle = exp(-dot(bf, bf) * 4.6);

  float ndz = max(N.z, 0.0);
  float fresnel = safePow(1.0 - ndz, 2.55);
  float thick = 0.36 + depth01 * 1.48 + (1.0 - ndz) * 0.52;

  // Pure cobalt/ultramarine absorption (zero muddy teal/cyan shift!)
  vec3 absorb = mix(vec3(6.0, 4.1, 0.34), vec3(7.8, 5.5, 0.52), themeMix);
  vec3 trans = exp(-absorb * thick);

  vec3 L = normalize(vec3(-0.46, 0.58, 0.67));
  float backGlow = clamp(-dot(N.xy, normalize(L.xy)) * 0.5 + 0.5, 0.0, 1.0);
  float sss = safePow(backGlow, 1.9) * smoothstep(0.16, 0.90, 1.0 - ndz * 0.55);

  vec3 colL = vec3(0.002, 0.012, 0.34) + trans * vec3(0.05, 0.24, 0.96);
  colL += vec3(0.04, 0.23, 1.0) * sss * 0.78;
  colL *= 1.0 - darkBaffle * 0.26;
  colL = mix(colL, vec3(0.32, 0.56, 1.0), fresnel * 0.54);
  colL = mix(colL, vec3(0.76, 0.86, 1.0), rimArc * 0.72);
  colL += vec3(0.95, 0.97, 1.0) * pinGlint;
  colL = mix(colL, vec3(0.996, 0.998, 1.0), mainBox * 0.96);

  vec3 colD = vec3(0.006, 0.026, 0.40) + trans * vec3(0.12, 0.36, 1.0);
  colD += vec3(0.12, 0.38, 1.0) * sss * 0.86;
  colD *= 1.0 - darkBaffle * 0.18;
  colD = mix(colD, vec3(0.58, 0.76, 1.0), fresnel * 0.72);
  colD = mix(colD, vec3(0.82, 0.91, 1.0), rimArc * 0.76);
  colD += vec3(0.96, 0.98, 1.0) * pinGlint;
  colD = mix(colD, vec3(0.992, 0.996, 1.0), mainBox * 0.96);

  vec3 col = mix(colD, colL, themeMix);
  return col / (1.0 + max(col - 0.92, 0.0) * 0.45);
}

// Classic symmetric glossy heart SDF with crisp top V-cleft notch (unmistakable ♥ silhouette!)
float dot2(vec2 v) { return dot(v, v); }
float sdHeartLiquid(vec2 p) {
  vec2 s = vec2(p.x * 0.96, p.y * 1.02);
  vec2 q = s + vec2(0.0, 0.54);
  q.x = abs(q.x);
  float d;
  if (q.y + q.x > 1.0) {
    d = sqrt(dot2(q - vec2(0.25, 0.75))) - sqrt(2.0) * 0.25;
  } else {
    d = sqrt(min(
      dot2(q - vec2(0.0, 1.0)),
      dot2(q - 0.5 * max(q.x + q.y, 0.0))
    )) * sign(q.x - q.y);
  }
  return d - 0.025;
}

// Uniform horizontal rising waterline across ALL four digits (zero lopsided slant!)
float evalMeniscusV(float u, float t, float fill, float botV, float topV, float impactU, float impactPulse, float motionScale) {
  float span = max(0.05, topV - botV);
  float fillBase = botV - 0.016 + fill * (span + 0.036);
  float wave = sin(u * 14.0 + t * 2.1) * 0.0046
             + cos(u * 25.0 - t * 1.55) * 0.0024;
  float du = u - impactU;
  float bump = exp(-du * du * 42.0) * impactPulse * 0.009;
  float waveMask = smoothstep(0.005, 0.05, fill) * (1.0 - smoothstep(0.96, 1.0, fill));
  return fillBase + (wave * (0.3 + 0.7 * motionScale) + bump) * waveMask;
}
`

const BASE_FRAG_BODY = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uNumField;
uniform sampler2D uGreetField;
uniform sampler2D uWave;
uniform vec2 uFieldSize;
uniform vec2 uSimSize;
uniform vec2 uSimTexel;
uniform float uAspect;
uniform float uPxUv;
uniform float uTime;
uniform float uThemeMix;
uniform float uMotionScale;
uniform float uFill;
uniform float uGreetInk;
uniform float uReturnProg;
uniform float uRefillOriginU;
uniform vec4 uGreetBounds;
uniform float uNumBotV;
uniform float uNumTopV;
uniform float uImpactU;
uniform float uImpactPulse;

${SHARED_WATER_GLSL}

float ambientSwell(vec2 p, float t) {
  float w = 0.0;
  w += sin(dot(p, vec2( 2.8,  1.4)) + t * 1.05) * 0.36;
  w += sin(dot(p, vec2(-2.2,  3.1)) - t * 0.85) * 0.30;
  w += sin(dot(p, vec2( 5.0, -3.2)) + t * 1.28) * 0.16;
  w += cos(dot(p, vec2(-4.4, -2.5)) + t * 0.96) * 0.12;
  return w;
}

void main() {
  float t = uTime * uMotionScale;
  vec2 p = vec2(vUv.x * uAspect, vUv.y);
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L1 = normalize(vec3(-0.46, 0.62, 0.64));
  vec3 H1 = normalize(L1 + V);

  // Subtle archival cotton-paper studio backdrop (tactile static grain, zero flicker)
  vec2 vc = (vUv - vec2(0.5, 0.48)) * vec2(uAspect, 1.0);
  float vig = smoothstep(0.28, 1.48, length(vc));
  float paperGrain = (fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) - 0.5);
  vec3 bgLight = mix(vec3(0.993, 0.993, 0.996), vec3(0.948, 0.954, 0.968), vig * 0.85) + paperGrain * 0.008;
  vec3 bgDark  = mix(vec3(0.045, 0.058, 0.102), vec3(0.018, 0.024, 0.046), vig) + paperGrain * 0.006;
  vec3 col = mix(bgDark, bgLight, uThemeMix);

  // ── 1. Geist "1000" Carved Porcelain Basin + Crystal Cobalt Water Pool ──
  vec4 nC = sampleCubicBSpline(uNumField, vUv, uFieldSize);
  float aaNum = max(uPxUv * 1.6, 0.012);
  float numMask = smoothstep(0.50 - aaNum, 0.50 + aaNum, nC.r);
  float innerD = nC.g;

  float simC = readWaveFast(uWave, vUv, uSimTexel, uSimSize);
  vec2 wEps = uSimTexel * 1.6;
  float simL = readWaveFast(uWave, vUv - vec2(wEps.x, 0.0), uSimTexel, uSimSize);
  float simR = readWaveFast(uWave, vUv + vec2(wEps.x, 0.0), uSimTexel, uSimSize);
  float simD = readWaveFast(uWave, vUv - vec2(0.0, wEps.y), uSimTexel, uSimSize);
  float simU = readWaveFast(uWave, vUv + vec2(0.0, wEps.y), uSimTexel, uSimSize);
  vec2 simGrad = vec2(simR - simL, simU - simD);
  float simLap = (simL + simR + simU + simD) * 0.25 - simC;

  // Ambient live ripple swell so water breathes visibly even between drops
  float aStep = 0.022;
  float aC = ambientSwell(p * 3.4, t);
  float aR = ambientSwell((p + vec2(aStep, 0.0)) * 3.4, t);
  float aU = ambientSwell((p + vec2(0.0, aStep)) * 3.4, t);
  vec2 ambGrad = vec2(aR - aC, aU - aC) / aStep * 0.032 * (0.35 + 0.65 * uMotionScale);

  // Inner carved wall slope of "1000"
  vec2 gEps = vec2(2.0) / uFieldSize;
  float gL = texture2D(uNumField, clamp(vUv - vec2(gEps.x, 0.0), 0.0, 1.0)).g;
  float gR = texture2D(uNumField, clamp(vUv + vec2(gEps.x, 0.0), 0.0, 1.0)).g;
  float gD = texture2D(uNumField, clamp(vUv - vec2(0.0, gEps.y), 0.0, 1.0)).g;
  float gU = texture2D(uNumField, clamp(vUv + vec2(0.0, gEps.y), 0.0, 1.0)).g;
  vec2 innerGrad = vec2(gR - gL, gU - gD);

  float menV = evalMeniscusV(vUv.x, t, uFill, uNumBotV, uNumTopV, uImpactU, uImpactPulse, uMotionScale);
  // Capillary upward wall cling along letter walls
  float wallCreep = (1.0 - smoothstep(0.0, 0.34, innerD)) * 0.012 * smoothstep(0.004, 0.06, uFill);
  float effMenV = menV + wallCreep + simC * 0.020;
  float wetDist = effMenV - vUv.y;
  float wetEdge = max(uPxUv * 1.9, 0.0042);
  float wetMask = smoothstep(-wetEdge, wetEdge, wetDist) * smoothstep(0.001, 0.008, uFill);

  // Whisper-soft outer shadow strictly beneath filled wet portion (zero white cutout!)
  vec2 shOff = vec2(-0.005 / max(uAspect, 0.5), 0.011);
  vec4 nSh = sampleCubicBSpline(uNumField, clamp(vUv + shOff, 0.0, 1.0), uFieldSize);
  float shMenV = evalMeniscusV(vUv.x + shOff.x, t, uFill, uNumBotV, uNumTopV, uImpactU, uImpactPulse, uMotionScale);
  float shWet = smoothstep(-0.02, 0.03, shMenV - (vUv.y + shOff.y)) * smoothstep(0.01, 0.12, uFill);
  float numOutSh = exp(-nSh.b * 4.2) * shWet;
  vec3 numShCol = mix(vec3(0.06, 0.20, 0.78), vec3(0.76, 0.84, 0.98), uThemeMix);
  col = mix(col, numShCol, numOutSh * mix(0.16, 0.12, uThemeMix) * (1.0 - numMask));

  // Empty flat muted gray "1000" at t = 0 (ZERO water from start, ZERO 3D bevels!)
  vec3 dryCol = mix(vec3(0.088, 0.106, 0.152), vec3(0.935, 0.942, 0.960), uThemeMix);

  // Crystal cobalt WATER rises uniformly WITH the hearts (0% -> 100%)
  float refrIn = texture2D(uNumField, clamp(vUv - simGrad * 0.008, 0.0, 1.0)).g;
  float depth01 = clamp((effMenV - vUv.y) / max(0.08, uNumTopV - uNumBotV), 0.0, 1.0);
  vec3 Nwater = normalize(vec3(-simGrad * 9.5 - ambGrad * 1.6, 1.0));

  vec3 wLight = mix(vec3(0.84, 0.91, 1.0), vec3(0.46, 0.68, 0.99), smoothstep(0.0, 0.88, depth01 * 0.72 + refrIn * 0.28));
  wLight = mix(wLight, vec3(0.24, 0.50, 0.97), smoothstep(0.45, 1.0, depth01) * 0.36);
  vec3 wDark  = mix(vec3(0.11, 0.31, 0.82), vec3(0.03, 0.11, 0.46), smoothstep(0.0, 0.88, depth01 * 0.72 + refrIn * 0.28));
  vec3 waterCol = mix(wDark, wLight, uThemeMix);

  // Crisp luminous lacy caustic webs
  vec2 cUv = p * 7.4 + Nwater.xy * 0.68 + vec2(t * 0.075, -t * 0.048);
  vec2 disp = Nwater.xy * 0.022 + simGrad * 0.08;
  float cR = causticWeb(cUv + disp, t);
  float cG = causticWeb(cUv, t);
  float cB = causticWeb(cUv - disp, t);
  float focus = clamp(-simLap * 30.0 + abs(simC) * 1.35, 0.0, 1.55);
  vec3 cRGB = vec3(cR * 0.90, cG * 0.96, cB) * (0.64 + 0.95 * focus);
  waterCol += cRGB * mix(0.26, 0.32, uThemeMix);

  // Subtle live wave reflection highlights (flat at rest, sparkling on heart splashes!)
  vec3 R = reflect(-V, Nwater);
  vec3 env = envStudio(R, uThemeMix);
  float slopeTilt = clamp(1.0 - max(Nwater.z, 0.0), 0.0, 1.0);
  float waveVis = smoothstep(0.008, 0.14, slopeTilt);
  waterCol = mix(waterCol, env, clamp(waveVis * 0.44, 0.0, 0.52));

  // Crisp delicate rising waterline crest highlight + subtle glistening impact flare
  float beadBand = exp(-safePow(max(0.0, wetDist) / 0.012, 1.85)) * (1.0 - smoothstep(0.97, 1.0, uFill));
  float impDu = (vUv.x - uImpactU) * uAspect;
  float impFlare = exp(-impDu * impDu * 180.0) * uImpactPulse * exp(-safePow(max(0.0, wetDist) / 0.015, 1.55));
  float specTop = safePow(max(dot(Nwater, H1), 0.0), 110.0) * 0.80;
  waterCol = mix(waterCol, vec3(0.992, 0.996, 1.0), clamp(beadBand * 0.58 + specTop * 0.64 + impFlare * 0.55, 0.0, 0.90));
  waterCol = waterCol / (1.0 + max(waterCol - 0.94, 0.0) * 0.38);

  vec3 numFill = mix(dryCol, waterCol, wetMask);

  // Subtle flat muted hairline border ONLY along the filled wet region (ZERO border on empty dry space!)
  float innerBorder = (1.0 - smoothstep(0.004, 0.042, innerD)) * wetMask;
  vec3 borderCol = mix(vec3(0.20, 0.25, 0.38), vec3(0.76, 0.80, 0.87), uThemeMix);
  vec3 finalNum = mix(numFill, borderCol, innerBorder * 0.82);

  col = mix(col, finalNum, numMask);

  // ── 2. Watery Newsreader Italic "thank you" (Crisp Cobalt Glass Water + Caustic Shadow) ──
  vec4 gC = sampleCubicBSpline(uGreetField, vUv, uFieldSize);
  float gWob = (sin(p.x * 16.0 + t * 1.35) * cos(p.y * 12.0 - t * 1.05) * 0.008) * uMotionScale;
  float gField = gC.r + gWob + simC * 0.075;
  float gIso = 0.44;
  float gAa = max(uPxUv * 1.6, 0.014);
  float gAlpha = smoothstep(gIso - gAa, gIso + gAa, gField);

  // Two-tier blue caustic lens shadow cast lower-right beneath watery "thank you"
  // (fades softly as the ink drains out into "1000"!)
  vec2 glOff = vec2(-0.008 / max(uAspect, 0.5), 0.021);
  float gSh = sampleCubicBSpline(uGreetField, clamp(vUv + glOff, 0.0, 1.0), uFieldSize).b;
  float gLens = smoothstep(0.46, 0.88, gSh) * 0.14;
  float gShMask = clamp(smoothstep(0.14, 0.74, gSh) - gLens, 0.0, 1.0) * (1.0 - gAlpha) * mix(0.22, 0.26, uThemeMix) * mix(0.20, 1.0, uGreetInk);
  vec3 gShCol = mix(vec3(0.06, 0.24, 0.90), vec3(0.28, 0.48, 0.98), smoothstep(0.32, 0.88, gSh) * 0.68);
  col = mix(col, gShCol, gShMask);

  if (gAlpha > 0.002) {
    vec2 ge = vec2(2.0) / uFieldSize;
    float gxL = texture2D(uGreetField, clamp(vUv - vec2(ge.x, 0.0), 0.0, 1.0)).g;
    float gxR = texture2D(uGreetField, clamp(vUv + vec2(ge.x, 0.0), 0.0, 1.0)).g;
    float gyD = texture2D(uGreetField, clamp(vUv - vec2(0.0, ge.y), 0.0, 1.0)).g;
    float gyU = texture2D(uGreetField, clamp(vUv + vec2(0.0, ge.y), 0.0, 1.0)).g;
    vec2 gGrad = vec2(gxR - gxL, gyU - gyD);
    vec3 Ng = normalize(vec3(-gGrad * 4.8 - simGrad * 6.8 - ambGrad * 1.1, 1.0));
    float gCore = smoothstep(0.08, 0.84, gC.g);
    vec3 gCol = shadeCobaltGlass(Ng, clamp(0.10 + gCore * 0.68, 0.0, 1.0), uThemeMix, 1.12);
    // Whisper-subtle shimmering caustic inside thick italic loops
    float gCaus = causticWeb(p * 11.5 + Ng.xy * 0.4 + vec2(t * 0.06, 0.0), t);
    gCol += vec3(0.20, 0.48, 1.0) * gCaus * gCore * 0.16;

    // Draining ink level inside "thank you": leaks down to a muted blue-gray placeholder,
    // and during return erupts as multi-lobed Venom ink engulfing EVERY letter simultaneously!
    float gSpan = max(0.02, uGreetBounds.w - uGreetBounds.z);
    float gU01 = clamp((vUv.x - uGreetBounds.x) / max(0.01, uGreetBounds.y - uGreetBounds.x), 0.0, 1.0);
    float gRetOn = smoothstep(0.0, 0.14, uReturnProg) * (1.0 - smoothstep(0.88, 1.0, uReturnProg));
    float gVenomTongue = (sin(gU01 * 21.0 + t * 2.2) * 0.16 + sin(gU01 * 37.0 - t * 3.1) * 0.10 + 0.14) * gSpan * sin(clamp(uReturnProg, 0.0, 1.0) * 3.14159265);
    float gWaveSpread = uReturnProg > 0.001
      ? (exp(-safePow(abs(vUv.x - uRefillOriginU) * 3.0, 2.0)) * 0.24 * gSpan * sin(clamp(uReturnProg, 0.0, 1.0) * 3.14159265) + gVenomTongue)
      : 0.0;
    float gMenV = uGreetBounds.z - 0.008 + uGreetInk * (gSpan + 0.022) + gWaveSpread;
    float gEdgeMask = smoothstep(0.02, 0.12, uGreetInk) * (1.0 - smoothstep(0.92, 0.99, uGreetInk));
    gMenV += (sin(p.x * 32.0 + t * 2.6) * 0.0038 + simC * 0.012) * gEdgeMask;
    float gWet = smoothstep(-0.006, 0.006, gMenV - vUv.y) * smoothstep(0.002, 0.016, uGreetInk);
    // Deep glossy Venom sheen swallowing the entire word during active absorption
    float gAbsorbSheen = gRetOn * gWet;
    float gCapGlint = exp(-safePow(max(0.0, gMenV - vUv.y) / 0.0055, 1.8)) * gEdgeMask;
    vec3 gPlaceholder = mix(vec3(0.19, 0.25, 0.36), vec3(0.75, 0.81, 0.90), uThemeMix);
    vec3 gVenomCol = mix(vec3(0.03, 0.14, 0.96), vec3(0.005, 0.026, 0.44), uThemeMix) + vec3(0.65, 0.80, 1.0) * safePow(max(0.0, dot(Ng, normalize(vec3(-0.42, 0.56, 0.71)))), 22.0) * 0.55;
    vec3 gFinal = mix(gPlaceholder, mix(gCol, gVenomCol, gAbsorbSheen * 0.72), gWet);
    gFinal = mix(gFinal, vec3(0.95, 0.98, 1.0), gCapGlint * 0.54);

    float crispA = clamp(max(gAlpha * 0.94, gC.a), 0.0, 1.0);
    col = mix(col, gFinal, crispA);
  }

  gl_FragColor = vec4(col, 1.0);
}
`

const HEART_VERT = `
attribute vec2 aCenter;
attribute vec4 aMeta;   // sizeUv, tilt, depth, threshold
attribute vec2 aPhase;  // seed, tint
attribute vec3 aSpawn;  // startU, startV, birthTime (< -500 means not landed yet)

uniform float uAspect;
uniform float uTime;
uniform float uMotionScale;
uniform float uDrainFade;
uniform float uReturnProg;
uniform float uPullOnly;
uniform float uPullVariant;
uniform vec2 uReturnSrc[4];
uniform vec2 uReturnDst[4];
uniform vec2 uDigitTop[4];
uniform float uFill;
uniform float uNumBotV;
uniform float uNumTopV;
uniform vec4 uGreetBounds;
uniform sampler2D uWave;
uniform vec2 uSimTexel;
uniform vec2 uSimSize;

varying vec2 vLocal;
varying vec2 vCanvasUv;
varying float vDepth;
varying float vReveal;
varying float vTint;
varying float vAge;
varying float vReturning;
varying float vMorphLine;

vec2 hQBez(vec2 a, vec2 c, vec2 b, float t) {
  float om = 1.0 - t;
  return a * (om * om) + c * (2.0 * om * t) + b * (t * t);
}

vec2 hCBez(vec2 a, vec2 c1, vec2 c2, vec2 b, float t) {
  float om = 1.0 - t;
  return a * (om * om * om) + c1 * (3.0 * om * om * t) + c2 * (3.0 * om * t * t) + b * (t * t * t);
}

float readWaveSimple(vec2 uv) {
#ifdef PACKED_16
  vec4 s = texture2D(uWave, clamp(uv, uSimTexel * 0.5, 1.0 - uSimTexel * 0.5));
  return (s.r + s.g / 255.0) * 2.0 - 1.0;
#else
  return texture2D(uWave, clamp(uv, uSimTexel * 0.5, 1.0 - uSimTexel * 0.5)).r;
#endif
}

void main() {
  float sizeUv = aMeta.x;
  float baseTilt = aMeta.y;
  float depth = aMeta.z;
  float threshold = aMeta.w;
  float seed = aPhase.x;

  // First-layer drops pinned straight from "thank you" stay permanently visible at the bottom!
  float isPinned = step(-500.0, aSpawn.z);
  float settleAge = max(0.0, uTime - aSpawn.z);
  float settleT = isPinned > 0.5 ? clamp(settleAge / 0.26, 0.0, 1.0) : 1.0;
  float om = 1.0 - settleT;
  float settleEase = 1.0 - om * om * om;

  // Show bottom hearts right away as Drop 1 pools in, lag gently in mid-fill so hearts
  // bloom in submerged middle water, and close lag smoothly to 0 before uFill = 0.96.
  float lag = mix(0.09, 0.0, smoothstep(0.76, 0.96, uFill))
            * smoothstep(0.05, 0.18, uFill);
  float waveReveal = smoothstep(threshold - 0.04, threshold + 0.06, uFill * 1.08 - lag)
                   * smoothstep(0.008, 0.055, uFill);
  float reveal = mix(waveReveal, 1.0, isPinned);
  if (uReturnProg > 0.001) {
    reveal = 1.0;
  }
  if (uDrainFade <= 0.004 || reveal <= 0.004) {
    gl_Position = vec4(-2.0, -2.0, 0.0, 1.0);
    vReveal = 0.0;
    vAge = 0.0;
    return;
  }

  float t = uTime * uMotionScale;
  float spanV = max(0.05, uNumTopV - uNumBotV);
  vec2 anchorPos = isPinned > 0.5 ? mix(aSpawn.xy, aCenter, settleEase) : aCenter;
  float wave = clamp(readWaveSimple(anchorPos), -0.45, 0.45);
  float bobY = sin(t * (1.2 + seed * 0.8) + seed * 19.0) * 0.0020 * uMotionScale
             + wave * (0.005 + depth * 0.006);
  float bobX = cos(t * (0.9 + seed * 0.6) + seed * 11.0) * 0.0012 * uMotionScale / max(uAspect, 0.45);
  float tilt = baseTilt + sin(t * 1.1 + seed * 14.0) * 0.045 * uMotionScale + wave * 0.14;

  // Match exact handoff scale (0.84x -> 1.0x) so first-layer drops never pop or shrink on landing
  float pop = mix(mix(0.80, 1.0, waveReveal), mix(0.84, 1.0, settleEase), isPinned)
            * mix(0.84, 1.0, uDrainFade);
  float r = sizeUv * 1.48 * pop;
  vec2 cPos = anchorPos + vec2(bobX, bobY + mix((waveReveal - 1.0) * 0.028, 0.0, isPinned));
  float stretchY = 1.0;
  float squashX = 1.0;
  float retAlpha = 1.0;
  float returning = 0.0;
  float morphLine = 0.0;
  vec2 canvasUv;
  vec2 vLoc;

  // Stage 1 (0.00 -> 0.31): Hearts swim UP inside their OWN digit ('1','0₁','0₂','0₃')
  // along solid stroke walls (never cutting across the '0' hole or poking outside glyphClip!)
  // and melt directly into the 5% top cobalt conversion rim.
  if (uReturnProg > 0.001) {
    float normV = clamp((anchorPos.y - uNumBotV) / spanV, 0.0, 1.0);
    // Top hearts arrive at the 5% rim first (0.01 -> 0.18); bottom hearts follow behind (0.13 -> 0.31).
    float delay = (1.0 - normV) * 0.13 + fract(seed * 5.73) * 0.025;
    float pRise = clamp((uReturnProg - delay) / 0.17, 0.0, 1.0);
    // C2 quintic smootherstep for zero-jerk launch AND velvety arrival into the 5% cobalt crown
    float eRise = pRise * pRise * pRise * (pRise * (pRise * 6.0 - 15.0) + 10.0);

    float asp = max(uAspect, 0.35);
    vec2 pStart = vec2(anchorPos.x * asp, anchorPos.y);

    // Match each heart strictly to its OWN nearest digit ('1', '0₁', '0₂', '0₃')
    float d0 = abs(anchorPos.x - uDigitTop[0].x);
    float d1 = abs(anchorPos.x - uDigitTop[1].x);
    float d2 = abs(anchorPos.x - uDigitTop[2].x);
    float d3 = abs(anchorPos.x - uDigitTop[3].x);

    float digitX = uDigitTop[0].x * asp;
    float bestD = d0;
    float sIdx = 0.0;
    if (d1 < bestD) { bestD = d1; digitX = uDigitTop[1].x * asp; sIdx = 1.0; }
    if (d2 < bestD) { bestD = d2; digitX = uDigitTop[2].x * asp; sIdx = 2.0; }
    if (d3 < bestD) { bestD = d3; digitX = uDigitTop[3].x * asp; sIdx = 3.0; }

    float rimY = uNumTopV - spanV * 0.022;
    float curY = mix(pStart.y, rimY, eRise);
    float curX;
    if (sIdx < 0.5) {
      // '1': swim straight up the vertical stem into the top crown
      curX = mix(pStart.x, digitX, smoothstep(0.0, 0.90, eRise));
    } else {
      // '0₁','0₂','0₃': hug the solid left/right stroke wall up into the 5% top arch
      float digitGap = max(0.06, abs(uDigitTop[2].x - uDigitTop[1].x)) * asp;
      float rxRing = digitGap * 0.27;
      float sideSign = pStart.x >= digitX ? 1.0 : -1.0;
      float midY = (uNumBotV + uNumTopV) * 0.5;
      float yn = clamp((curY - midY) / (spanV * 0.44), -1.0, 1.0);
      float ringX = digitX + sideSign * rxRing * sqrt(max(0.04, 1.0 - yn * yn * 0.88));
      curX = mix(pStart.x, ringX, smoothstep(0.0, 0.30, pRise));
    }
    vec2 pCur = vec2(curX, curY);

    // Only fade hearts in on pullOnly loop restarts; in full animation they are already bobbing inside full water!
    float loopIn = mix(1.0, smoothstep(0.0, 0.05, uReturnProg), uPullOnly);
    float stretchMix = smoothstep(0.18, 0.86, pRise);
    float fadeIntoRim = smoothstep(0.74, 1.0, pRise);
    float ang = mix(tilt, 0.0, smoothstep(0.0, 0.55, pRise));

    morphLine = 0.0;
    stretchY = mix(1.0, 1.48, stretchMix);
    squashX = mix(1.0, 0.64, stretchMix);
    r *= mix(1.0, 0.86, fadeIntoRim) * mix(0.84, 1.0, loopIn);
    retAlpha = (1.0 - fadeIntoRim) * loopIn;
    returning = 0.0; // Stay strictly clipped inside glyphClip so nothing pokes outside "1000"!

    vec2 scaled = vec2(position.x * r * squashX, position.y * r * stretchY);
    float cf = cos(ang);
    float sf = sin(ang);
    vec2 rotW = vec2(scaled.x * cf + scaled.y * sf, -scaled.x * sf + scaled.y * cf);
    canvasUv = vec2((pCur.x + rotW.x) / asp, pCur.y + rotW.y);
    vLoc = position.xy * 1.12;
  } else {
    float ct = cos(tilt);
    float st = sin(tilt);
    vec2 rotPos = mat2(ct, -st, st, ct) * position.xy;
    canvasUv = cPos + vec2((position.x * r) / max(uAspect, 0.35), position.y * r);
    vLoc = rotPos * 1.12;
  }

  vLocal = vLoc;
  vCanvasUv = canvasUv;
  vDepth = depth;
  vReveal = reveal * uDrainFade * retAlpha;
  vTint = aPhase.y;
  vAge = isPinned > 0.5 ? 1.0 : 0.0;
  vReturning = returning;
  vMorphLine = morphLine;

  gl_Position = vec4(canvasUv * 2.0 - 1.0, 0.0, 1.0);
}
`

const HEART_FRAG_BODY = `
precision highp float;
varying vec2 vLocal;
varying vec2 vCanvasUv;
varying float vDepth;
varying float vReveal;
varying float vTint;
varying float vAge;
varying float vReturning;
varying float vMorphLine;

uniform sampler2D uNumField;
uniform vec2 uFieldSize;
uniform float uThemeMix;
uniform float uFill;
uniform float uNumBotV;
uniform float uNumTopV;
uniform float uTime;
uniform float uMotionScale;
uniform float uImpactU;
uniform float uImpactPulse;

${SHARED_WATER_GLSL}

void main() {
  if (vReveal <= 0.004) discard;

  vec4 nC = sampleCubicBSpline(uNumField, vCanvasUv, uFieldSize);
  float glyphClip = smoothstep(0.45, 0.56, nC.r);
  float t = uTime * uMotionScale;
  float menV = evalMeniscusV(vCanvasUv.x, t, uFill, uNumBotV, uNumTopV, uImpactU, uImpactPulse, uMotionScale);
  float wallCreep = (1.0 - smoothstep(0.0, 0.34, nC.g)) * 0.012 * smoothstep(0.004, 0.06, uFill);
  // Soft submerged clip kept below the top meniscus while filling so hearts bloom in mid-water
  // rather than appearing sliced right at the top surface; opens cleanly near uFill = 1.0.
  float subWetClip = mix(
    smoothstep(-0.008, 0.022, menV + wallCreep - vCanvasUv.y - 0.006),
    1.0,
    smoothstep(0.84, 0.96, uFill)
  );
  // First-layer pinned hearts stay permanently crisp at the bottom from the moment they land!
  float wetClip = max(subWetClip, vAge);
  float mask = mix(glyphClip * wetClip, 1.0, vReturning) * smoothstep(0.0, 0.82, vReveal);
  if (mask <= 0.004) discard;

  float dHeart = sdHeartLiquid(vLocal);
  float dLine = length(vec2(vLocal.x * 1.38, vLocal.y * 0.60)) - 0.34;
  float d = mix(dHeart, dLine, vMorphLine);
  vec2 pSh = vLocal + vec2(-0.15, 0.17);
  float dSh = mix(sdHeartLiquid(pSh), length(vec2(pSh.x * 1.38, pSh.y * 0.60)) - 0.34, vMorphLine);
  float shadowA = (1.0 - smoothstep(-0.04, 0.30, dSh)) * (0.20 + 0.16 * vDepth) * mask;
  float inside = 1.0 - smoothstep(-0.030, 0.030, d);

  if (inside <= 0.004) {
    if (shadowA <= 0.004) discard;
    vec3 shC = vec3(0.004, 0.018, 0.24);
    gl_FragColor = vec4(shC * shadowA, shadowA);
    return;
  }

  // Smooth C¹ plump 3D glass heart dome
  float eps = 0.068;
  float dR = sdHeartLiquid(vLocal + vec2(eps, 0.0));
  float dL = sdHeartLiquid(vLocal - vec2(eps, 0.0));
  float dU = sdHeartLiquid(vLocal + vec2(0.0, eps));
  float dD = sdHeartLiquid(vLocal - vec2(0.0, eps));

  float tR = 1.0 - clamp(-dR / 0.50, 0.0, 1.0);
  float tL = 1.0 - clamp(-dL / 0.50, 0.0, 1.0);
  float tU = 1.0 - clamp(-dU / 0.50, 0.0, 1.0);
  float tD = 1.0 - clamp(-dD / 0.50, 0.0, 1.0);
  float zR = sqrt(max(0.001, 1.0 - tR * tR));
  float zL = sqrt(max(0.001, 1.0 - tL * tL));
  float zU = sqrt(max(0.001, 1.0 - tU * tU));
  float zD = sqrt(max(0.001, 1.0 - tD * tD));

  vec2 slope = vec2(zR - zL, zU - zD) / (2.0 * eps);
  vec3 N = normalize(vec3(-slope * 0.72, 1.0));

  // Rich glossy Image-1 cobalt heart standing out starkly against the crystal aqua-cobalt water bed!
  vec3 hCol = shadeCobaltGlass(N, 0.36 + (1.0 - vDepth) * 0.55 + vTint * 0.12, uThemeMix, 1.25);

  // Subtle bright sapphire rim separates every single overlapping heart crisply
  float rim = safePow(1.0 - max(N.z, 0.0), 2.1) * (0.30 + 0.56 * vDepth);
  hCol += vec3(0.22, 0.52, 1.0) * rim * 0.68;

  // Rich glossy cobalt heart opacity matching the earlier liquid-glass look
  float a = inside * mix(0.80, 0.96, vDepth) * mask;
  vec3 shC = vec3(0.004, 0.018, 0.24);
  gl_FragColor = vec4(hCol * a + shC * shadowA * (1.0 - a), a + shadowA * (1.0 - a));
}
`

const GLAZE_FRAG_BODY = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uNumField;
uniform sampler2D uWave;
uniform vec2 uFieldSize;
uniform vec2 uSimSize;
uniform vec2 uSimTexel;
uniform float uTime;
uniform float uThemeMix;
uniform float uMotionScale;
uniform float uFill;
uniform float uNumBotV;
uniform float uNumTopV;
uniform float uImpactU;
uniform float uImpactPulse;

${SHARED_WATER_GLSL}

void main() {
  if (uFill <= 0.003) discard;
  vec4 nC = sampleCubicBSpline(uNumField, vUv, uFieldSize);
  float numMask = smoothstep(0.45, 0.56, nC.r);
  if (numMask <= 0.003) discard;

  float t = uTime * uMotionScale;
  float simC = readWaveFast(uWave, vUv, uSimTexel, uSimSize);
  float menV = evalMeniscusV(vUv.x, t, uFill, uNumBotV, uNumTopV, uImpactU, uImpactPulse, uMotionScale);
  float wallCreep = (1.0 - smoothstep(0.0, 0.34, nC.g)) * 0.012 * smoothstep(0.004, 0.06, uFill);
  float wetDist = menV + wallCreep + simC * 0.020 - vUv.y;
  float wetMask = smoothstep(-0.004, 0.007, wetDist) * smoothstep(0.001, 0.008, uFill);
  if (wetMask <= 0.003) discard;

  vec2 wEps = uSimTexel * 1.5;
  float sL = readWaveFast(uWave, vUv - vec2(wEps.x, 0.0), uSimTexel, uSimSize);
  float sR = readWaveFast(uWave, vUv + vec2(wEps.x, 0.0), uSimTexel, uSimSize);
  float sD = readWaveFast(uWave, vUv - vec2(0.0, wEps.y), uSimTexel, uSimSize);
  float sU = readWaveFast(uWave, vUv + vec2(0.0, wEps.y), uSimTexel, uSimSize);
  vec2 sGrad = vec2(sR - sL, sU - sD);

  vec2 gEps = vec2(2.0) / uFieldSize;
  float gL = texture2D(uNumField, clamp(vUv - vec2(gEps.x, 0.0), 0.0, 1.0)).g;
  float gR = texture2D(uNumField, clamp(vUv + vec2(gEps.x, 0.0), 0.0, 1.0)).g;
  float gD = texture2D(uNumField, clamp(vUv - vec2(0.0, gEps.y), 0.0, 1.0)).g;
  float gU = texture2D(uNumField, clamp(vUv + vec2(0.0, gEps.y), 0.0, 1.0)).g;
  vec2 wallGrad = vec2(gR - gL, gU - gD);

  vec3 N = normalize(vec3(-wallGrad * 1.7 - sGrad * 11.5, 1.0));
  vec3 L = normalize(vec3(-0.46, 0.62, 0.64));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));

  float slope = length(sGrad) * 7.2;
  float spec = safePow(max(dot(N, H), 0.0), 58.0) * (0.28 + clamp(slope, 0.0, 1.4));
  float sheen = smoothstep(0.06, 0.58, slope + max(simC, 0.0) * 0.90) * 0.36;
  float crest = exp(-safePow(max(0.0, wetDist) / 0.015, 1.8)) * (1.0 - smoothstep(0.97, 1.0, uFill)) * 0.62;
  float rim = safePow(1.0 - max(N.z, 0.0), 2.3) * (1.0 - smoothstep(0.0, 0.32, nC.g)) * 0.36;

  vec3 hi = vec3(0.97, 0.99, 1.0) * (spec + sheen * 0.65 + crest) + vec3(0.38, 0.66, 1.0) * rim;
  float alpha = clamp(spec * 0.85 + sheen * 0.45 + crest * 0.68 + rim * 0.40, 0.0, 0.84) * numMask * wetMask;
  float trough = clamp(-simC * 1.4 - dot(sGrad, L.xy) * 3.0, 0.0, 0.32) * numMask * wetMask;
  gl_FragColor = vec4(hi * alpha, max(alpha, trough * 0.45));
}
`

const DROPS_FRAG_BODY = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uNumField;
uniform vec2 uFieldSize;
uniform float uAspect;
uniform float uPxUv;
uniform float uTime;
uniform float uThemeMix;
uniform float uReturnProg;
uniform float uPullVariant;
uniform float uFill;
uniform float uNumBotV;
uniform float uNumTopV;
uniform vec2 uReturnSrc[4];
uniform vec2 uReturnDst[4];
uniform vec2 uDigitTop[4];
uniform vec2 uGreetBot[8];
uniform vec2 uGreetTop[8];
uniform vec2 uNumRim[8];
uniform vec4 uGreetBounds;
uniform vec4 uPendants[4];     // x=anchorU, y=anchorV, z=dropV, w=radius
uniform vec4 uPendantMeta[4];  // x=stretchAmt, y=heartMorph, z=stemR, w=offsetX
uniform vec4 uUserDrag;        // xy = anchor uv, zw = tip uv
uniform float uUserDragOn;
uniform vec4 uDropPos[24];     // x=u, y=v, z=radius, w=active
uniform vec4 uDropMeta[24];    // x=stretchY, y=wobbleX, z=tilt, w=enteredNum(0 air / 1 inside 1000)
uniform vec4 uSplash[18];      // x=u, y=v, z=radius, w=alpha

${SHARED_WATER_GLSL}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / max(k, 0.0001), 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sdCapsule(vec2 p, vec2 a, vec2 b, float rA, float rB) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.000001), 0.0, 1.0);
  return length(pa - ba * h) - mix(rA, rB, h);
}

vec2 qBez(vec2 a, vec2 c, vec2 b, float t) {
  float om = 1.0 - t;
  return a * (om * om) + c * (2.0 * om * t) + b * (t * t);
}

vec2 cBez(vec2 a, vec2 c1, vec2 c2, vec2 b, float t) {
  float om = 1.0 - t;
  return a * (om * om * om) + c1 * (3.0 * om * om * t) + c2 * (3.0 * om * t * t) + b * (t * t * t);
}

// Single clean quadratic Bezier helper (used for short interior roots — NO duplicate definition!)
float evalWebStrand(vec2 p, vec2 a, vec2 c, vec2 b, float rA, float rMid, float rB, float tStart, float tEnd) {
  if (tEnd <= tStart + 0.015) return 10.0;
  float flareA = 1.0 - smoothstep(0.0, 0.26, tStart);
  float flareB = smoothstep(0.76, 1.0, tEnd);
  float d = 10.0;
  float s0 = tStart;
  vec2 p0 = qBez(a, c, b, s0);
  float r0 = max(0.00028, rMid + (rA - rMid) * safePow(max(0.0, 1.0 - s0), 2.8) * flareA + (rB - rMid) * safePow(max(0.0, s0), 2.8) * flareB);
  for (int k = 1; k <= 7; k++) {
    float s1 = mix(tStart, tEnd, float(k) / 7.0);
    vec2 p1 = qBez(a, c, b, s1);
    float r1 = max(0.00028, rMid + (rA - rMid) * safePow(max(0.0, 1.0 - s1), 2.8) * flareA + (rB - rMid) * safePow(max(0.0, s1), 2.8) * flareB);
    d = min(d, sdCapsule(p, p0, p1, r0, r1));
    p0 = p1;
    r0 = r1;
  }
  return d;
}

// Fast Venom fiber: sleek catenoid meniscus flares at BOTH ends, organic 1-term warp, bbox early-out
vec2 vPt(vec2 a, vec2 c1, vec2 c2, vec2 b, float s, float wAmp, float freq, float ph) {
  vec2 dv = b - a;
  float dl = max(0.001, length(dv));
  vec2 perp = vec2(-dv.y, dv.x) / dl;
  return cBez(a, c1, c2, b, s) + perp * (sin(s * freq + uReturnProg * 5.0 + ph) * sin(s * 3.141592) * wAmp);
}

float evalVenomFiber(
  vec2 p, vec2 a, vec2 c1, vec2 c2, vec2 b,
  float rA, float rMid, float rB,
  float tStart, float tEnd,
  float wAmp, float freq, float ph
) {
  if (tEnd <= tStart + 0.015) return 10.0;
  float pad = max(max(rA, rB), rMid) + abs(wAmp) * 1.2 + 0.014;
  if (p.x < min(min(a.x, b.x), min(c1.x, c2.x)) - pad || p.x > max(max(a.x, b.x), max(c1.x, c2.x)) + pad ||
      p.y < min(min(a.y, b.y), min(c1.y, c2.y)) - pad || p.y > max(max(a.y, b.y), max(c1.y, c2.y)) + pad) {
    return 10.0;
  }
  vec2 dv = b - a;
  float dl = max(0.001, length(dv));
  vec2 perp = vec2(-dv.y, dv.x) / dl;
  float fA = 1.0 - smoothstep(0.0, 0.06, tStart);
  float fB = smoothstep(0.72, 1.0, tEnd);
  float tailPinch = mix(1.0, 0.26, smoothstep(0.0, 0.05, tStart));
  float leadBead = (1.0 - smoothstep(0.84, 0.98, tEnd)) * (1.0 - smoothstep(0.0, 0.02, tStart));
  float minR = max(uPxUv * 1.12, 0.00072);
  float s0 = tStart;
  float surge0 = 0.88 + 0.18 * sin(s0 * 5.2 - uReturnProg * 8.4 + ph);
  vec2 p0 = cBez(a, c1, c2, b, s0) + perp * (sin(s0 * freq + uReturnProg * 3.8 + ph) * sin(s0 * 3.141592) * wAmp);
  float r0 = max(minR * tailPinch, ((rMid * surge0) + (rA - rMid) * safePow(max(0.0, 1.0 - s0), 3.4) * fA + (rB - rMid) * safePow(max(0.0, s0), 2.8) * fB) * tailPinch);
  float d = 10.0;
  for (int k = 1; k <= 20; k++) {
    float fk = float(k) / 20.0;
    float s1 = mix(tStart, tEnd, fk);
    float surge1 = 0.88 + 0.18 * sin(s1 * 5.2 - uReturnProg * 8.4 + ph);
    vec2 p1 = cBez(a, c1, c2, b, s1) + perp * (sin(s1 * freq + uReturnProg * 3.8 + ph) * sin(s1 * 3.141592) * wAmp);
    float bead = 1.0 + smoothstep(0.80, 1.0, fk) * leadBead * 0.42;
    float r1 = max(minR, ((rMid * surge1) + (rA - rMid) * safePow(max(0.0, 1.0 - s1), 3.4) * fA + (rB - rMid) * safePow(max(0.0, s1), 2.8) * fB) * bead);
    d = min(d, sdCapsule(p, p0, p1, r0, r1));
    p0 = p1;
    r0 = r1;
  }
  return d;
}

// Single mathematically coupled curve span with independent grow / retract windows
// (so trunks, child forks, and cross-bridges ALWAYS intersect at exact cBez coordinates!)
float evalVenomSpan(
  vec2 p, vec2 a, vec2 c1, vec2 c2, vec2 b,
  float rBot, float rMid, float rTop,
  float grow, float pull, float wAmp, float freq, float ph
) {
  if (grow <= 0.015 || pull >= 0.985 || pull >= grow - 0.015) return 10.0;
  float vanish = 1.0 - smoothstep(0.82, 1.00, pull);
  float r0 = rBot * vanish * (1.0 - smoothstep(0.0, 0.06, pull)) * mix(0.32, 1.0, smoothstep(0.0, 0.35, grow));
  float rM = rMid * (0.42 + 0.58 * vanish);
  float r1 = rTop * (0.48 + 0.52 * vanish);
  return evalVenomFiber(p, a, c1, c2, b, r0, rM, r1, pull, grow, wAmp, freq, ph);
}

// Curved cross-webbing filament whose endpoints sit ON real parent cBez curves!
// Renders full span end-to-end (ZERO half-grown protruding sticks!) and swells/thins cleanly inside 0.36 -> 0.67.
float evalLaceBridge(
  vec2 p, vec2 pA, vec2 pB, float arcY,
  float rEnd, float rMid, float dDelay, float wAmp, float ph
) {
  float g = smoothstep(0.36 + dDelay, 0.43 + dDelay, uReturnProg);
  float f = 1.0 - smoothstep(0.61, 0.67, uReturnProg);
  float life = g * f;
  if (life <= 0.04) return 10.0;
  vec2 m1 = mix(pA, pB, 0.34) + vec2(0.0, arcY);
  vec2 m2 = mix(pA, pB, 0.66) + vec2(0.0, arcY * 0.85);
  return evalVenomFiber(p, pA, m1, m2, pB, rEnd * life, rMid * life, rEnd * life, 0.0, 1.0, wAmp * life, 3.2, ph);
}

// Exact teardrop split-web hugging its parent trunk curve (both ends always attached, zero stubs!)
float evalTaffySplit(
  vec2 p, vec2 a, vec2 c1, vec2 c2, vec2 b,
  float sStart, float sEnd, float bowX,
  float rEnd, float rMid, float dDelay, float ph
) {
  float g = smoothstep(0.36 + dDelay, 0.43 + dDelay, uReturnProg);
  float f = 1.0 - smoothstep(0.61, 0.67, uReturnProg);
  float life = g * f;
  if (life <= 0.04) return 10.0;
  vec2 pA = cBez(a, c1, c2, b, sStart);
  vec2 pB = cBez(a, c1, c2, b, sEnd);
  vec2 m1 = mix(pA, pB, 0.34) + vec2(bowX, 0.0);
  vec2 m2 = mix(pA, pB, 0.68) + vec2(bowX * 0.85, 0.0);
  return evalVenomFiber(p, pA, m1, m2, pB, rEnd * life, rMid * life, rEnd * life, 0.0, 1.0, 0.0014 * life, 3.2, ph);
}

float evalVenomSDF(vec2 p) {
  float d = 10.0;
  if (uReturnProg < 0.05) return d;

  float asp = max(uAspect, 0.35);
  float spanV = max(0.08, uNumTopV - uNumBotV);
  float minY = uNumTopV - spanV * 0.08;
  float maxY = uGreetBounds.w + 0.08;
  float minX = min(uGreetBot[0].x, uDigitTop[0].x) * asp - 0.12;
  float maxX = max(uGreetBot[7].x, uDigitTop[3].x) * asp + 0.12;
  if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) return d;

  // Exact letter anchors along bottom of ALL 8 letters of "thank you"
  vec2 gT = vec2(uGreetBot[0].x * asp, uGreetBot[0].y);
  vec2 gH = vec2(uGreetBot[1].x * asp, uGreetBot[1].y);
  vec2 gA = vec2(uGreetBot[2].x * asp, uGreetBot[2].y);
  vec2 gN = vec2(uGreetBot[3].x * asp, uGreetBot[3].y);
  vec2 gK = vec2(uGreetBot[4].x * asp, uGreetBot[4].y);
  vec2 gY = vec2(uGreetBot[5].x * asp, uGreetBot[5].y);
  vec2 gO = vec2(uGreetBot[6].x * asp, uGreetBot[6].y);
  vec2 gU = vec2(uGreetBot[7].x * asp, uGreetBot[7].y);

  // 4 solid crown roots tilted slightly LEFT toward "thank you" (flush inside each 5% cobalt cap!)
  vec2 r1 = vec2(uDigitTop[0].x * asp - 0.006, min(uNumTopV - spanV * 0.012, uDigitTop[0].y + spanV * 0.006));
  vec2 r2 = vec2(uDigitTop[1].x * asp - 0.016, min(uNumTopV - spanV * 0.016, uDigitTop[1].y + spanV * 0.002));
  vec2 r3 = vec2(uDigitTop[2].x * asp - 0.022, min(uNumTopV - spanV * 0.018, uDigitTop[2].y + spanV * 0.000));
  vec2 r4 = vec2(uDigitTop[3].x * asp - 0.026, min(uNumTopV - spanV * 0.020, uDigitTop[3].y - spanV * 0.002));

  float greetH = max(0.05, uGreetBounds.w - uGreetBounds.z);
  float dy = max(0.08, gT.y - r1.y);
  float rT = clamp(greetH * 0.0145, 0.0012, 0.0022);
  float rBase = rT * 4.45; // Sculpted concave liquid column welding smoothly into each wet crown
  float rTop = rT * 1.92;
  float kW = rT * 4.60;    // Smooth organic webbed fillets at EVERY Y-fork & bridge intersection

  // ── 4 Primary Sculpted Trunks (tilted diagonally toward "thank you" — zero vertical-to-left kink!) ──
  vec2 t1c1 = r1 + vec2((gH.x - r1.x) * 0.38 - 0.008, dy * 0.42);
  vec2 t1c2 = gH + vec2(0.008, -dy * 0.32);
  vec2 t2c1 = r2 + vec2((gK.x - r2.x) * 0.38 - 0.014, dy * 0.44);
  vec2 t2c2 = gK + vec2(0.024, -dy * 0.34);
  vec2 t3c1 = r3 + vec2((gO.x - r3.x) * 0.38 - 0.018, dy * 0.46);
  vec2 t3c2 = gO + vec2(0.048, -dy * 0.36);
  vec2 t4c1 = r4 + vec2((gU.x - r4.x) * 0.36 - 0.022, dy * 0.48);
  vec2 t4c2 = gU + vec2(0.095, -dy * 0.32);

  // Trunks emerge right as hearts start rising (0.05 -> 0.33); right-to-left elastic retract (0.68 -> 0.98)
  float g1 = smoothstep(0.05, 0.30, uReturnProg);
  float g2 = smoothstep(0.06, 0.31, uReturnProg);
  float g3 = smoothstep(0.07, 0.32, uReturnProg);
  float g4 = smoothstep(0.08, 0.33, uReturnProg);

  float p4 = smoothstep(0.68, 0.92, uReturnProg);
  float p3 = smoothstep(0.70, 0.94, uReturnProg);
  float p2 = smoothstep(0.72, 0.96, uReturnProg);
  float p1 = smoothstep(0.74, 0.98, uReturnProg);

  d = smin(d, evalVenomSpan(p, r1, t1c1, t1c2, gH, rBase * 1.08, rT * 0.92, rTop, g1, p1, 0.0024, 3.2, 0.4), kW);
  d = smin(d, evalVenomSpan(p, r2, t2c1, t2c2, gK, rBase * 1.15, rT * 0.94, rTop, g2, p2, 0.0028, 3.3, 1.8), kW);
  d = smin(d, evalVenomSpan(p, r3, t3c1, t3c2, gO, rBase * 1.14, rT * 0.90, rTop, g3, p3, 0.0032, 3.4, 3.1), kW);
  d = smin(d, evalVenomSpan(p, r4, t4c1, t4c2, gU, rBase * 1.12, rT * 0.88, rTop, g4, p4, 0.0034, 3.3, 4.5), kW);

  // ── 7 Exact Y-Fork Child Branches (EVERY root is evaluated directly on its parent trunk cBez!) ──
  // Each fork stays 100% GLUED to its parent trunk until the trunk's peeling tail passes sFork!
  vec2 f1aA = cBez(r1, t1c1, t1c2, gH, 0.34);
  vec2 f1aC1 = f1aA + vec2(-0.008, dy * 0.16);
  vec2 f1aC2 = gT + vec2(-0.004, -dy * 0.20);
  float gf1 = smoothstep(0.18, 0.36, uReturnProg);
  float pf1a = clamp((p1 - 0.34) / 0.62, 0.0, 1.0);
  d = smin(d, evalVenomSpan(p, f1aA, f1aC1, f1aC2, gT, rT * 1.85, rT * 0.78, rTop * 0.90, gf1, pf1a, 0.0020, 3.4, 0.9), kW * 0.92);

  vec2 f1bA = cBez(r1, t1c1, t1c2, gH, 0.44);
  vec2 f1bC1 = f1bA + vec2(0.010, dy * 0.14);
  vec2 f1bC2 = gA + vec2(-0.004, -dy * 0.18);
  float pf1b = clamp((p1 - 0.44) / 0.52, 0.0, 1.0);
  d = smin(d, evalVenomSpan(p, f1bA, f1bC1, f1bC2, gA, rT * 1.75, rT * 0.72, rTop * 0.86, gf1, pf1b, 0.0020, 3.5, 1.5), kW * 0.92);

  vec2 f2aA = cBez(r2, t2c1, t2c2, gK, 0.38);
  vec2 f2aC1 = f2aA + vec2(-0.012, dy * 0.16);
  vec2 f2aC2 = gN + vec2(0.004, -dy * 0.20);
  float gf2 = smoothstep(0.20, 0.37, uReturnProg);
  float pf2a = clamp((p2 - 0.38) / 0.58, 0.0, 1.0);
  d = smin(d, evalVenomSpan(p, f2aA, f2aC1, f2aC2, gN, rT * 1.82, rT * 0.76, rTop * 0.88, gf2, pf2a, 0.0022, 3.4, 2.2), kW * 0.92);

  vec2 f2bA = cBez(r2, t2c1, t2c2, gK, 0.48);
  vec2 f2bC1 = f2bA + vec2(0.010, dy * 0.14);
  vec2 f2bC2 = gY + vec2(-0.010, -dy * 0.16);
  float pf2b = clamp((p2 - 0.48) / 0.48, 0.0, 1.0);
  d = smin(d, evalVenomSpan(p, f2bA, f2bC1, f2bC2, gY, rT * 1.70, rT * 0.70, rTop * 0.85, gf2, pf2b, 0.0020, 3.6, 2.9), kW * 0.92);

  vec2 f3aA = cBez(r3, t3c1, t3c2, gO, 0.46);
  vec2 f3aC1 = f3aA + vec2(-0.022, dy * 0.18);
  vec2 f3aC2 = gY + vec2(0.018, -dy * 0.18);
  float gf3 = smoothstep(0.22, 0.39, uReturnProg);
  float pf3a = clamp((p3 - 0.46) / 0.50, 0.0, 1.0);
  d = smin(d, evalVenomSpan(p, f3aA, f3aC1, f3aC2, gY, rT * 1.76, rT * 0.72, rTop * 0.86, gf3, pf3a, 0.0024, 3.5, 3.7), kW * 0.92);

  vec2 f3bA = cBez(r3, t3c1, t3c2, gO, 0.56);
  vec2 f3bC1 = f3bA + vec2(0.008, dy * 0.12);
  vec2 f3bC2 = gU + vec2(0.010, -dy * 0.22);
  float pf3b = clamp((p3 - 0.56) / 0.40, 0.0, 1.0);
  d = smin(d, evalVenomSpan(p, f3bA, f3bC1, f3bC2, gU, rT * 1.66, rT * 0.68, rTop * 0.84, gf3, pf3b, 0.0020, 3.6, 4.1), kW * 0.92);

  vec2 f4aA = cBez(r4, t4c1, t4c2, gU, 0.36);
  vec2 f4aC1 = f4aA + vec2(-0.032, dy * 0.26);
  vec2 f4aC2 = gO + vec2(0.048, -dy * 0.16);
  float gf4 = smoothstep(0.20, 0.38, uReturnProg);
  float pf4a = clamp((p4 - 0.36) / 0.60, 0.0, 1.0);
  d = smin(d, evalVenomSpan(p, f4aA, f4aC1, f4aC2, gO, rT * 1.74, rT * 0.70, rTop * 0.85, gf4, pf4a, 0.0026, 3.4, 5.2), kW * 0.92);

  // ── 5 Exact Inter-Branch Lace Bridges (BOTH ends evaluated directly on live cBez curves -> 0.0px gap!) ──
  d = smin(d, evalLaceBridge(p, cBez(r1, t1c1, t1c2, gH, 0.60), cBez(f1aA, f1aC1, f1aC2, gT, 0.52), -dy * 0.04, rT * 1.04, rT * 0.48, 0.00, 0.0014, 0.8), kW * 0.85);
  d = smin(d, evalLaceBridge(p, cBez(f1bA, f1bC1, f1bC2, gA, 0.42), cBez(f2aA, f2aC1, f2aC2, gN, 0.38), -dy * 0.05, rT * 1.08, rT * 0.50, 0.01, 0.0016, 1.7), kW * 0.85);
  d = smin(d, evalLaceBridge(p, cBez(f2bA, f2bC1, f2bC2, gY, 0.44), cBez(f3aA, f3aC1, f3aC2, gY, 0.42), -dy * 0.04, rT * 1.06, rT * 0.48, 0.02, 0.0016, 2.6), kW * 0.85);
  d = smin(d, evalLaceBridge(p, cBez(r3, t3c1, t3c2, gO, 0.40), cBez(f4aA, f4aC1, f4aC2, gO, 0.36), -dy * 0.04, rT * 1.04, rT * 0.48, 0.02, 0.0016, 3.8), kW * 0.85);
  d = smin(d, evalLaceBridge(p, cBez(f3bA, f3bC1, f3bC2, gU, 0.56), cBez(r4, t4c1, t4c2, gU, 0.72), -dy * 0.03, rT * 0.96, rT * 0.44, 0.03, 0.0014, 4.9), kW * 0.85);

  // ── 4 Teardrop Webbed Apertures curving straight off each sculpted trunk ──
  d = smin(d, evalTaffySplit(p, r1, t1c1, t1c2, gH, 0.06, 0.40, -0.011, rT * 0.86, rT * 0.42, 0.00, 0.9), kW * 0.88);
  d = smin(d, evalTaffySplit(p, r2, t2c1, t2c2, gK, 0.06, 0.44, 0.012, rT * 0.88, rT * 0.44, 0.01, 2.4), kW * 0.88);
  d = smin(d, evalTaffySplit(p, r3, t3c1, t3c2, gO, 0.06, 0.44, -0.012, rT * 0.86, rT * 0.42, 0.02, 3.6), kW * 0.88);
  d = smin(d, evalTaffySplit(p, r4, t4c1, t4c2, gU, 0.06, 0.40, -0.013, rT * 0.84, rT * 0.40, 0.03, 4.7), kW * 0.88);

  // Tiny glossy droplets riding right behind each trunk's snapping tip during retract (never frozen in mid-air!)
  if (p1 > 0.06 && p1 < 0.84) {
    d = min(d, length(p - cBez(r1, t1c1, t1c2, gH, max(0.0, p1 - 0.05))) - rT * 0.92 * (1.0 - p1));
  }
  if (p2 > 0.06 && p2 < 0.84) {
    d = min(d, length(p - cBez(r2, t2c1, t2c2, gK, max(0.0, p2 - 0.05))) - rT * 0.95 * (1.0 - p2));
  }
  if (p3 > 0.06 && p3 < 0.84) {
    d = min(d, length(p - cBez(r3, t3c1, t3c2, gO, max(0.0, p3 - 0.05))) - rT * 0.90 * (1.0 - p3));
  }
  if (p4 > 0.06 && p4 < 0.84) {
    d = min(d, length(p - cBez(r4, t4c1, t4c2, gU, max(0.0, p4 - 0.05))) - rT * 0.88 * (1.0 - p4));
  }
  return d;
}

// Slim 5% glossy cobalt conversion rim hugging the very top arch of '1' and all three '0's!
// Swells right as hearts start moving upward (0.02 -> 0.22), then each digit's cap slurps inward
// and vanishes completely RIGHT as its own trunk lifts off (p4:0.68, p3:0.70, p2:0.72, p1:0.74)!
float evalVenomInsideSDF(vec2 p) {
  float spanV = max(0.08, uNumTopV - uNumBotV);
  float spreadIn = smoothstep(0.02, 0.22, uReturnProg);
  if (spreadIn <= 0.015 || uReturnProg >= 0.745) return 10.0;

  float asp = max(uAspect, 0.35);
  // Per-digit rounded crown cap tilted gently LEFT toward "thank you"
  float tiltShift = (uNumTopV - p.y) * 0.32;
  float c0x = uDigitTop[0].x * asp - 0.006 - tiltShift * 0.25;
  float c1x = uDigitTop[1].x * asp - 0.016 - tiltShift * 0.65;
  float c2x = uDigitTop[2].x * asp - 0.022 - tiltShift * 0.85;
  float c3x = uDigitTop[3].x * asp - 0.026 - tiltShift;

  float d0 = abs(p.x - c0x);
  float d1 = abs(p.x - c1x);
  float d2 = abs(p.x - c2x);
  float d3 = abs(p.x - c3x);
  float dMin = d0;
  float shrinkOut = 1.0 - smoothstep(0.67, 0.74, uReturnProg);
  if (d1 < dMin) { dMin = d1; shrinkOut = 1.0 - smoothstep(0.65, 0.72, uReturnProg); }
  if (d2 < dMin) { dMin = d2; shrinkOut = 1.0 - smoothstep(0.63, 0.70, uReturnProg); }
  if (d3 < dMin) { dMin = d3; shrinkOut = 1.0 - smoothstep(0.61, 0.68, uReturnProg); }

  float life = spreadIn * shrinkOut;
  if (life <= 0.015) return 10.0;
  float halfW = max(0.012, (c2x - c1x) * 0.42 * mix(0.42, 1.0, shrinkOut));
  float baseFloor = 0.10 * smoothstep(0.25, 0.85, shrinkOut);
  float crownEnv = clamp(1.0 - safePow(dMin / halfW, 2.2), baseFloor, 1.0);
  if (crownEnv <= 0.01) return 10.0;

  // Strictly ~5–6% sleek smooth crown rim that contracts into each lifting trunk (zero leftover blue bar!)
  float depth = spanV * mix(0.0, 0.066, spreadIn * spreadIn * (3.0 - 2.0 * spreadIn)) * shrinkOut * crownEnv;
  float lobe = (sin(p.x * 46.0 + uReturnProg * 3.0) * 0.45
              + sin(p.x * 84.0 - uReturnProg * 2.2) * 0.24) * spanV * 0.010 * life * crownEnv;
  float drapeY = uNumTopV - depth + lobe;
  return drapeY - p.y;
}

// Clipped 5% crown rim SDF for seamless single-pass smin fusion with evalVenomSDF (ZERO color seam!)
float evalVenomCapClip(vec2 p) {
  float spanV = max(0.08, uNumTopV - uNumBotV);
  if (p.y < uNumTopV - spanV * 0.14 || p.y > uNumTopV + 0.024) return 10.0;
  float dCap = evalVenomInsideSDF(p);
  if (dCap > 0.04) return dCap;
  vec2 uv = clamp(vec2(p.x / max(uAspect, 0.35), p.y), 0.0, 1.0);
  float rNum = sampleCubicBSpline(uNumField, uv, uFieldSize).r;
  float dNum = (0.50 - rNum) * 0.022;
  return max(dCap, dNum);
}

float evalAirSDF(vec2 p) {
  float d = 10.0;

  if (uReturnProg > 0.001 && uReturnProg < 0.999) {
    // Weld trunks & 5% top cobalt cap into ONE unified liquid body (zero straw-in-playdough seam!)
    float dV = evalVenomSDF(p);
    float dCap = evalVenomCapClip(p);
    d = min(d, smin(dV, dCap, 0.011));
  }

  // 1. Plump viscous cobalt ink meniscus pinching cleanly off "thank you" (zero thin needle!)
  for (int i = 0; i < 4; i++) {
    float rP = uPendants[i].w;
    if (rP <= 0.001) continue;
    vec2 anc = vec2(uPendants[i].x * uAspect, uPendants[i].y);
    vec2 pd = vec2((uPendants[i].x + uPendantMeta[i].w) * uAspect, uPendants[i].z);
    float stretch = uPendantMeta[i].x;
    float stemR = uPendantMeta[i].z;

    vec2 lp = (p - pd) / max(rP, 0.0005);
    float dHeart = sdHeartLiquid(lp * 0.82) * (rP / 0.82);

    // Short delicate neck: stays centered with crisp V-cleft (small neckK) or kisses one lobe subtly!
    float isSide = smoothstep(0.0004, 0.0020, abs(uPendantMeta[i].w));
    float joinY = pd.y + mix(rP * 0.30, rP * 0.48, isSide);
    float segH = max(0.0005, anc.y - joinY);
    float cy = clamp(p.y, joinY, anc.y);
    float tNorm = (anc.y - cy) / segH;
    float cx = anc.x;
    float pinch = smoothstep(0.16, 0.84, stretch) * 0.84;
    float sinTerm = sin(tNorm * 3.14159265);
    float envR = mix(stemR * 0.80, rP * 0.16, tNorm) * (1.0 - pinch * safePow(sinTerm, 1.25));
    float dBridge = length(p - vec2(cx, cy)) - max(0.00028, envR);
    float neckK = mix(rP * 0.10, rP * 0.18, isSide) * (1.0 - pinch * 0.45);
    float dPend = stretch < 0.66 ? smin(dBridge, dHeart, neckK) : dHeart;
    d = min(d, dPend);
  }

  // 2. Interactive diagonal glass filament + glossy heart bulb
  if (uUserDragOn > 0.002) {
    vec2 a = vec2(uUserDrag.x * uAspect, uUserDrag.y);
    vec2 b = vec2(uUserDrag.z * uAspect, uUserDrag.w);
    float len = length(b - a);
    vec2 dir = len > 0.0001 ? (b - a) / len : vec2(0.0, -1.0);
    vec2 perp = vec2(-dir.y, dir.x);
    float rTip = clamp(0.011 + uUserDragOn * 0.015, 0.011, 0.026);
    float dThread = sdCapsule(p, a, b - dir * rTip * 0.65, 0.0009, mix(0.0018, rTip * 0.22, 0.55));
    vec2 q = p - b;
    vec2 aligned = vec2(dot(q, perp), dot(q, dir));
    float dTear = sdHeartLiquid(aligned / (rTip * 1.18)) * rTip * 1.18;
    d = min(d, smin(dThread, dTear, rTip * 0.56));
  }

  // 3. Airborne falling hearts (plus seamless upper rim slice while crossing entryV!)
  for (int i = 0; i < 24; i++) {
    if (uDropPos[i].w < 0.01 || uDropMeta[i].w > 0.75) continue;
    vec2 dp = vec2(uDropPos[i].x * uAspect, uDropPos[i].y);
    float r = uDropPos[i].z;
    float stretchY = uDropMeta[i].x;
    float wobX = uDropMeta[i].y;
    float metaW = uDropMeta[i].w;
    float tilt = metaW > 0.25 ? 0.0 : uDropMeta[i].z;
    vec2 q = p - dp;
    if (dot(q, q) < r * r * 12.0) {
      float ct = cos(tilt);
      float st = sin(tilt);
      vec2 rq = mat2(ct, -st, st, ct) * q;
      vec2 hq = rq / vec2(r * wobX * 1.15, r * stretchY * 1.15);
      float hd = sdHeartLiquid(hq) * r * 1.15 * min(wobX, stretchY);
      if (metaW > 0.25) {
        hd = max(hd, uDropMeta[i].z - p.y);
      }
      d = min(d, hd);
    }
  }
  return d;
}

vec2 evalInsideSDF(vec2 p) {
  float d = 10.0;
  float fade = 1.0;
  // Drops gliding INSIDE the hollow strokes of "1000" (strictly clipped to numMask!)
  // (5% cobalt crown rim is fused directly into evalAirSDF for zero seam or color separation!)
  for (int i = 0; i < 24; i++) {
    if (uDropPos[i].w < 0.01 || uDropMeta[i].w < 0.25) continue;
    vec2 dp = vec2(uDropPos[i].x * uAspect, uDropPos[i].y);
    float r = uDropPos[i].z;
    float stretchY = uDropMeta[i].x;
    float wobX = uDropMeta[i].y;
    float tilt = uDropMeta[i].w < 0.75 ? 0.0 : uDropMeta[i].z;
    vec2 q = p - dp;
    if (dot(q, q) < r * r * 12.0) {
      float ct = cos(tilt);
      float st = sin(tilt);
      vec2 rq = mat2(ct, -st, st, ct) * q;
      vec2 hq = rq / vec2(r * wobX * 1.15, r * stretchY * 1.15);
      float hd = sdHeartLiquid(hq) * r * 1.15 * min(wobX, stretchY);
      if (hd < d) {
        d = hd;
        fade = clamp(uDropPos[i].w, 0.0, 1.0);
      }
    }
  }
  // Micro-splashes strictly confined inside "1000" (ZERO stray fleas on white paper!)
  for (int j = 0; j < 18; j++) {
    if (uSplash[j].w <= 0.01) continue;
    vec2 sp = vec2(uSplash[j].x * uAspect, uSplash[j].y);
    float r = uSplash[j].z;
    vec2 q = p - sp;
    if (dot(q, q) < r * r * 9.0) {
      float sd = length(q) - r;
      if (sd < d) {
        d = sd;
        fade = clamp(uSplash[j].w, 0.0, 1.0);
      }
    }
  }
  return vec2(d, fade);
}

vec4 shadeDropField(float d, float dSh, float dTight, vec2 p, float isAir, float fade) {
  float aa = max(uPxUv * 1.28, 0.00110);
  float alpha = (1.0 - smoothstep(-aa, aa, d)) * fade;
  float shOuter = exp(-max(0.0, dSh) / 0.024) * smoothstep(0.042, -0.01, dSh);
  float shTight = exp(-max(0.0, dTight) / 0.010);
  float shA = clamp(shOuter * 0.22 + shTight * 0.12, 0.0, 0.32) * (1.0 - smoothstep(-0.003, 0.003, d)) * isAir;
  float caustic = smoothstep(0.018, -0.012, dSh);
  vec3 shCol = mix(vec3(0.05, 0.20, 0.88), mix(vec3(0.45, 0.58, 0.90), vec3(0.14, 0.34, 0.98), caustic * 0.58), uThemeMix);
  float effShA = shA * mix(0.62, 1.0, uThemeMix);
  // Suppress air-strand drop shadow directly over the wet 5% cobalt rim so trunks fuse seamlessly into the pool!
  if (isAir > 0.5 && uReturnProg > 0.02 && p.y <= uNumTopV + 0.002) {
    float rimMask = sampleCubicBSpline(uNumField, vec2(p.x / max(uAspect, 0.35), p.y), uFieldSize).r;
    effShA *= 1.0 - smoothstep(0.35, 0.65, rimMask);
  }
  if (alpha <= 0.003) {
    return effShA <= 0.003 ? vec4(0.0) : vec4(shCol * effShA, effShA);
  }
  float retBlend = smoothstep(0.0, 0.10, uReturnProg) * (1.0 - smoothstep(0.90, 1.0, uReturnProg));
  float cap = mix(0.015, 0.0032, retBlend * (1.0 - smoothstep(0.0015, 0.0085, max(0.0, -d))));
  float tL = 1.0 - clamp(-d / cap, 0.0, 1.0);
  vec2 epsV = vec2(mix(0.0017, 0.0009, retBlend), 0.0);
  vec2 grad;
  if (retBlend > 0.5) {
    // Fast 3-tap forward finite difference normals during dense Venom web (cuts SDF cost ~40%!)
    float dR = isAir > 0.5 ? evalAirSDF(p + epsV.xy) : evalInsideSDF(p + epsV.xy).x;
    float dU = isAir > 0.5 ? evalAirSDF(p + epsV.yx) : evalInsideSDF(p + epsV.yx).x;
    float t0 = 1.0 - clamp(-dR / cap, 0.0, 1.0);
    float t2 = 1.0 - clamp(-dU / cap, 0.0, 1.0);
    float hc = sqrt(max(0.0001, 1.0 - tL * tL));
    grad = vec2(sqrt(max(0.0001, 1.0 - t0 * t0)) - hc, sqrt(max(0.0001, 1.0 - t2 * t2)) - hc) / epsV.x;
  } else {
    float dR = isAir > 0.5 ? evalAirSDF(p + epsV.xy) : evalInsideSDF(p + epsV.xy).x;
    float dL = isAir > 0.5 ? evalAirSDF(p - epsV.xy) : evalInsideSDF(p - epsV.xy).x;
    float dU = isAir > 0.5 ? evalAirSDF(p + epsV.yx) : evalInsideSDF(p + epsV.yx).x;
    float dD = isAir > 0.5 ? evalAirSDF(p - epsV.yx) : evalInsideSDF(p - epsV.yx).x;
    float t0 = 1.0 - clamp(-dR / cap, 0.0, 1.0);
    float t1 = 1.0 - clamp(-dL / cap, 0.0, 1.0);
    float t2 = 1.0 - clamp(-dU / cap, 0.0, 1.0);
    float t3 = 1.0 - clamp(-dD / cap, 0.0, 1.0);
    grad = vec2(
      sqrt(max(0.0001, 1.0 - t0 * t0)) - sqrt(max(0.0001, 1.0 - t1 * t1)),
      sqrt(max(0.0001, 1.0 - t2 * t2)) - sqrt(max(0.0001, 1.0 - t3 * t3))
    ) / (2.0 * epsV.x);
  }
  vec3 N = normalize(vec3(-grad * mix(0.020, 0.0095, retBlend * (1.0 - smoothstep(0.0015, 0.0085, max(0.0, -d)))), 1.0));
  vec3 dropCol = shadeCobaltGlass(N, clamp(-d / mix(0.020, 0.006, retBlend), 0.0, 1.0), uThemeMix, mix(1.22, 1.48, retBlend));
  // Wet glossy royal-cobalt enamel finish matching Image 2 (rich #0928D8-#1446FA + crisp white softbox sheen!)
  if (retBlend > 0.01) {
    float inkCore = clamp(-d / 0.0042, 0.0, 1.0);
    vec3 edgeC = mix(vec3(0.14, 0.44, 1.0), vec3(0.04, 0.21, 0.96), uThemeMix);
    vec3 coreC = mix(vec3(0.04, 0.16, 0.94), vec3(0.010, 0.062, 0.56), uThemeMix);
    vec3 venomBase = mix(edgeC, coreC, inkCore);
    float specKey = safePow(max(0.0, dot(N, normalize(vec3(-0.46, 0.58, 0.67)))), 18.0) * 0.85;
    float specRim = safePow(max(0.0, dot(N, normalize(vec3(0.55, -0.45, 0.70)))), 16.0) * 0.42;
    vec3 richCol = venomBase + vec3(0.90, 0.95, 1.0) * specKey + vec3(0.38, 0.62, 1.0) * specRim;
    dropCol = mix(dropCol, richCol, retBlend * 0.96);
  }
  vec3 outP = dropCol * alpha + (shCol * effShA) * (1.0 - alpha);
  return vec4(outP, alpha + effShA * (1.0 - alpha));
}

void main() {
  vec2 p = vec2(vUv.x * uAspect, vUv.y);
  vec4 nC = sampleCubicBSpline(uNumField, vUv, uFieldSize);
  float numMask = smoothstep(0.45, 0.56, nC.r);

  // Inside-1000 drops & splashes (100% clipped inside the border of "1000"!)
  vec4 outIn = vec4(0.0);
  if (numMask > 0.003) {
    vec2 inRes = evalInsideSDF(p);
    outIn = shadeDropField(inRes.x, 10.0, 10.0, p, 0.0, inRes.y) * numMask;
  }

  // Tighten shadow offset during liquid pull & reuse single shadow tap for smooth 60fps
  float retSh = smoothstep(0.0, 0.12, uReturnProg) * (1.0 - smoothstep(0.90, 1.0, uReturnProg));
  vec2 shOff = mix(vec2(-0.010, 0.016), vec2(-0.0040, 0.0068), retSh);
  float dAir = evalAirSDF(p);
  float dSh = evalAirSDF(p + shOff);
  float dTight = retSh > 0.5 ? dSh : evalAirSDF(p + shOff * 0.42);
  vec4 outAir = shadeDropField(dAir, dSh, dTight, p, 1.0, 1.0);

  // Composite air cleanly over inside-1000 (both premultiplied!)
  gl_FragColor = outAir + outIn * (1.0 - outAir.a);
}
`

/* ─────────────────────────────────────────────────────────────────────────
 * Physics Types
 * ───────────────────────────────────────────────────────────────────────── */

interface FallingDrop {
  active: boolean
  u: number
  v: number
  startU: number
  startV: number
  targetU: number
  targetV: number
  entryV: number
  floorV: number
  phase: 0 | 1 | 2 | 3 // 0: vertical air fall, 1: vertical water sink, 2: horizontal floor roll, 3: vertical buoyancy rise
  splashed: boolean
  vx: number
  vy: number
  radius: number
  age: number
  sinkAge: number
  tilt: number
  trail: number
  anchorIdx: number // laneIdx for auto drops (targetSlot >= 0), pendant index for ambient drops
  targetSlot: number // -1 = ambient ripple drop once full
  cycleId: number // guards against stale in-flight drops surviving rebuild/reset
  isUser: boolean
}

interface SplashDrop {
  u: number
  v: number
  vx: number
  vy: number
  radius: number
  life: number
  maxLife: number
}

interface PendantState {
  clock: number
  period: number
  delay: number
  active: boolean
}

/* ─────────────────────────────────────────────────────────────────────────
 * ThankYou1000 Component
 * ───────────────────────────────────────────────────────────────────────── */

export function ThankYou1000({
  className,
  theme,
  initialTheme = "light",
  onThemeChange,
  embedded = false,
  hideThemeToggle = false,
  pullOnly = false,
  pullVariant = 1,
  compact = false,
  greeting = "thank you",
  milestoneNumber = "1000",
}: ThankYou1000Props) {
  const shouldReduceMotion = useReducedMotion() ?? false
  const [internalTheme, setInternalTheme] = useState<"light" | "dark">(initialTheme)
  const currentTheme = theme ?? internalTheme
  const isDark = currentTheme === "dark"

  const [fallbackMode, setFallbackMode] = useState(false)
  const [isComplete, setIsComplete] = useState(embedded)

  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const themeTargetRef = useRef(isDark ? 0 : 1)
  themeTargetRef.current = isDark ? 0 : 1
  const reducedRef = useRef(shouldReduceMotion)
  reducedRef.current = shouldReduceMotion
  const replayRef = useRef<(() => void) | null>(null)

  const handleToggleTheme = useCallback(() => {
    const next = currentTheme === "dark" ? "light" : "dark"
    if (theme === undefined) setInternalTheme(next)
    onThemeChange?.(next)
  }, [currentTheme, theme, onThemeChange])

  useEffect(() => {
    ensureFonts()
  }, [])

  // Include GLSL strings in effect deps so Next.js Fast Refresh recompiles shaders cleanly
  const simSrc = SIM_FRAG_BODY
  const baseSrc = BASE_FRAG_BODY
  const heartVertSrc = HEART_VERT
  const heartFragSrc = HEART_FRAG_BODY
  const glazeSrc = GLAZE_FRAG_BODY
  const dropsSrc = DROPS_FRAG_BODY

  useEffect(() => {
    const wrapper = wrapperRef.current
    const canvas = canvasRef.current
    if (!wrapper || !canvas) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: false,
        antialias: true,
        powerPreference: "high-performance",
      })
    } catch (err) {
      console.error("[ThankYou1000] WebGL renderer init failed:", err)
      setFallbackMode(true)
      return
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    renderer.setPixelRatio(dpr)
    renderer.autoClear = false

    const gl = renderer.getContext()
    const isWebGL2 = renderer.capabilities.isWebGL2
    const canFloatRT =
      isWebGL2
        ? !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float")
        : !!gl.getExtension("OES_texture_half_float") && !!gl.getExtension("OES_texture_half_float_linear")
    let usePacked16 = !canFloatRT

    const makeWaveRT = (w: number, h: number, packed: boolean) => {
      const rt = new THREE.WebGLRenderTarget(w, h, {
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        minFilter: packed ? THREE.NearestFilter : THREE.LinearFilter,
        magFilter: packed ? THREE.NearestFilter : THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: packed ? THREE.UnsignedByteType : THREE.HalfFloatType,
        depthBuffer: false,
        stencilBuffer: false,
      })
      return rt
    }

    let simW = 400
    let simH = 240
    let rtA = makeWaveRT(simW, simH, usePacked16)
    let rtB = makeWaveRT(simW, simH, usePacked16)

    // Probe packed-fallback if HalfFloat framebuffer is incomplete
    if (!usePacked16) {
      const prev = renderer.getRenderTarget()
      renderer.setRenderTarget(rtA)
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER)
      renderer.setRenderTarget(prev)
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        rtA.dispose()
        rtB.dispose()
        usePacked16 = true
        rtA = makeWaveRT(simW, simH, true)
        rtB = makeWaveRT(simW, simH, true)
      }
    }

    const clearPackedTarget = (rt: THREE.WebGLRenderTarget) => {
      const prev = renderer.getRenderTarget()
      renderer.setRenderTarget(rt)
      if (!usePacked16) {
        gl.clearColor(0, 0, 0, 0)
      } else {
        // Bypass Three.js ColorManagement sRGB->linear conversion on raw packed signed bytes!
        gl.clearColor(127 / 255, 128 / 255, 127 / 255, 128 / 255)
      }
      gl.clear(gl.COLOR_BUFFER_BIT)
      renderer.setRenderTarget(prev)
    }
    clearPackedTarget(rtA)
    clearPackedTarget(rtB)

    const pDef = usePacked16 ? "#define PACKED_16 1\n" : ""

    const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const quadGeo = new THREE.PlaneGeometry(2, 2)

    const numTex = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat)
    numTex.needsUpdate = true
    const greetTex = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat)
    greetTex.needsUpdate = true

    const impUniforms = Array.from({ length: 8 }, () => new THREE.Vector4())
    const dirUniforms = Array.from({ length: 8 }, () => new THREE.Vector2())
    const dropPosU = Array.from({ length: MAX_FALLING }, () => new THREE.Vector4())
    const dropMetaU = Array.from({ length: MAX_FALLING }, () => new THREE.Vector4())
    const splashU = Array.from({ length: MAX_SPLASH }, () => new THREE.Vector4())
    const pendantU = Array.from({ length: MAX_PENDANTS }, () => new THREE.Vector4())
    const pendantMetaU = Array.from({ length: MAX_PENDANTS }, () => new THREE.Vector4())
    const returnSrcU = Array.from({ length: 4 }, () => new THREE.Vector2(0.5, 0.5))
    const returnDstU = Array.from({ length: 4 }, () => new THREE.Vector2(0.5, 0.7))
    const digitTopU = Array.from({ length: 4 }, () => new THREE.Vector2(0.5, 0.5))
    const greetBotU = Array.from({ length: 8 }, () => new THREE.Vector2(0.3, 0.7))
    const greetTopU = Array.from({ length: 8 }, () => new THREE.Vector2(0.3, 0.78))
    const numRimU = Array.from({ length: 8 }, () => new THREE.Vector2(0.5, 0.52))

    const simMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VERT,
      fragmentShader: `${pDef}${simSrc}`,
      uniforms: {
        uPrevState: { value: rtA.texture },
        uNumField: { value: numTex },
        uGreetField: { value: greetTex },
        uTexel: { value: new THREE.Vector2(1 / simW, 1 / simH) },
        uAspect: { value: 16 / 9 },
        uDamping: { value: 0.966 },
        uTension: { value: 0.44 },
        uImpulseCount: { value: 0 },
        uImpulses: { value: impUniforms },
        uImpulseDirs: { value: dirUniforms },
      },
      depthTest: false,
      depthWrite: false,
    })

    const baseMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VERT,
      fragmentShader: `${pDef}${baseSrc}`,
      uniforms: {
        uNumField: { value: numTex },
        uGreetField: { value: greetTex },
        uWave: { value: rtA.texture },
        uFieldSize: { value: new THREE.Vector2(640, 360) },
        uSimSize: { value: new THREE.Vector2(simW, simH) },
        uSimTexel: { value: new THREE.Vector2(1 / simW, 1 / simH) },
        uAspect: { value: 16 / 9 },
        uPxUv: { value: 1 / 720 },
        uTime: { value: 0 },
        uThemeMix: { value: themeTargetRef.current },
        uMotionScale: { value: reducedRef.current ? 0.15 : 1 },
        uFill: { value: embedded ? 1.0 : 0.0 },
        uGreetInk: { value: 1.0 },
        uReturnProg: { value: 0.0 },
        uRefillOriginU: { value: 0.38 },
        uGreetBounds: { value: new THREE.Vector4(0.1, 0.5, 0.65, 0.8) },
        uNumBotV: { value: 0.2 },
        uNumTopV: { value: 0.6 },
        uImpactU: { value: 0.3 },
        uImpactPulse: { value: 0 },
      },
      depthTest: false,
      depthWrite: false,
    })

    const heartInstGeo = new THREE.InstancedBufferGeometry()
    heartInstGeo.index = quadGeo.index
    heartInstGeo.setAttribute("position", quadGeo.getAttribute("position"))

    const heartMat = new THREE.ShaderMaterial({
      vertexShader: `${pDef}${heartVertSrc}`,
      fragmentShader: `${pDef}${heartFragSrc}`,
      uniforms: {
        uAspect: { value: 16 / 9 },
        uTime: { value: 0 },
        uMotionScale: { value: reducedRef.current ? 0.15 : 1 },
        uDrainFade: { value: 1.0 },
        uReturnProg: { value: 0.0 },
        uPullOnly: { value: pullOnly ? 1.0 : 0.0 },
        uPullVariant: { value: pullVariant },
        uReturnSrc: { value: returnSrcU },
        uReturnDst: { value: returnDstU },
        uDigitTop: { value: digitTopU },
        uGreetBounds: { value: new THREE.Vector4(0.1, 0.5, 0.65, 0.8) },
        uWave: { value: rtA.texture },
        uSimTexel: { value: new THREE.Vector2(1 / simW, 1 / simH) },
        uSimSize: { value: new THREE.Vector2(simW, simH) },
        uNumField: { value: numTex },
        uFieldSize: { value: new THREE.Vector2(640, 360) },
        uThemeMix: { value: themeTargetRef.current },
        uFill: { value: embedded ? 1.0 : 0.0 },
        uNumBotV: { value: 0.2 },
        uNumTopV: { value: 0.6 },
        uImpactU: { value: 0.3 },
        uImpactPulse: { value: 0 },
      },
      transparent: true,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation,
      depthTest: false,
      depthWrite: false,
    })

    const glazeMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VERT,
      fragmentShader: `${pDef}${glazeSrc}`,
      uniforms: {
        uNumField: { value: numTex },
        uWave: { value: rtA.texture },
        uFieldSize: { value: new THREE.Vector2(640, 360) },
        uSimSize: { value: new THREE.Vector2(simW, simH) },
        uSimTexel: { value: new THREE.Vector2(1 / simW, 1 / simH) },
        uTime: { value: 0 },
        uThemeMix: { value: themeTargetRef.current },
        uMotionScale: { value: reducedRef.current ? 0.15 : 1 },
        uFill: { value: embedded ? 1.0 : 0.0 },
        uNumBotV: { value: 0.2 },
        uNumTopV: { value: 0.6 },
        uImpactU: { value: 0.3 },
        uImpactPulse: { value: 0 },
      },
      transparent: true,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation,
      depthTest: false,
      depthWrite: false,
    })

    const dropsMat = new THREE.ShaderMaterial({
      vertexShader: FULL_VERT,
      fragmentShader: `${pDef}${dropsSrc}`,
      uniforms: {
        uNumField: { value: numTex },
        uFieldSize: { value: new THREE.Vector2(640, 360) },
        uAspect: { value: 16 / 9 },
        uPxUv: { value: 1 / 720 },
        uTime: { value: 0 },
        uThemeMix: { value: themeTargetRef.current },
        uReturnProg: { value: 0.0 },
        uPullVariant: { value: pullVariant },
        uFill: { value: embedded || pullOnly ? 1.0 : 0.0 },
        uNumBotV: { value: 0.2 },
        uNumTopV: { value: 0.6 },
        uReturnSrc: { value: returnSrcU },
        uReturnDst: { value: returnDstU },
        uDigitTop: { value: digitTopU },
        uGreetBot: { value: greetBotU },
        uGreetTop: { value: greetTopU },
        uNumRim: { value: numRimU },
        uGreetBounds: { value: new THREE.Vector4(0.1, 0.5, 0.65, 0.8) },
        uPendants: { value: pendantU },
        uPendantMeta: { value: pendantMetaU },
        uUserDrag: { value: new THREE.Vector4(0.5, 0.7, 0.5, 0.65) },
        uUserDragOn: { value: 0 },
        uDropPos: { value: dropPosU },
        uDropMeta: { value: dropMetaU },
        uSplash: { value: splashU },
      },
      transparent: true,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation,
      depthTest: false,
      depthWrite: false,
    })

    const simScene = new THREE.Scene()
    simScene.add(new THREE.Mesh(quadGeo, simMat))

    const mainScene = new THREE.Scene()
    const baseMesh = new THREE.Mesh(quadGeo, baseMat)
    baseMesh.renderOrder = 0
    const heartMesh = new THREE.Mesh(heartInstGeo, heartMat)
    heartMesh.renderOrder = 1
    heartMesh.frustumCulled = false
    const glazeMesh = new THREE.Mesh(quadGeo, glazeMat)
    glazeMesh.renderOrder = 2
    const dropsMesh = new THREE.Mesh(quadGeo, dropsMat)
    dropsMesh.renderOrder = 3
    mainScene.add(baseMesh, heartMesh, glazeMesh, dropsMesh)

    // Runtime state
    let fields: SceneFields | null = null
    let currentNumTex: THREE.DataTexture = numTex
    let currentGreetTex: THREE.DataTexture = greetTex
    let viewW = 1280
    let viewH = 720
    let aspect = 16 / 9
    let themeMix = themeTargetRef.current

    // Start completely EMPTY flat muted gray "1000" & FULL cobalt "thank you" (or full "1000" in pullOnly loop mode)
    let fillCurrent = embedded || reducedRef.current || pullOnly ? 1.0 : 0.0
    let fillTarget = embedded || reducedRef.current || pullOnly ? 1.0 : 0.0
    let greetInk = pullOnly ? 0.0 : 1.0
    let returnProg = 0.0
    let holdTimer = 0.0
    let refillRippled = false
    let cyclePhase: "filling" | "holding" | "returning" = pullOnly ? "returning" : "filling"
    let drainFade = 1.0
    let simCycleId = 0
    // Brief opening beat so empty muted "1000" reads before the first drops fall
    let introDelay = embedded || reducedRef.current ? 0 : 0.28
    let emittedCount = 0
    let impactU = 0.25
    let impactPulse = 0
    let dropIndex = 0
    let arrivedCount = 0
    let inFlightAuto = 0
    let lastComplete = embedded || reducedRef.current
    let simTimeSec = 0
    let usedSlots: boolean[] = []
    let reservedSlots: boolean[] = []
    let firstLayerDropped: boolean[] = [false, false, false, false]
    // Strictly bottom-to-top fill order: fill bottom layer first, then stack upward.
    let fillOrder: number[] = []
    let reservedCursor = 0
    let centerArr = new Float32Array(0)
    let centerAttr: THREE.InstancedBufferAttribute | null = null
    let spawnArr = new Float32Array(0)
    let spawnAttr: THREE.InstancedBufferAttribute | null = null

    const settleHeartAtSlot = (
      slotIdx: number,
      landU: number,
      landV: number,
      nowSec: number,
      tgtU = landU,
      tgtV = landV,
    ) => {
      if (!fields || !spawnAttr || !centerAttr) return
      if (slotIdx < 0 || slotIdx >= fields.heartCount || usedSlots[slotIdx]) return
      usedSlots[slotIdx] = true
      reservedSlots[slotIdx] = true
      arrivedCount++
      spawnArr[slotIdx * 3] = landU
      spawnArr[slotIdx * 3 + 1] = landV
      spawnArr[slotIdx * 3 + 2] = nowSec
      centerArr[slotIdx * 2] = tgtU
      centerArr[slotIdx * 2 + 1] = tgtV
      centerAttr.needsUpdate = true
      spawnAttr.needsUpdate = true
    }

    const findBottomSlotForAnchor = (preferredU: number): number => {
      if (!fields) return -1
      const botBandV = fields.numBotV + (fields.numTopV - fields.numBotV) * 0.22
      let bestIdx = -1
      let bestScore = Infinity
      for (let k = 0; k < fields.heartCount; k++) {
        if (reservedSlots[k] || usedSlots[k]) continue
        const hu = fields.heartData[k * 8]
        const hv = fields.heartData[k * 8 + 1]
        if (hv > botBandV) continue
        const score = Math.abs(hu - preferredU) * 1.4 + (hv - fields.numBotV) * 0.55
        if (score < bestScore) {
          bestScore = score
          bestIdx = k
        }
      }
      return bestIdx
    }

    const resetHeartsToEmpty = () => {
      simCycleId++
      arrivedCount = 0
      inFlightAuto = 0
      reservedCursor = 0
      firstLayerDropped = [false, false, false, false]
      if (!fields) return
      usedSlots = new Array(fields.heartCount).fill(false)
      reservedSlots = new Array(fields.heartCount).fill(false)
      for (let i = 0; i < fields.heartCount; i++) {
        centerArr[i * 2] = fields.heartData[i * 8]
        centerArr[i * 2 + 1] = fields.heartData[i * 8 + 1]
        spawnArr[i * 3] = fields.heartData[i * 8]
        spawnArr[i * 3 + 1] = fields.heartData[i * 8 + 1]
        spawnArr[i * 3 + 2] = -999.0
      }
      if (centerAttr) centerAttr.needsUpdate = true
      if (spawnAttr) spawnAttr.needsUpdate = true
    }

    // Pick the lowest unfilled horizontal layer first, preferring the slot horizontally
    // closest to the dropping letter anchor so hearts stack cleanly bottom -> top with minimal travel!
    const reserveNextSlot = (preferredU: number): number => {
      if (!fields) return -1
      let minV = Infinity
      for (let k = 0; k < fillOrder.length; k++) {
        const idx = fillOrder[k]
        if (reservedSlots[idx] || usedSlots[idx]) continue
        const hv = fields.heartData[idx * 8 + 1]
        if (hv < minV) minV = hv
      }
      if (!Number.isFinite(minV)) return -1
      const rowBand = fields.uniformSizeUv * 0.8
      let bestIdx = -1
      let bestScore = Infinity
      for (let k = 0; k < fillOrder.length; k++) {
        const idx = fillOrder[k]
        if (reservedSlots[idx] || usedSlots[idx]) continue
        const hu = fields.heartData[idx * 8]
        const hv = fields.heartData[idx * 8 + 1]
        if (hv > minV + rowBand) continue
        const score = (hv - minV) * 8.0 + Math.abs(hu - preferredU) * 0.25
        if (score < bestScore) {
          bestScore = score
          bestIdx = idx
        }
      }
      if (bestIdx < 0) return -1
      reservedSlots[bestIdx] = true
      reservedCursor++
      return bestIdx
    }

    const activateNearestOpenSlot = (hitU: number, hitV: number, nowSec: number) => {
      if (!fields || arrivedCount >= fields.heartCount) return
      const slotIdx = reserveNextSlot(hitU)
      if (slotIdx < 0) return
      const tgtU = fields.heartData[slotIdx * 8]
      const tgtV = fields.heartData[slotIdx * 8 + 1]
      settleHeartAtSlot(slotIdx, tgtU, tgtV, nowSec)
      void hitV
    }

    const pendants: PendantState[] = [
      { clock: 0.0, period: 0.78, delay: 0.0, active: true },
      { clock: 0.0, period: 0.86, delay: 0.18, active: true },
      { clock: 0.0, period: 0.82, delay: 0.36, active: true },
      { clock: 0.0, period: 0.74, delay: 0.54, active: true },
    ]

    const falling: FallingDrop[] = Array.from({ length: MAX_FALLING }, () => ({
      active: false,
      u: 0.3,
      v: 0.7,
      startU: 0.3,
      startV: 0.7,
      targetU: 0.3,
      targetV: 0.3,
      entryV: 0.5,
      floorV: 0.25,
      phase: 0,
      splashed: false,
      vx: 0,
      vy: 0,
      radius: 0.010,
      age: 0,
      sinkAge: 0,
      tilt: 0,
      trail: 0,
      anchorIdx: -1,
      targetSlot: -1,
      cycleId: 0,
      isUser: false,
    }))
    const splashes: SplashDrop[] = []
    const impulseQueue: Array<{
      u: number
      v: number
      radius: number
      strength: number
      dx: number
      dy: number
    }> = []

    let dragActive = false
    let dragAnchorU = 0.5
    let dragAnchorV = 0.7
    let dragTipU = 0.5
    let dragTipV = 0.65
    let dragAge = 0
    let lastPtrU = -1
    let lastPtrV = -1

    const hitSample = (u: number, v: number, numOnly = false): boolean => {
      if (!fields) return false
      const x = Math.min(fields.fieldW - 1, Math.max(0, Math.floor(u * fields.fieldW)))
      const y = Math.min(fields.fieldH - 1, Math.max(0, Math.floor(v * fields.fieldH)))
      const m = numOnly ? fields.numHitMask : fields.hitMask
      return m[y * fields.fieldW + x] === 1
    }

    const pushWave = (u: number, v: number, radius: number, strength: number, dx = 0, dy = 1) => {
      const len = Math.hypot(dx, dy) || 1
      impulseQueue.push({ u, v, radius, strength, dx: dx / len, dy: dy / len })
    }

    const spawnDrop = (
      u: number,
      v: number,
      radius: number,
      targetSlot: number,
      isUser: boolean,
      targetU = u,
      targetV = 0.25,
      entryV = 0.5,
      floorV = 0.25,
      anchorIdx = -1,
    ) => {
      const slot = falling.find((d) => !d.active)
      if (!slot) return false
      slot.active = true
      slot.u = u
      slot.v = v
      slot.startU = u
      slot.startV = v
      slot.targetU = targetU
      slot.targetV = targetV
      slot.entryV = entryV
      slot.floorV = floorV
      slot.phase = 0
      slot.splashed = false
      slot.vx = 0
      // Match downward velocity at release so pendant -> free-fall has zero stall/snap!
      slot.vy = isUser ? -0.04 : -0.055
      slot.radius = radius
      slot.age = 0
      slot.sinkAge = 0
      slot.tilt = 0
      slot.trail = 0
      slot.anchorIdx = anchorIdx
      slot.targetSlot = targetSlot
      slot.cycleId = simCycleId
      slot.isUser = isUser
      return true
    }

    const emitSplash = (u: number, v: number, n: number, power = 1) => {
      for (let i = 0; i < n; i++) {
        if (splashes.length >= MAX_SPLASH) splashes.shift()
        const side = (i / Math.max(1, n - 1) - 0.5) * 2
        const ang = Math.PI * 0.5 - side * (0.45 + Math.random() * 0.4) + (Math.random() - 0.5) * 0.2
        const spd = (0.095 + Math.random() * 0.095) * power
        splashes.push({
          u: u + (Math.random() - 0.5) * 0.008,
          v: v + 0.008,
          vx: (Math.cos(ang) * spd) / Math.max(0.45, aspect),
          vy: Math.sin(ang) * spd,
          radius: 0.0021 + Math.random() * 0.0014,
          life: 0,
          maxLife: 0.34 + Math.random() * 0.18,
        })
      }
    }

    const rebuildFields = () => {
      if (viewW < 8 || viewH < 8) return
      // Invalidate all in-flight drops/pendants from the previous layout so stale top-row
      // hearts can NEVER land onto a freshly reset empty "1000"!
      simCycleId++
      for (let k = 0; k < MAX_FALLING; k++) {
        falling[k].active = false
        dropPosU[k].w = 0
      }
      splashes.length = 0
      const baseInitPeriods = [0.78, 0.86, 0.82, 0.74]
      for (let pIdx = 0; pIdx < MAX_PENDANTS; pIdx++) {
        pendants[pIdx].clock = 0
        pendants[pIdx].period = baseInitPeriods[pIdx % 4]
        pendants[pIdx].delay = pIdx * 0.18
        pendantU[pIdx].set(0, 0, 0, 0)
      }
      const next = buildSceneFields(greeting, milestoneNumber, viewW, viewH, embedded)
      fields = next

      const newNumTex = new THREE.DataTexture(
        next.numBytes,
        next.fieldW,
        next.fieldH,
        THREE.RGBAFormat,
        THREE.UnsignedByteType,
      )
      newNumTex.wrapS = THREE.ClampToEdgeWrapping
      newNumTex.wrapT = THREE.ClampToEdgeWrapping
      newNumTex.minFilter = THREE.LinearFilter
      newNumTex.magFilter = THREE.LinearFilter
      newNumTex.flipY = false
      newNumTex.needsUpdate = true

      const newGreetTex = new THREE.DataTexture(
        next.greetBytes,
        next.fieldW,
        next.fieldH,
        THREE.RGBAFormat,
        THREE.UnsignedByteType,
      )
      newGreetTex.wrapS = THREE.ClampToEdgeWrapping
      newGreetTex.wrapT = THREE.ClampToEdgeWrapping
      newGreetTex.minFilter = THREE.LinearFilter
      newGreetTex.magFilter = THREE.LinearFilter
      newGreetTex.flipY = false
      newGreetTex.needsUpdate = true

      if (currentNumTex !== numTex) currentNumTex.dispose()
      if (currentGreetTex !== greetTex) currentGreetTex.dispose()
      currentNumTex = newNumTex
      currentGreetTex = newGreetTex

      simMat.uniforms.uNumField.value = newNumTex
      simMat.uniforms.uGreetField.value = newGreetTex
      baseMat.uniforms.uNumField.value = newNumTex
      baseMat.uniforms.uGreetField.value = newGreetTex
      baseMat.uniforms.uFieldSize.value.set(next.fieldW, next.fieldH)
      baseMat.uniforms.uNumBotV.value = next.numBotV
      baseMat.uniforms.uNumTopV.value = next.numTopV
      baseMat.uniforms.uGreetBounds.value.set(next.greetMinU, next.greetMaxU, next.greetBotV, next.greetTopV)

      heartMat.uniforms.uNumField.value = newNumTex
      heartMat.uniforms.uFieldSize.value.set(next.fieldW, next.fieldH)
      heartMat.uniforms.uNumBotV.value = next.numBotV
      heartMat.uniforms.uNumTopV.value = next.numTopV
      heartMat.uniforms.uGreetBounds.value.set(next.greetMinU, next.greetMaxU, next.greetBotV, next.greetTopV)

      glazeMat.uniforms.uNumField.value = newNumTex
      glazeMat.uniforms.uFieldSize.value.set(next.fieldW, next.fieldH)
      glazeMat.uniforms.uNumBotV.value = next.numBotV
      glazeMat.uniforms.uNumTopV.value = next.numTopV

      dropsMat.uniforms.uNumField.value = newNumTex
      dropsMat.uniforms.uFieldSize.value.set(next.fieldW, next.fieldH)
      dropsMat.uniforms.uGreetBounds.value.set(next.greetMinU, next.greetMaxU, next.greetBotV, next.greetTopV)
      dropsMat.uniforms.uNumBotV.value = next.numBotV
      dropsMat.uniforms.uNumTopV.value = next.numTopV
      // Load exact 't','h','y','u' <-> solid "1000" return anchors + per-digit top rims (1, 0₁, 0₂, 0₃)
      for (let sIdx = 0; sIdx < 4; sIdx++) {
        const ra = next.returnAnchors[sIdx]
        if (ra) {
          returnSrcU[sIdx].set(ra.srcU, ra.srcV)
          returnDstU[sIdx].set(ra.dstU, ra.dstV)
          digitTopU[sIdx].set(ra.digitSrcU, ra.digitSrcV)
        }
      }
      // Load ALL 8 letters of "thank you" (bottom + crown) & ALL 8 solid top-rim points of "1000"
      for (let aIdx = 0; aIdx < 8; aIdx++) {
        const gb = next.greetBotAnchors[aIdx]
        if (gb) greetBotU[aIdx].set(gb.u, gb.v)
        const gt = next.greetTopAnchors[aIdx]
        if (gt) greetTopU[aIdx].set(gt.u, gt.v)
        const nr = next.numRimAnchors[aIdx]
        if (nr) numRimU[aIdx].set(nr.u, nr.v)
      }
      baseMat.uniforms.uRefillOriginU.value = returnDstU[2].x

      // Pack instanced heart attributes (dynamic aSpawn keeps exact 1-drop = 1-heart!)
      const centers = new Float32Array(next.heartCount * 2)
      const metas = new Float32Array(next.heartCount * 4)
      const phases = new Float32Array(next.heartCount * 2)
      const nextSpawn = new Float32Array(next.heartCount * 3)
      const preFilled = embedded || reducedRef.current || pullOnly
      const nextUsed = new Array(next.heartCount).fill(preFilled)
      for (let i = 0; i < next.heartCount; i++) {
        const o = i * 8
        centers[i * 2] = next.heartData[o]
        centers[i * 2 + 1] = next.heartData[o + 1]
        metas[i * 4] = next.heartData[o + 2]
        metas[i * 4 + 1] = next.heartData[o + 3]
        metas[i * 4 + 2] = next.heartData[o + 4]
        metas[i * 4 + 3] = next.heartData[o + 5]
        phases[i * 2] = next.heartData[o + 6]
        phases[i * 2 + 1] = next.heartData[o + 7]
        nextSpawn[i * 3] = next.heartData[o]
        nextSpawn[i * 3 + 1] = next.heartData[o + 1]
        nextSpawn[i * 3 + 2] = preFilled ? -10.0 : -999.0
      }
      // Pre-sort fillOrder strictly bottom-to-top uniformly across ALL four digits!
      const ord: Array<{ idx: number; score: number }> = []
      const vSpan = Math.max(0.05, next.numTopV - next.numBotV)
      for (let i = 0; i < next.heartCount; i++) {
        const hv = next.heartData[i * 8 + 1]
        const seed = next.heartData[i * 8 + 6]
        ord.push({
          idx: i,
          score: (hv - next.numBotV) / vSpan + (seed - 0.5) * 0.03,
        })
      }
      ord.sort((a, b) => a.score - b.score)
      // Strict bottom-to-top fill ordering across ALL four digits:
      // Bottom layer settles first and stays pinned forever; upper layers stack straight onto it!
      const waveOrd = ord.map((item) => {
        const hv = next.heartData[item.idx * 8 + 1]
        const seed = next.heartData[item.idx * 8 + 6]
        return { idx: item.idx, key: (hv - next.numBotV) / vSpan + (seed - 0.5) * 0.012 }
      })
      waveOrd.sort((a, b) => a.key - b.key)
      fillOrder = waveOrd.map((item) => item.idx)
      reservedSlots = new Array(next.heartCount).fill(preFilled)
      reservedCursor = preFilled ? fillOrder.length : 0

      centerArr = centers
      centerAttr = new THREE.InstancedBufferAttribute(centers, 2)
      centerAttr.setUsage(THREE.DynamicDrawUsage)
      spawnArr = nextSpawn
      usedSlots = nextUsed
      spawnAttr = new THREE.InstancedBufferAttribute(nextSpawn, 3)
      spawnAttr.setUsage(THREE.DynamicDrawUsage)
      arrivedCount = preFilled ? next.heartCount : 0
      inFlightAuto = 0
      if (!preFilled) {
        fillCurrent = 0.0
        fillTarget = 0.0
        greetInk = 1.0
        returnProg = 0.0
        cyclePhase = "filling"
        refillRippled = false
        emittedCount = 0
        dropIndex = 0
        firstLayerDropped = [false, false, false, false]
        introDelay = 0.26
        lastComplete = false
        setIsComplete(false)
      }
      heartInstGeo.setAttribute("aCenter", centerAttr)
      heartInstGeo.setAttribute("aMeta", new THREE.InstancedBufferAttribute(metas, 4))
      heartInstGeo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phases, 2))
      heartInstGeo.setAttribute("aSpawn", spawnAttr)
      heartInstGeo.instanceCount = next.heartCount
    }

    const resize = () => {
      const rect = wrapper.getBoundingClientRect()
      if (rect.width < 8 || rect.height < 8) return
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2)
      const nextViewW = Math.round(rect.width * nextDpr)
      const nextViewH = Math.round(rect.height * nextDpr)
      if (fields && Math.abs(nextViewW - viewW) < 4 && Math.abs(nextViewH - viewH) < 4) {
        return
      }
      renderer.setPixelRatio(nextDpr)
      renderer.setSize(rect.width, rect.height, false)
      viewW = nextViewW
      viewH = nextViewH
      aspect = viewW / Math.max(1, viewH)

      const nextSimW = 400
      const nextSimH = Math.max(160, Math.min(310, Math.round(nextSimW / Math.max(0.55, aspect))))
      if (nextSimW !== simW || nextSimH !== simH) {
        rtA.dispose()
        rtB.dispose()
        simW = nextSimW
        simH = nextSimH
        rtA = makeWaveRT(simW, simH, usePacked16)
        rtB = makeWaveRT(simW, simH, usePacked16)
        clearPackedTarget(rtA)
        clearPackedTarget(rtB)
        simMat.uniforms.uTexel.value.set(1 / simW, 1 / simH)
        baseMat.uniforms.uSimSize.value.set(simW, simH)
        baseMat.uniforms.uSimTexel.value.set(1 / simW, 1 / simH)
        heartMat.uniforms.uSimSize.value.set(simW, simH)
        heartMat.uniforms.uSimTexel.value.set(1 / simW, 1 / simH)
        glazeMat.uniforms.uSimSize.value.set(simW, simH)
        glazeMat.uniforms.uSimTexel.value.set(1 / simW, 1 / simH)
      }

      simMat.uniforms.uAspect.value = aspect
      baseMat.uniforms.uAspect.value = aspect
      baseMat.uniforms.uPxUv.value = 1 / Math.max(200, viewH)
      heartMat.uniforms.uAspect.value = aspect
      dropsMat.uniforms.uAspect.value = aspect
      dropsMat.uniforms.uPxUv.value = 1 / Math.max(200, viewH)

      rebuildFields()
    }

    replayRef.current = () => {
      if (reducedRef.current) return
      simCycleId++
      for (let k = 0; k < MAX_FALLING; k++) {
        falling[k].active = false
        dropPosU[k].w = 0
      }
      splashes.length = 0
      for (let pIdx = 0; pIdx < MAX_PENDANTS; pIdx++) pendantU[pIdx].set(0, 0, 0, 0)
      lastComplete = false
      setIsComplete(false)
      if (fillCurrent > 0.05) {
        cyclePhase = "returning"
        returnProg = 0.0
        refillRippled = false
      } else {
        cyclePhase = "filling"
        fillCurrent = 0.0
        fillTarget = 0.0
        greetInk = 1.0
        returnProg = 0.0
        emittedCount = 0
        dropIndex = 0
        introDelay = 0.22
        resetHeartsToEmpty()
        const initP = [0.78, 0.86, 0.82, 0.74]
        for (let pIdx = 0; pIdx < MAX_PENDANTS; pIdx++) {
          pendants[pIdx].clock = 0
          pendants[pIdx].period = initP[pIdx % 4]
          pendants[pIdx].delay = pIdx * 0.18
        }
      }
      if (fields) {
        pushWave(
          (fields.numMinU + fields.numMaxU) * 0.5,
          fields.numBotV + 0.08,
          0.09,
          -0.85,
          0,
          -1,
        )
      }
    }

    resize()

    let cancelled = false
    if (typeof document !== "undefined" && document.fonts) {
      Promise.allSettled([
        document.fonts.load('700 220px "Geist"'),
        document.fonts.load('italic 500 84px "Newsreader"'),
        document.fonts.ready,
      ]).then(() => {
        if (!cancelled) rebuildFields()
      })
    }

    const ro = new ResizeObserver(resize)
    ro.observe(wrapper)

    // Pointer interactivity: hover waves on "thank you" & "1000", drag to pull Image-2 diagonal heart filament!
    const toUv = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      return {
        u: Math.max(0.01, Math.min(0.99, (clientX - rect.left) / Math.max(1, rect.width))),
        v: Math.max(0.01, Math.min(0.99, 1 - (clientY - rect.top) / Math.max(1, rect.height))),
      }
    }

    const onPointerDown = (e: PointerEvent) => {
      if (embedded) return
      const { u, v } = toUv(e.clientX, e.clientY)
      if (hitSample(u, v, true) && fillCurrent > 0.05) {
        pushWave(u, v, 0.068, -0.96, 0, -1)
        emitSplash(u, v, 5, 0.92)
        impactU = u
        impactPulse = 1.0
        return
      }
      dragActive = true
      dragAnchorU = u
      dragAnchorV = v
      dragTipU = u
      dragTipV = v
      dragAge = 0
      canvas.setPointerCapture(e.pointerId)
    }

    const onPointerMove = (e: PointerEvent) => {
      if (embedded) return
      const { u, v } = toUv(e.clientX, e.clientY)
      if (dragActive) {
        dragTipU = u
        dragTipV = v
        return
      }
      if (lastPtrU >= 0 && hitSample(u, v)) {
        const dx = u - lastPtrU
        const dy = v - lastPtrV
        if (Math.hypot(dx, dy) > 0.002) {
          pushWave(u, v, 0.048, -0.38, dx, dy)
        }
      }
      lastPtrU = u
      lastPtrV = v
    }

    const onPointerUp = (e: PointerEvent) => {
      if (!dragActive) return
      dragActive = false
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
      const { u, v } = toUv(e.clientX, e.clientY)
      const dx = (u - dragAnchorU) * aspect
      const dy = v - dragAnchorV
      const dist = Math.hypot(dx, dy)
      const r = Math.max(0.009, Math.min(0.015, 0.0095 + Math.min(1, dragAge * 1.4) * 0.0055))
      const landU = fields
        ? Math.max(fields.numMinU + 0.02, Math.min(fields.numMaxU - 0.02, dist < 0.01 ? dragAnchorU : u))
        : u
      const landV = fields
        ? fields.numBotV + Math.max(0.02, fillCurrent) * Math.max(0.05, fields.numTopV - fields.numBotV)
        : 0.3
      const userEntryV = fields ? fields.numTopV : 0.55
      const userFloorV = fields ? fields.numBotV + r * 0.95 : 0.25
      spawnDrop(
        landU,
        dist < 0.01 ? dragAnchorV : v,
        r,
        -1,
        true,
        landU,
        landV,
        userEntryV,
        userFloorV,
        -1,
      )
      if (dist > 0.03 && splashes.length < MAX_SPLASH) {
        splashes.push({
          u: dragAnchorU,
          v: dragAnchorV,
          vx: (dragAnchorU - u) * 0.25,
          vy: (dragAnchorV - v) * 0.25 + 0.05,
          radius: 0.0052,
          life: 0,
          maxLife: 0.48,
        })
      }
    }

    const onDoubleClick = () => {
      if (!embedded) replayRef.current?.()
    }

    canvas.addEventListener("pointerdown", onPointerDown)
    canvas.addEventListener("pointermove", onPointerMove)
    canvas.addEventListener("pointerup", onPointerUp)
    canvas.addEventListener("pointercancel", onPointerUp)
    canvas.addEventListener("dblclick", onDoubleClick)

    const onContextLost = (e: Event) => {
      e.preventDefault()
      cancelAnimationFrame(rafId)
    }
    const onContextRestored = () => {
      resize()
      lastTime = performance.now()
      rafId = requestAnimationFrame(render)
    }
    canvas.addEventListener("webglcontextlost", onContextLost)
    canvas.addEventListener("webglcontextrestored", onContextRestored)

    const stepSim = () => {
      simMat.uniforms.uPrevState.value = rtA.texture
      let cnt = 0
      while (cnt < 8 && impulseQueue.length > 0) {
        const imp = impulseQueue.shift()!
        impUniforms[cnt].set(imp.u, imp.v, imp.radius, imp.strength)
        dirUniforms[cnt].set(imp.dx, imp.dy)
        cnt++
      }
      simMat.uniforms.uImpulseCount.value = cnt
      renderer.setRenderTarget(rtB)
      renderer.render(simScene, orthoCam)
      renderer.setRenderTarget(null)
      const swap = rtA
      rtA = rtB
      rtB = swap
    }

    let rafId = 0
    const startTime = performance.now()
    let lastTime = startTime
    let simAccum = 0
    let nextAmbient = startTime * 0.001 + 1.0

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001))
      lastTime = now
      const tSec = (now - startTime) * 0.001
      simTimeSec = tSec

      themeMix += (themeTargetRef.current - themeMix) * (1 - Math.exp(-10.0 * dt))
      impactPulse = Math.max(0, impactPulse - dt * 2.6)
      if (dragActive) dragAge += dt
      if (introDelay > 0) introDelay = Math.max(0, introDelay - dt)

      if (fields) {
        const spanV = Math.max(0.05, fields.numTopV - fields.numBotV)

        if (cyclePhase === "returning") {
          // Overlapped upward 4-stage sequence (3.8s crisp liquid loop):
          //   0.00 -> 0.30  hearts swim UP inside each digit while 5% rim swells (0.02 -> 0.22)
          //   0.05 -> 0.43  trunks erupt off digit apexes right as hearts start rising -> fork -> exact cBez bridges
          //   0.36 -> 0.76  water drains down & "thank you" refills strictly AFTER trunks connect (0.33)
          //   0.61 -> 0.98  bridges vanish first, 5% rim thins, forks zip up, trunks peel right-to-left w/ pointed tails
          returnProg = Math.min(1.0, returnProg + dt / 3.8)
          const fDrain = Math.max(0, Math.min(1, (returnProg - 0.36) / 0.38))
          const sDrain = fDrain * fDrain * fDrain * (fDrain * (fDrain * 6 - 15) + 10)
          fillCurrent = Math.max(0.0, 1.0 - sDrain)
          fillTarget = fillCurrent

          const fInk = Math.max(0, Math.min(1, (returnProg - 0.38) / 0.38))
          greetInk = fInk * fInk * fInk * (fInk * (fInk * 6 - 15) + 10)
          drainFade = 1.0

          if (!refillRippled && returnProg >= 0.38) {
            refillRippled = true
            pushWave(
              (fields.greetMinU + fields.greetMaxU) * 0.5,
              (fields.greetBotV + fields.greetTopV) * 0.5,
              0.10,
              -0.88,
              0,
              1,
            )
            pushWave(
              (fields.numMinU + fields.numMaxU) * 0.5,
              fields.numTopV - 0.06,
              0.11,
              -0.80,
              0,
              1,
            )
          }
          if (returnProg >= 1.0) {
            if (pullOnly) {
              // Continuous pull-only preview: brief clean empty "1000" + refilled "thank you" beat (no dry floating hearts!)
              cyclePhase = "holding"
              holdTimer = 0.50
              returnProg = 0.0
              fillCurrent = 0.0
              fillTarget = 0.0
              greetInk = 1.0
              refillRippled = false
              if (fields) {
                for (let k = 0; k < fields.heartCount; k++) {
                  spawnArr[k * 3 + 2] = -999.0
                }
                if (spawnAttr) spawnAttr.needsUpdate = true
              }
            } else {
              cyclePhase = "filling"
              returnProg = 0.0
              fillCurrent = 0.0
              fillTarget = 0.0
              greetInk = 1.0
              refillRippled = false
              introDelay = 0.28
              emittedCount = 0
              dropIndex = 0
              lastComplete = false
              setIsComplete(false)
              resetHeartsToEmpty()
              splashes.length = 0
              for (let k = 0; k < MAX_FALLING; k++) {
                falling[k].active = false
                dropPosU[k].w = 0
              }
              const loopP = [0.78, 0.86, 0.82, 0.74]
              for (let pIdx = 0; pIdx < MAX_PENDANTS; pIdx++) {
                pendants[pIdx].clock = 0
                pendants[pIdx].period = loopP[pIdx % 4]
                pendants[pIdx].delay = pIdx * 0.18
                pendantU[pIdx].set(0, 0, 0, 0)
              }
            }
          }
        } else if (cyclePhase === "holding") {
          drainFade = 1.0
          if (pullOnly) {
            fillCurrent = 0.0
            fillTarget = 0.0
            greetInk = 1.0
          } else {
            fillCurrent += (1.0 - fillCurrent) * (1 - Math.exp(-7.0 * dt))
            greetInk += (0.0 - greetInk) * (1 - Math.exp(-7.5 * dt))
          }
          for (let pIdx = 0; pIdx < MAX_PENDANTS; pIdx++) {
            pendantU[pIdx].w *= Math.exp(-12.0 * dt)
            if (pendantU[pIdx].w < 0.001) pendantU[pIdx].set(0, 0, 0, 0)
          }
          holdTimer -= dt
          if (holdTimer <= 0) {
            cyclePhase = "returning"
            returnProg = 0.0
            refillRippled = false
            if (pullOnly) {
              fillCurrent = 1.0
              fillTarget = 1.0
              greetInk = 0.0
              if (fields) {
                for (let k = 0; k < fields.heartCount; k++) {
                  spawnArr[k * 3 + 2] = -10.0
                }
                if (spawnAttr) spawnAttr.needsUpdate = true
              }
            }
            splashes.length = 0
            for (let k = 0; k < MAX_FALLING; k++) {
              falling[k].active = false
              dropPosU[k].w = 0
            }
            for (let pIdx = 0; pIdx < MAX_PENDANTS; pIdx++) pendantU[pIdx].set(0, 0, 0, 0)
          }
        } else {
          drainFade = 1.0
          if (!embedded && !reducedRef.current && fillTarget >= 0.96 && fillTarget < 1.0) {
            fillTarget = Math.min(1.0, fillTarget + dt * 0.30)
          }
          fillCurrent += (fillTarget - fillCurrent) * (1 - Math.exp(-5.2 * dt))
          const targetGreetInk = embedded || reducedRef.current ? 1.0 : Math.max(0.0, 1.0 - fillCurrent)
          greetInk += (targetGreetInk - greetInk) * (1 - Math.exp(-6.0 * dt))
          if (
            !embedded &&
            !reducedRef.current &&
            fillTarget >= 0.999 &&
            fillCurrent >= 0.985
          ) {
            cyclePhase = "holding"
            holdTimer = 0.35
          }
        }

        // Multiple calm, staggered vertical streams across "thank you" ('h', 'n', 'y', 'u'):
        // each drop falls dead-vertically, splashes into the rising pool, and raises water + hearts uniformly!
        if (!reducedRef.current && !pullOnly && cyclePhase === "filling" && introDelay <= 0) {
          // Stop forming new hanging ink drops slightly before "thank you" drains dry so pale text never holds dark beads
          const hasMore = !embedded && fillTarget < 0.96 && greetInk > 0.08
          for (let i = 0; i < MAX_PENDANTS; i++) {
            const p = pendants[i]
            const anc = fields.dripAnchors[i]
            if (!anc || anc.entryV < 0 || (!hasMore && !embedded)) {
              pendantU[i].w *= Math.exp(-12.0 * dt)
              if (pendantU[i].w < 0.001) pendantU[i].set(0, 0, 0, 0)
              continue
            }
            if (p.delay > 0) {
              p.delay = Math.max(0, p.delay - dt)
              pendantU[i].set(0, 0, 0, 0)
              continue
            }

            // Keep p.period locked throughout each cycle so drops NEVER stall or yank backward when "1000" finishes!
            p.clock += dt

            const cyc = Math.min(1, p.clock / Math.max(0.2, p.period))
            const swell = cyc < 0.56 ? Math.pow(cyc / 0.56, 0.74) : 1
            const stretch = cyc > 0.44 ? (cyc - 0.44) / 0.56 : 0
            // Plump glossy falling hearts matching settled heart scale inside "1000"
            const dropBaseR = fields.uniformSizeUv * 0.96
            const rP = dropBaseR * (0.46 + 0.54 * swell)
            // Short natural pendant stretch scaled to heart radius (zero dangling wire!)
            const dropV = anc.v - rP * (0.98 + swell * 0.20) - stretch * stretch * rP * 0.42

            // Mix centered and subtle side-lobe attachments so nothing looks weirdly skewed
            const sidePattern = [0, 1, -1, 0]
            const side = sidePattern[i % 4]
            const lobeOffU = (-side * rP * 0.24) / Math.max(0.35, aspect)
            const dropU = anc.u + lobeOffU

            pendantU[i].set(anc.u, anc.v, dropV, rP)
            pendantMetaU[i].set(stretch, 1.0, anc.stemR, lobeOffU)

            if (p.clock >= p.period) {
              p.clock = 0
              const basePeriods = [0.64, 0.74, 0.69, 0.60]
              const calmPeriods = [0.95, 1.08, 1.00, 0.90]
              const rampMul = emittedCount < 4 ? 1.08 : 1.0
              p.period = hasMore
                ? basePeriods[i % 4] * rampMul
                : embedded
                  ? 2.05 + i * 0.34
                  : calmPeriods[i % 4]
              const dropR = dropBaseR
              emittedCount++

              // First heart from each anchor falls straight to the bottom layer and STAYS there!
              let pinSlot = -1
              let tgtU = dropU
              let tgtV = Math.max(fields.numBotV + 0.025, fields.numTopV - 0.045)
              if (!embedded && !firstLayerDropped[i]) {
                const candidate = findBottomSlotForAnchor(dropU)
                if (candidate >= 0) {
                  pinSlot = candidate
                  reservedSlots[pinSlot] = true
                  tgtU = fields.heartData[pinSlot * 8]
                  tgtV = fields.heartData[pinSlot * 8 + 1]
                  firstLayerDropped[i] = true
                }
              }
              const ok = spawnDrop(
                dropU,
                dropV - dropR * 0.08,
                dropR,
                pinSlot,
                false,
                tgtU,
                tgtV,
                anc.entryV,
                tgtV,
                i,
              )
              if (!ok && pinSlot >= 0) {
                reservedSlots[pinSlot] = false
                firstLayerDropped[i] = false
              }
            }
          }
        } else if (reducedRef.current) {
          for (let i = 0; i < MAX_PENDANTS; i++) {
            const anc = fields.dripAnchors[i]
            if (anc && anc.entryV >= 0) {
              pendantU[i].set(anc.u, anc.v, anc.v - 0.016, 0.0094)
              pendantMetaU[i].set(0.24, 1.0, anc.stemR, 0)
            } else {
              pendantU[i].set(0, 0, 0, 0)
            }
          }
        } else {
          for (let i = 0; i < MAX_PENDANTS; i++) pendantU[i].set(0, 0, 0, 0)
        }

        // Strict orthogonal Newtonian physics:
        // Phase 0: Vertical gravity fall (x=const, ay=-g)
        // Phase 1: Vertical descent through water/pillar with liquid drag (x=const)
        // Phase 2: Horizontal roll strictly along shared flat baseline (y=floorV)
        // Phase 3: Vertical buoyancy rise straight up into resting slot (x=targetU)
        for (let i = 0; i < MAX_FALLING; i++) {
          const d = falling[i]
          if (!d.active) {
            dropPosU[i].w = 0
            continue
          }
          d.age += dt
          let metaW = 0.0
          let metaZ = 0.0
          let dropAlpha = 1.0
          let stretchY = 1.0

          const waterSurfaceV = fields.numBotV + Math.max(0.02, fillCurrent) * spanV

          if (d.phase === 0) {
            // Crisp, smooth vertical gravity free-fall — ZERO horizontal velocity, ZERO tilt!
            d.u = d.startU
            d.vy -= 1.45 * dt
            d.v += d.vy * dt
            stretchY = 1.0 + Math.min(0.11, Math.abs(d.vy) * 0.11)
            if (d.v <= d.entryV) {
              d.phase = 1
            }
          } else if (d.phase === 1) {
            d.u = d.startU
            const numStr = milestoneNumber.trim() || "1000"
            let inZeroHole = false
            if (
              !hitSample(d.u, d.v, true) &&
              d.v > fields.numBotV + spanV * 0.14 &&
              d.v < fields.numTopV - spanV * 0.14 &&
              !(d.targetSlot === -1 && fillCurrent > 0.85)
            ) {
              for (let dIdx = 0; dIdx < fields.digitCenters.length; dIdx++) {
                if (numStr[dIdx] !== "0") continue
                const col = fields.digitCenters[dIdx]
                const pad = (col.maxU - col.minU) * 0.18
                if (d.u > col.minU + pad && d.u < col.maxU - pad) {
                  inZeroHole = true
                  break
                }
              }
            }
            // Seamless rim crossover at top entry; keep drops visible through a '0' hollow hole!
            if (inZeroHole) {
              metaW = 0.0
            } else if (d.v > d.entryV - d.radius * 1.4) {
              metaW = 0.5
              metaZ = d.entryV
            } else {
              metaW = 1.0
            }
            const inWater = d.v <= waterSurfaceV + d.radius * 0.32 && !inZeroHole
            if (inWater && !d.splashed) {
              d.splashed = true
              const hitU = Math.max(fields.numMinU + 0.02, Math.min(fields.numMaxU - 0.02, d.u))
              const hitV = Math.max(fields.numBotV + 0.015, Math.min(fields.numTopV - 0.015, waterSurfaceV))
              if (cyclePhase === "filling" && !embedded && d.cycleId === simCycleId && fillTarget < 1.0) {
                const nextFill = fillTarget + (d.isUser ? 0.075 : 1.0 / 24)
                // Ensure Drop 1 creates an unmistakable bottom water pool (no dry splash dots!)
                fillTarget = Math.min(1.0, fillTarget < 0.06 ? Math.max(0.095, nextFill) : nextFill)
              }
              impactU = hitU
              impactPulse = 1.0
              pushWave(hitU, hitV, d.isUser ? 0.095 : 0.078, d.isUser ? -1.0 : -0.90, 0, -1)
              emitSplash(hitU, hitV, d.isUser ? 6 : 4, d.isUser ? 1.15 : 0.94)
              if (d.targetSlot < 0) {
                d.active = false
                dropPosU[i].w = 0
                continue
              }
            }
            // First-layer hearts keep falling visibly through shallow water straight to the bottom & STAY pinned!
            if (d.targetSlot >= 0 && d.splashed) {
              d.vy += (-0.42 - d.vy) * (1 - Math.exp(-8.0 * dt))
              d.v += d.vy * dt
              stretchY = 1.0
              if (d.v <= d.targetV) {
                d.active = false
                dropPosU[i].w = 0
                if (cyclePhase === "filling" && d.cycleId === simCycleId && reservedSlots[d.targetSlot]) {
                  settleHeartAtSlot(d.targetSlot, d.u, d.targetV, simTimeSec, d.targetU, d.targetV)
                }
                continue
              }
            } else {
              d.vy -= 1.65 * dt
              d.v += d.vy * dt
              stretchY = 1.0 + Math.min(0.11, Math.abs(d.vy) * 0.10)
              if (d.v < fields.numBotV - 0.05) {
                if (d.targetSlot >= 0 && cyclePhase === "filling" && d.cycleId === simCycleId && reservedSlots[d.targetSlot]) {
                  settleHeartAtSlot(d.targetSlot, d.u, d.targetV, simTimeSec, d.targetU, d.targetV)
                }
                d.active = false
                dropPosU[i].w = 0
                continue
              }
            }
          } else if (d.phase === 2) {
            // Short horizontal settle strictly along d.targetV inside "1000" — zero vertical jump!
            d.v = d.targetV
            const diffU = d.targetU - d.u
            const dir = Math.sign(diffU)
            const targetVx = dir * Math.min(0.68, Math.max(0.28, Math.abs(diffU) * 4.8))
            d.vx += (targetVx - d.vx) * (1 - Math.exp(-10.0 * dt))
            const step = d.vx * dt
            if (Math.abs(step) >= Math.abs(diffU)) {
              d.u = d.targetU
              d.active = false
              dropPosU[i].w = 0
              if (!d.isUser && d.targetSlot >= 0 && inFlightAuto > 0) inFlightAuto--
              if (cyclePhase === "filling" && d.cycleId === simCycleId && d.targetSlot >= 0 && reservedSlots[d.targetSlot]) {
                settleHeartAtSlot(d.targetSlot, d.targetU, d.targetV, simTimeSec)
                fillTarget = arrivedCount / Math.max(1, fields.heartCount)
              }
              continue
            } else {
              d.u += step
            }
            metaW = 1.0
          } else {
            d.active = false
            dropPosU[i].w = 0
            continue
          }

          const wob = 1 + Math.sin(d.age * 13.0) * 0.026 * Math.exp(-d.age * 6.0)
          dropPosU[i].set(d.u, d.v, d.radius, dropAlpha)
          dropMetaU[i].set(stretchY * wob, 1.0 / (stretchY * wob), metaZ, metaW)
        }

        for (let i = splashes.length - 1; i >= 0; i--) {
          const sp = splashes[i]
          sp.life += dt
          sp.vy -= 1.75 * dt
          sp.u += sp.vx * dt
          sp.v += sp.vy * dt
          if (sp.life >= sp.maxLife || sp.v < -0.05) splashes.splice(i, 1)
        }
        for (let j = 0; j < MAX_SPLASH; j++) {
          const sp = splashes[j]
          if (!sp) {
            splashU[j].w = 0
          } else {
            const left = 1 - sp.life / sp.maxLife
            splashU[j].set(sp.u, sp.v, sp.radius * (0.55 + 0.45 * left), left)
          }
        }

        // Gentle breathing ripples inside watery "thank you" and filled "1000"
        if (!reducedRef.current && now * 0.001 >= nextAmbient) {
          nextAmbient = now * 0.001 + 1.35 + Math.random() * 1.1
          if (fillCurrent > 0.2 && fields.digitCenters.length > 0) {
            const c = fields.digitCenters[Math.floor(Math.random() * fields.digitCenters.length)]
            pushWave(
              c.centerU + (Math.random() - 0.5) * 0.04,
              fields.numBotV + Math.random() * fillCurrent * spanV * 0.85,
              0.064,
              -0.44,
              Math.random() - 0.5,
              Math.random() - 0.5,
            )
          }
          const anc = fields.dripAnchors[Math.floor(Math.random() * fields.dripAnchors.length)]
          pushWave(anc.u, anc.v + 0.03, 0.052, -0.34, 0.4, 0.2)
        }

        const nowDone = fillCurrent >= 0.99
        if (!embedded && nowDone !== lastComplete) {
          lastComplete = nowDone
          setIsComplete(nowDone)
        }
      }

      // Fixed-timestep wave simulation (up to 2 catch-up steps) for uniform fluid motion across 60/120Hz
      const stepDt = 1 / 60
      simAccum = Math.min(stepDt * 2, simAccum + dt)
      let stepped = 0
      while (simAccum >= stepDt) {
        stepSim()
        simAccum -= stepDt
        stepped++
      }
      if (stepped === 0 && impulseQueue.length > 0) {
        stepSim()
      }

      // Bind fresh wave texture & render scene
      baseMat.uniforms.uWave.value = rtA.texture
      baseMat.uniforms.uTime.value = tSec
      baseMat.uniforms.uThemeMix.value = themeMix
      baseMat.uniforms.uMotionScale.value = reducedRef.current ? 0.14 : 1.0
      baseMat.uniforms.uFill.value = fillCurrent
      baseMat.uniforms.uGreetInk.value = greetInk
      baseMat.uniforms.uReturnProg.value = returnProg
      baseMat.uniforms.uImpactU.value = impactU
      baseMat.uniforms.uImpactPulse.value = impactPulse

      heartMat.uniforms.uWave.value = rtA.texture
      heartMat.uniforms.uTime.value = tSec
      heartMat.uniforms.uThemeMix.value = themeMix
      heartMat.uniforms.uMotionScale.value = reducedRef.current ? 0.14 : 1.0
      heartMat.uniforms.uDrainFade.value = drainFade
      heartMat.uniforms.uReturnProg.value = returnProg
      heartMat.uniforms.uFill.value = fillCurrent
      heartMat.uniforms.uImpactU.value = impactU
      heartMat.uniforms.uImpactPulse.value = impactPulse

      glazeMat.uniforms.uWave.value = rtA.texture
      glazeMat.uniforms.uTime.value = tSec
      glazeMat.uniforms.uThemeMix.value = themeMix
      glazeMat.uniforms.uMotionScale.value = reducedRef.current ? 0.14 : 1.0
      glazeMat.uniforms.uFill.value = fillCurrent
      glazeMat.uniforms.uImpactU.value = impactU
      glazeMat.uniforms.uImpactPulse.value = impactPulse

      dropsMat.uniforms.uThemeMix.value = themeMix
      dropsMat.uniforms.uTime.value = tSec
      dropsMat.uniforms.uReturnProg.value = returnProg
      dropsMat.uniforms.uFill.value = fillCurrent
      dropsMat.uniforms.uUserDrag.value.set(dragAnchorU, dragAnchorV, dragTipU, dragTipV)
      dropsMat.uniforms.uUserDragOn.value = dragActive ? Math.min(1, 0.24 + dragAge * 1.2) : 0

      renderer.setRenderTarget(null)
      renderer.clear()
      renderer.render(mainScene, orthoCam)

      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)

    return () => {
      cancelled = true
      cancelAnimationFrame(rafId)
      ro.disconnect()
      canvas.removeEventListener("pointerdown", onPointerDown)
      canvas.removeEventListener("pointermove", onPointerMove)
      canvas.removeEventListener("pointerup", onPointerUp)
      canvas.removeEventListener("pointercancel", onPointerUp)
      canvas.removeEventListener("dblclick", onDoubleClick)
      canvas.removeEventListener("webglcontextlost", onContextLost)
      canvas.removeEventListener("webglcontextrestored", onContextRestored)
      replayRef.current = null
      rtA.dispose()
      rtB.dispose()
      if (currentNumTex !== numTex) currentNumTex.dispose()
      if (currentGreetTex !== greetTex) currentGreetTex.dispose()
      numTex.dispose()
      greetTex.dispose()
      quadGeo.dispose()
      heartInstGeo.dispose()
      simMat.dispose()
      baseMat.dispose()
      heartMat.dispose()
      glazeMat.dispose()
      dropsMat.dispose()
      renderer.dispose()
    }
  }, [greeting, milestoneNumber, embedded, pullOnly, pullVariant, simSrc, baseSrc, heartVertSrc, heartFragSrc, glazeSrc, dropsSrc])

  return (
    <section
      ref={wrapperRef}
      style={{
        ...(isDark ? DARK_TOKENS : LIGHT_TOKENS),
        backgroundColor: "var(--ty-bg)",
      }}
      className={cn(
        "relative w-full overflow-hidden select-none transition-colors duration-300",
        compact ? "h-[520px] sm:h-[600px] min-h-0" : "min-h-dvh flex-1",
        embedded && "min-h-[580px]",
        className,
      )}
    >
      <h1 className="sr-only">
        {greeting} — {milestoneNumber}
      </h1>

      {/* Quiet icon-only replay trigger (top-right, beside theme switch — ZERO bottom text!) */}
      <AnimatePresence>
        {!embedded && !pullOnly && isComplete && !shouldReduceMotion && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="fixed top-2.5 right-12 sm:top-3 sm:right-13 z-50"
          >
            <Button
              variant="unstyled"
              size="none"
              type="button"
              aria-label="Replay fill animation"
              onClick={() => replayRef.current?.()}
              style={{
                backgroundColor: "var(--ty-toggle-bg)",
                borderColor: "var(--ty-toggle-border)",
                color: "var(--ty-toggle-fg)",
              }}
              className="flex size-8 items-center justify-center rounded-full border backdrop-blur-md transition-transform duration-150 ease-out active:scale-[0.95] cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Detached monochrome top-right theme toggle (zero layout footprint) */}
      {!embedded && !hideThemeToggle && (
        <Button
          variant="unstyled"
          size="none"
          type="button"
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          onClick={handleToggleTheme}
          style={{
            backgroundColor: "var(--ty-toggle-bg)",
            borderColor: "var(--ty-toggle-border)",
            color: "var(--ty-toggle-fg)",
          }}
          className="hidden sm:flex fixed top-2.5 right-2.5 sm:top-3 sm:right-3 z-50 size-8 items-center justify-center rounded-full border backdrop-blur-md transition-transform duration-150 ease-out active:scale-[0.95] cursor-pointer"
        >
          {isDark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
        </Button>
      )}

      {!fallbackMode ? (
        <canvas
          ref={canvasRef}
          className={cn(
            "absolute inset-0 h-full w-full block touch-none",
            !embedded && "cursor-crosshair",
          )}
          aria-hidden="true"
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6">
          <div className="w-full max-w-[920px]">
            <p
              style={{
                color: "#0926C8",
                fontFamily: '"Newsreader", "EB Garamond", Georgia, serif',
              }}
              className="text-left text-[clamp(2rem,4.5vw,3.5rem)] italic leading-[1.2]"
            >
              {greeting}
            </p>
            <p
              style={{
                color: isDark ? "#232A38" : "#DDE1E8",
                fontFamily: '"Geist", "Inter", system-ui, sans-serif',
              }}
              className="mt-8 text-center text-[clamp(6rem,22vw,16rem)] font-bold leading-[1.0] tracking-[-0.04em]"
            >
              {milestoneNumber}
            </p>
          </div>
        </div>
      )}
    </section>
  )
}

const PULL_VARIATIONS: Array<{ id: 1 | 2; label: string }> = [
  { id: 1, label: "01 · Spread → Attract → Retract (storyboard match)" },
]

export function ThankYou1000Showcase({
  initialTheme = "light",
}: {
  initialTheme?: "light" | "dark"
}) {
  const [theme, setTheme] = useState<"light" | "dark">(initialTheme)
  const isDark = theme === "dark"

  return (
    <div
      style={{
        ...(isDark ? DARK_TOKENS : LIGHT_TOKENS),
        backgroundColor: "var(--ty-bg)",
        color: "var(--ty-fg)",
      }}
      className="relative w-full min-h-dvh transition-colors duration-300"
    >
      <span
        style={{
          color: isDark ? "rgba(238,241,247,0.56)" : "rgba(23,27,36,0.52)",
        }}
        className="pointer-events-none fixed top-4 left-4 sm:top-5 sm:left-6 z-20 text-[12px] tracking-[0.02em] font-medium"
      >
        {PULL_VARIATIONS[0].label}
      </span>
      <ThankYou1000
        theme={theme}
        onThemeChange={setTheme}
        pullOnly
        pullVariant={1}
      />
    </div>
  )
}

export default ThankYou1000
