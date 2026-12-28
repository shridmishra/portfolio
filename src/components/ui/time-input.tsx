"use client"

import * as React from "react"
import { useState, useEffect, useRef, useCallback, useMemo } from "react"
import { motion, AnimatePresence, useReducedMotion } from "motion/react"
import {
  Sun,
  Moon,
  Pause,
  Play,
  RotateCcw,
  FastForward,
} from "lucide-react"

import { cn } from "@/src/lib/utils"
import { Button } from "@/src/components/ui/button"
import { Input } from "@/src/components/ui/input"

/* ---------------------------------------------------------------------------
 * Types & Public Props
 * ------------------------------------------------------------------------- */

export type TimeUnit = "sec" | "min" | "hr"
export type TimeInputPhase = "idle" | "launching" | "running" | "paused" | "complete"

export interface TimeInputProps {
  className?: string
  /** Controlled theme override */
  theme?: "light" | "dark"
  /** Initial uncontrolled theme */
  initialTheme?: "light" | "dark"
  /** Called when the standalone preview toggle flips themes */
  onThemeChange?: (theme: "light" | "dark") => void
  /** Hide the standalone floating corner theme toggle when embedded */
  embedded?: boolean
  /** Starting numeric amount */
  initialValue?: number
  /** Starting unit */
  initialUnit?: TimeUnit
  /** Fired whenever the user starts a timer */
  onStart?: (totalSeconds: number) => void
  /** Fired when the countdown reaches zero */
  onComplete?: () => void
  /** Fired when the timer is reset back to input mode */
  onReset?: () => void
}

/* ---------------------------------------------------------------------------
 * Sand Slider Logarithmic Duration Scale (15s -> 5m -> 1h @ 26% -> 2h -> 12h @ 62% -> 24h @ 100%)
 * ------------------------------------------------------------------------- */

const SLIDER_ANCHORS: ReadonlyArray<[number, number]> = [
  [0.0, 15],
  [0.14, 300],
  [0.26, 3600],
  [0.35, 7200],
  [0.62, 43200],
  [1.0, 86400],
]

function sliderToSeconds(pos: number): number {
  const s = Math.max(0, Math.min(1, pos))
  let rawSec = 15
  for (let i = 0; i < SLIDER_ANCHORS.length - 1; i++) {
    const [p0, s0] = SLIDER_ANCHORS[i]
    const [p1, s1] = SLIDER_ANCHORS[i + 1]
    if (s <= p1) {
      const t = (s - p0) / Math.max(0.0001, p1 - p0)
      rawSec = Math.exp(Math.log(s0) + (Math.log(s1) - Math.log(s0)) * t)
      break
    }
  }
  if (rawSec < 60) return Math.max(15, Math.round(rawSec / 5) * 5)
  if (rawSec < 600) return Math.round(rawSec / 60) * 60
  if (rawSec < 3600) return Math.round(rawSec / 300) * 300
  if (rawSec < 14400) return Math.round(rawSec / 1800) * 1800
  return Math.round(rawSec / 3600) * 3600
}

function secondsToSlider(totalSeconds: number): number {
  if (totalSeconds <= 15) return 0
  if (totalSeconds >= 86400) return 1
  const logS = Math.log(totalSeconds)
  for (let i = 0; i < SLIDER_ANCHORS.length - 1; i++) {
    const [p0, s0] = SLIDER_ANCHORS[i]
    const [p1, s1] = SLIDER_ANCHORS[i + 1]
    if (totalSeconds <= s1) {
      const t = (logS - Math.log(s0)) / Math.max(0.0001, Math.log(s1) - Math.log(s0))
      return Math.max(0, Math.min(1, p0 + (p1 - p0) * t))
    }
  }
  return 1
}

function secondsToEditableInput(totalSeconds: number): { raw: string; unit: TimeUnit } {
  const safe = Math.max(1, Math.round(totalSeconds))
  if (safe < 60) return { raw: String(safe), unit: "sec" }
  if (safe < 3600) {
    const mins = safe / 60
    return {
      raw: Number.isInteger(mins) ? String(mins) : mins.toFixed(1),
      unit: "min",
    }
  }
  const hrs = safe / 3600
  return {
    raw: Number.isInteger(hrs) ? String(hrs) : hrs.toFixed(1),
    unit: "hr",
  }
}

const MAX_VALUE_BY_UNIT: Record<TimeUnit, number> = {
  sec: 999999,
  min: 99999,
  hr: 9999,
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1]

/* ---------------------------------------------------------------------------
 * Time Formatting & Smooth Continuous Sand Mapping (Zero Discrete Jumps)
 * ------------------------------------------------------------------------- */

function unitMultiplier(unit: TimeUnit): number {
  if (unit === "hr") return 3600
  if (unit === "min") return 60
  return 1
}

function toTotalSeconds(value: number, unit: TimeUnit): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.round(value * unitMultiplier(unit))
}

function formatDurationLabel(totalSeconds: number): string {
  if (totalSeconds <= 0) return "0s"
  if (totalSeconds < 60) return `${totalSeconds} sec`
  if (totalSeconds < 3600) {
    const mins = Math.floor(totalSeconds / 60)
    const secs = totalSeconds % 60
    if (secs === 0) return `${mins.toLocaleString("en-US")} min`
    return `${mins}m ${secs}s`
  }
  if (totalSeconds <= 86400) {
    const hrs = Math.floor(totalSeconds / 3600)
    const mins = Math.floor((totalSeconds % 3600) / 60)
    if (mins === 0) return `${hrs} hr`
    return `${hrs}h ${mins}m`
  }
  const days = Math.floor(totalSeconds / 86400)
  const hrs = Math.floor((totalSeconds % 86400) / 3600)
  if (hrs === 0) return `${days.toLocaleString("en-US")} ${days === 1 ? "day" : "days"}`
  return `${days.toLocaleString("en-US")}d ${hrs}h`
}

function formatCountdown(remainingSeconds: number): string {
  const safe = Math.max(0, remainingSeconds)
  if (safe < 10 && safe > 0) return `${safe.toFixed(1)}s`
  const rounded = Math.ceil(safe)
  const pad = (n: number) => String(n).padStart(2, "0")
  if (rounded > 86400) {
    const days = Math.floor(rounded / 86400)
    const hrs = Math.floor((rounded % 86400) / 3600)
    const mins = Math.floor((rounded % 3600) / 60)
    const secs = rounded % 60
    return `${days}d ${pad(hrs)}:${pad(mins)}:${pad(secs)}`
  }
  const hrs = Math.floor(rounded / 3600)
  const mins = Math.floor((rounded % 3600) / 60)
  const secs = rounded % 60
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`
  return `${pad(mins)}:${pad(secs)}`
}

function formatNumberDisplay(raw: string): string {
  if (!raw) return ""
  const parts = raw.split(".")
  const intPart = parts[0].replace(/^0+(?=\d)/, "") || "0"
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return parts.length > 1 ? `${formattedInt}.${parts[1]}` : formattedInt
}

/** Minimal calm continuous log-space dune factor (0.0 at <=5m -> 0.21 at 1h -> 0.28 at 2h -> 0.40 at 12h -> 0.48 at 24h) */
const DUNE_ANCHORS: ReadonlyArray<[number, number]> = [
  [0, 0.0],
  [300, 0.0],
  [1800, 0.14],
  [3600, 0.21],
  [7200, 0.28],
  [43200, 0.40],
  [64800, 0.45],
  [86400, 0.48],
  [259200, 0.54],
]

function getTargetDuneAmount(totalSeconds: number): number {
  if (totalSeconds <= 300) return 0
  const logS = Math.log(totalSeconds)
  for (let i = 0; i < DUNE_ANCHORS.length - 1; i++) {
    const [s0, v0] = DUNE_ANCHORS[i]
    const [s1, v1] = DUNE_ANCHORS[i + 1]
    if (totalSeconds <= s1) {
      const l0 = Math.log(Math.max(1, s0))
      const l1 = Math.log(Math.max(1, s1))
      const t = Math.max(0, Math.min(1, (logS - l0) / Math.max(0.0001, l1 - l0)))
      const smooth = t * t * (3 - 2 * t)
      return v0 + (v1 - v0) * smooth
    }
  }
  return 1.0
}

function smoothBand(val: number, in0: number, in1: number, out0: number, out1: number): number {
  if (val <= in0 || val >= out1) return 0
  if (val < in1) {
    const t = (val - in0) / Math.max(0.0001, in1 - in0)
    return t * t * (3 - 2 * t)
  }
  if (val > out0) {
    const t = (val - out0) / Math.max(0.0001, out1 - out0)
    return 1 - t * t * (3 - 2 * t)
  }
  return 1
}

/** Continuous epoch coordinate aligned to slider anchors: 15s, 5m, 1h @ 26%, 2h @ 35%, 12h @ 62%, 24h @ 100% */
function getEpochPos(totalSeconds: number): number {
  if (totalSeconds <= 45) return 0
  if (totalSeconds <= 180) return glslSmoothstep(45, 180, totalSeconds)
  if (totalSeconds <= 1800) return 1
  if (totalSeconds <= 4200) return 1 + glslSmoothstep(1800, 4200, totalSeconds)
  if (totalSeconds <= 12600) return 2
  if (totalSeconds <= 21600) return 2 + glslSmoothstep(12600, 21600, totalSeconds)
  if (totalSeconds <= 48600) return 3
  if (totalSeconds <= 61200) return 3 + glslSmoothstep(48600, 61200, totalSeconds)
  return 4
}

/** Real PBR layer visibility derived from epochPos (0 on mid-morph so particles own the stage cleanly) */
function getEpochWeights(epochPos: number, reducedMotion: boolean) {
  const clamped = Math.max(0, Math.min(4, epochPos))
  const idx = Math.min(3, Math.floor(clamped))
  const frac = clamped >= 4 ? 1 : clamped - idx
  const outReal = reducedMotion ? 1 - frac : 1 - glslSmoothstep(0.0, 0.22, frac)
  const inReal = reducedMotion ? frac : glslSmoothstep(0.78, 1.0, frac)
  const cloudAlpha = reducedMotion
    ? 0
    : glslSmoothstep(0.02, 0.16, frac) * (1 - glslSmoothstep(0.76, 0.92, frac))

  const arr = [0, 0, 0, 0, 0]
  if (clamped >= 4) {
    arr[4] = 1
  } else {
    arr[idx] = outReal
    arr[idx + 1] = inReal
  }
  return {
    sundial: arr[0],
    hourglass: arr[1],
    armillary: arr[2],
    caravan: arr[3],
    pyramids: arr[4],
    fromIdx: clamped >= 4 ? 4 : idx,
    toIdx: clamped >= 4 ? 4 : idx + 1,
    frac: clamped >= 4 ? 0 : frac,
    cloudAlpha: clamped >= 4 ? 0 : cloudAlpha,
  }
}

function glslSmoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

function glslGauss(x: number, c: number, w: number): number {
  const d = (x - c) / w
  return Math.exp(-d * d)
}

/** Exact JS mirror of dynamic GLSL ridge geometry (shifts peaks/valleys continuously with fill!) */
function evalDynamicRidgeJS(u: number, fill: number, sA: number): number {
  const pL = 0.14 + (0.24 - 0.14) * glslSmoothstep(0.0, 0.70, fill) + 0.04 * Math.sin(fill * 6.28318)
  const pM = 0.44 + 0.12 * Math.sin(fill * 5.2 - 0.8)
  const pR = 0.74 + 0.14 * glslSmoothstep(0.32, 1.0, fill)
  const hL = (0.026 + 0.014 * Math.sin(fill * 4.4)) * sA
  const hM = 0.018 * glslSmoothstep(0.18, 0.50, fill) * Math.sin(fill * 7.4 - 1.2) * sA
  const hR = (0.018 * glslSmoothstep(0.55, 0.98, fill) + 0.006 * Math.cos(fill * 6.0)) * glslSmoothstep(0.45, 0.92, fill)
  const saddleX = 0.40 + (0.62 - 0.40) * fill
  const saddleAmp = (0.014 + 0.010 * Math.sin(fill * 4.8)) * sA
  const peakL = glslGauss(u, pL, 0.22) * hL
  const peakM = glslGauss(u, pM, 0.19) * hM
  const peakR = glslGauss(u, pR, 0.26) * hR
  const saddle = -glslGauss(u, saddleX, 0.18) * saddleAmp
  return peakL + peakM + peakR + saddle
}

function evalFarCrestY(u: number, a: number): number {
  const sA = glslSmoothstep(0.02, 0.52, a)
  const base = 0.135 + 0.105 * sA
  return base + evalDynamicRidgeJS(u, 0.62, sA)
}

function evalDriftEnvelopeJS(x: number, reach: number, tailW: number, fill: number): number {
  const fullBlend = glslSmoothstep(0.992, 1.0, fill)
  const dEdge = (reach - x) / Math.max(0.08, tailW)
  const e = Math.max(0, Math.min(1, dEdge))
  const q = e * e * e * (e * (e * 6 - 15) + 10)
  const ec = q * q * 0.25 + q * 0.75
  return ec + (1 - ec) * fullBlend
}

function evalLiveRawCrestY(u: number, a: number, disp: number, fill: number): number {
  const reach = 0.10 + (1.0 - 0.10) * fill
  const tailW = 0.22 + (0.31 - 0.22) * fill
  const env = evalDriftEnvelopeJS(u, reach, tailW, fill)
  const ridgeFade = glslSmoothstep(0.45, 0.98, env)
  const sA = glslSmoothstep(0.02, 0.52, a)
  const driftH = glslSmoothstep(0.0, 0.30, fill) * (0.06 + 0.045 * glslSmoothstep(0.14, 0.36, fill))
  const bBase = Math.max(driftH, 0.135 + 0.105 * sA)
  const bDriftBump = glslGauss(u, 0.12, 0.22) * 0.020 * (1 - sA) * glslSmoothstep(0.0, 0.30, fill)
  return (bBase + (evalDynamicRidgeJS(u, fill, sA) + bDriftBump) * ridgeFade) * env * (1 - disp * 0.28)
}

function evalLiveSandToeU(_disp: number, fill: number): number {
  const reachBase = 0.10 + (1.0 - 0.10) * fill
  return Math.max(0.05, Math.min(0.995, reachBase - 0.18 * 0.2))
}

/** Smooth hourglass sand fullness (5m = ~88% full top, ~62% bottom mound) */
function getTargetHourglassFill(totalSeconds: number): { top: number; bot: number } {
  if (totalSeconds <= 0) return { top: 0, bot: 0 }
  if (totalSeconds < 60) {
    const s = totalSeconds / 60
    return { top: 0.2 + s * 0.22, bot: 0.1 + s * 0.14 }
  }
  const frac = Math.max(0, Math.min(1, (Math.log10(totalSeconds + 1) - 0.8) / (2.48 - 0.8)))
  return {
    top: Math.min(0.92, Math.max(0.74, 0.24 + frac * 0.68)),
    bot: Math.min(0.7, Math.max(0.5, 0.12 + frac * 0.56)),
  }
}

/* ---------------------------------------------------------------------------
 * Shared WebGL Compiler Utilities (GLSL ES 1.00 safe on Metal / ANGLE)
 * ------------------------------------------------------------------------- */

const QUAD_VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
  label: string
): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.warn(`[TimeInput WebGL ${label}]`, gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function linkProgram(
  gl: WebGLRenderingContext,
  vsSrc: string,
  fsSrc: string,
  label: string
): { program: WebGLProgram; vs: WebGLShader; fs: WebGLShader } | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc, `${label}-vert`)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}-frag`)
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs)
    if (fs) gl.deleteShader(fs)
    return null
  }
  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn(`[TimeInput WebGL ${label}-link]`, gl.getProgramInfoLog(program))
    gl.deleteProgram(program)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }
  return { program, vs, fs }
}

/* ---------------------------------------------------------------------------
 * 1. Unified Organic Desert Diorama Shader (Borderless Natural Sand Physics)
 *    - Zero recessed tray box, zero straight top border, zero tick lines!
 *    - Real sand drifts & sweeping asymmetric S-curve barchan dunes rest
 *      directly on the bare card floor, tapering smoothly along a concave
 *      angle-of-repose curve with feathered quartz grains trailing off the toe.
 *    - Dragging the bottom sand directly advances or retreats the desert drift
 *      (15s -> 5m -> 2h -> 8h -> 24h); starting flattens & disperses dunes
 *      sideways into wind-blown golden streaks.
 * ------------------------------------------------------------------------- */

const CARD_DUNES_FRAG_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 v_uv;
uniform vec2 u_res;
uniform float u_time;
uniform float u_amount;
uniform float u_sandFill;
uniform float u_running;
uniform float u_disperse;
uniform float u_gust;
uniform float u_pyramids;
uniform float u_orbitProg;
uniform vec2 u_mouse;
uniform float u_hover;
uniform float u_isDark;
uniform float u_reduced;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);
  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise2(p);
    p *= 2.02;
    a *= 0.5;
  }
  return v;
}

float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise3(p);
    p *= 2.06;
    a *= 0.5;
  }
  return v;
}

float gauss(float x, float c, float w) {
  float d = (x - c) / max(0.001, w);
  return exp(-d * d);
}

mat2 rot2(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float smax(float a, float b, float k) {
  return -smin(-a, -b, k);
}

float sdEllipsoid(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(0.0001, k1);
}

float sdRoundBox(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a;
  vec3 ba = b - a;
  float h = clamp(dot(pa, ba) / max(0.0001, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

/* -------------------------------------------------------------------------
 * 24h Great Pyramids of Giza (Exact 4-plane bevelled SDF + stepped masonry)
 * ----------------------------------------------------------------------- */

float sdOnePyramid(vec3 p, float halfBase, float height, float yaw, out float yNorm, out vec2 facePos) {
  p.xz = rot2(yaw) * p.xz;
  float len = sqrt(height * height + halfBase * halfBase);
  vec2 n = vec2(height / len, halfBase / len);
  float dx = dot(vec2(abs(p.x), p.y - height), n);
  float dz = dot(vec2(abs(p.z), p.y - height), n);
  float dSide = smax(dx, dz, halfBase * 0.012);
  float dBase = -p.y;
  float dTop = p.y - height * 0.994;
  yNorm = clamp(p.y / max(0.001, height), 0.0, 1.0);
  facePos = abs(p.x) > abs(p.z) ? vec2(p.z, p.y) : vec2(p.x, p.y);
  return max(max(dSide, dBase), dTop);
}

vec2 mapPyramids(vec3 p) {
  float yn0, yn1, yn2;
  vec2 fp0, fp1, fp2;

  // Khufu (tallest hero pyramid seated cleanly at y = 0.0)
  float d0 = sdOnePyramid(p - vec3(-0.02, 0.0, 0.02), 0.34, 0.51, 0.56, yn0, fp0);
  float baseFade0 = smoothstep(0.0, 0.05, yn0);
  float course0 = sin(yn0 * 165.0) * baseFade0;
  float notch0 = (noise2(vec2(fp0.x * 28.0, floor(yn0 * 44.0))) - 0.5) * 0.0046 * baseFade0;
  d0 = max(d0 - (course0 * 0.0018 + notch0 * smoothstep(0.0, 0.3, abs(d0) + 0.15)), -p.y);

  // Khafre (middle-right background, preserved smooth cream Tura cap, seated flush at y = 0.0)
  float d1 = sdOnePyramid(p - vec3(0.27, 0.0, -0.22), 0.29, 0.46, 0.62, yn1, fp1);
  float baseFade1 = smoothstep(0.0, 0.05, yn1);
  float capMask1 = smoothstep(0.70 - (fbm2(fp1 * 18.0) - 0.5) * 0.075, 0.735, yn1);
  float course1 = sin(yn1 * 168.0) * (1.0 - capMask1) * baseFade1;
  float recess1 = (1.0 - capMask1) * 0.009 * baseFade1;
  d1 = max(d1 - (course1 * 0.0017 - recess1), -p.y);

  // Menkaure (foreground left, pinkish Aswan granite lower casing courses, seated flush at y = 0.0)
  float d2 = sdOnePyramid(p - vec3(-0.29, 0.0, 0.12), 0.19, 0.285, 0.52, yn2, fp2);
  float baseFade2 = smoothstep(0.0, 0.05, yn2);
  float course2 = sin(yn2 * 115.0) * baseFade2;
  d2 = max(d2 - course2 * 0.0015, -p.y);

  vec2 res = vec2(d0, 0.0);
  if (d1 < res.x) res = vec2(d1, 1.0);
  if (d2 < res.x) res = vec2(d2, 2.0);
  return res;
}

vec3 calcPyrNormal(vec3 p) {
  float e = 0.0022;
  return normalize(vec3(
    mapPyramids(p + vec3(e, 0.0, 0.0)).x - mapPyramids(p - vec3(e, 0.0, 0.0)).x,
    mapPyramids(p + vec3(0.0, e, 0.0)).x - mapPyramids(p - vec3(0.0, e, 0.0)).x,
    mapPyramids(p + vec3(0.0, 0.0, e)).x - mapPyramids(p - vec3(0.0, 0.0, e)).x
  ));
}

float calcPyrAO(vec3 p, vec3 n) {
  float occ = 0.0;
  float sc = 1.0;
  for (int i = 0; i < 4; i++) {
    float h = 0.015 + 0.032 * float(i);
    float d = mapPyramids(p + n * h).x;
    occ += (h - d) * sc;
    sc *= 0.65;
  }
  return clamp(1.0 - 2.2 * occ, 0.2, 1.0);
}

vec4 renderPyramids(vec2 uv, float aspect, float isDark, float fadeAlpha, float orbitProg, float pyrDrop) {
  if (fadeAlpha <= 0.005 || uv.x > 0.62 || uv.y < 0.06) return vec4(0.0);

  // Framed cleanly on the left plateau so every corner embeds flush behind the sand crest
  vec2 sp = vec2((uv.x - 0.26) * aspect, uv.y - 0.286 + pyrDrop) * 1.08;
  vec3 ro = vec3(0.0, 0.032, 1.92);
  vec3 rd = normalize(vec3(sp.x, sp.y - 0.018, -1.62));

  float hitT = 0.45;
  float id = -1.0;
  bool hit = false;
  for (int i = 0; i < 60; i++) {
    vec3 p = ro + rd * hitT;
    vec2 m = mapPyramids(p);
    if (m.x < 0.0012) {
      hit = true;
      id = m.y;
      break;
    }
    hitT += m.x * 0.85;
    if (hitT > 4.2) break;
  }

  // yBack sits in front of pyramid bases, so no detached ground-plane sliver shadow is drawn into empty sky
  if (!hit) {
    return vec4(0.0);
  }

  vec3 p = ro + rd * hitT;
  vec3 N = calcPyrNormal(p);
  vec3 V = -rd;
  float op = clamp(orbitProg, 0.0, 1.0);
  float nightAmt = smoothstep(0.46, 0.60, op) * (1.0 - smoothstep(0.84, 0.96, op));
  float sunT = clamp(fract(op + 0.06) / 0.60, 0.0, 1.0);
  float moonT = clamp((op - 0.46) / 0.52, 0.0, 1.0);
  float phaseT = mix(sunT, moonT, nightAmt);
  float arcAlt = sin(phaseT * 3.14159265);
  vec3 L = normalize(vec3(mix(-0.82, 0.82, phaseT), mix(0.24, 0.66, arcAlt), 0.50));
  vec3 H = normalize(L + V);

  float yn;
  vec2 fp;
  if (id < 0.5) {
    sdOnePyramid(p - vec3(-0.02, 0.0, 0.02), 0.34, 0.51, 0.56, yn, fp);
  } else if (id < 1.5) {
    sdOnePyramid(p - vec3(0.27, 0.0, -0.22), 0.29, 0.46, 0.62, yn, fp);
  } else {
    sdOnePyramid(p - vec3(-0.29, 0.0, 0.12), 0.19, 0.285, 0.52, yn, fp);
  }

  // Stepped horizontal limestone blocks + vertical mortar joints + natural desert pitting
  float courseIdx = floor(yn * (id > 1.5 ? 24.0 : 38.0));
  float courseFrac = fract(yn * (id > 1.5 ? 24.0 : 38.0));
  float blockIdx = floor((fp.x + courseIdx * 0.023) * (id > 1.5 ? 34.0 : 28.0));
  float blockRand = hash21(vec2(blockIdx, courseIdx + id * 17.0));
  float mortarH = 1.0 - smoothstep(0.0, 0.16, abs(courseFrac - 0.5) * 2.0 > 0.84 ? 1.0 - abs(courseFrac - 0.5) * 2.0 : 0.2);
  float mortarV = 1.0 - smoothstep(0.0, 0.07, abs(fract((fp.x + courseIdx * 0.023) * (id > 1.5 ? 34.0 : 28.0)) - 0.5) * 2.0 > 0.92 ? 0.02 : 0.2);
  float grain = fbm3(p * 34.0);
  float weatheredStreak = fbm2(vec2(fp.x * 22.0, yn * 4.5));

  // Signature material zones: Khafre smooth cream Tura cap, Menkaure rose-granite lower courses
  float isCap = 0.0;
  float isGranite = 0.0;
  if (id > 0.5 && id < 1.5) {
    float fracEdge = 0.71 - (fbm2(fp * 18.0) - 0.5) * 0.075;
    isCap = smoothstep(fracEdge - 0.008, fracEdge + 0.014, yn);
  }
  if (id > 1.5) {
    isGranite = 1.0 - smoothstep(0.24, 0.34, yn + (grain - 0.5) * 0.06);
  }

  // Fine bump perturbation along limestone courses (suppressed on Khafre smooth cap)
  float bumpFreq = (1.0 - isCap) * (mortarH * 0.22 + (courseFrac - 0.5) * 0.18 + (grain - 0.5) * 0.12);
  N = normalize(N + vec3(0.0, bumpFreq * 0.85, (blockRand - 0.5) * 0.08 * (1.0 - isCap)));

  // Soft self-shadow march toward sun
  float sh = 1.0;
  float st = 0.02;
  for (int i = 0; i < 14; i++) {
    float sd = mapPyramids(p + L * st).x;
    sh = min(sh, clamp(7.5 * sd / st, 0.0, 1.0));
    st += clamp(sd, 0.015, 0.065);
    if (st > 0.65 || sh < 0.04) break;
  }

  float ao = calcPyrAO(p, N);
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float bounce = clamp(-N.y * 0.45 + 0.55, 0.0, 1.0) * (1.0 - ndl * 0.55);
  float spec = pow(max(dot(N, H), 0.0001), mix(14.0, 38.0, isCap)) * mix(0.08, 0.22, isCap);

  // Authentic Giza limestone palette responding dynamically to sunlit day vs silver-indigo moonlit night
  float dimNight = max(isDark > 0.5 ? 0.55 : 0.0, nightAmt);
  vec3 baseStone = mix(
    mix(vec3(0.83, 0.67, 0.45), vec3(0.95, 0.83, 0.61), blockRand * 0.40 + grain * 0.38),
    mix(vec3(0.46, 0.40, 0.32), vec3(0.66, 0.58, 0.46), blockRand * 0.42 + grain * 0.40),
    dimNight
  );

  vec3 capStone = mix(vec3(0.98, 0.93, 0.82), vec3(0.76, 0.72, 0.64), dimNight);
  vec3 graniteStone = mix(vec3(0.73, 0.49, 0.35), vec3(0.44, 0.32, 0.25), dimNight);

  baseStone = mix(baseStone, graniteStone, isGranite * 0.80);
  baseStone = mix(baseStone, capStone, isCap * 0.94);
  baseStone *= 1.0 - (1.0 - isCap) * (mortarH * 0.18 + mortarV * 0.06);
  baseStone *= 0.90 + 0.16 * weatheredStreak;

  vec3 shadowCol = mix(vec3(0.46, 0.32, 0.17), vec3(0.19, 0.18, 0.22), max(isDark > 0.5 ? 0.45 : 0.0, nightAmt));
  vec3 bounceCol = mix(vec3(0.70, 0.52, 0.29), vec3(0.24, 0.21, 0.18), dimNight);

  vec3 col = mix(shadowCol, baseStone, ndl * (0.24 + 0.76 * sh));
  col += bounceCol * bounce * mix(0.28, 0.20, dimNight);
  col += mix(vec3(1.0, 0.98, 0.92), vec3(0.84, 0.88, 0.96), dimNight) * spec * sh;
  col *= mix(0.64, 1.0, ao);

  float rim = pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 3.4);
  col += mix(vec3(0.54, 0.46, 0.34), vec3(0.48, 0.52, 0.64), nightAmt) * rim * 0.34;

  float distHaze = clamp((hitT - 1.38) * 0.34, 0.0, 0.22);
  vec3 hazeCol = mix(vec3(0.95, 0.93, 0.89), vec3(0.16, 0.19, 0.26), nightAmt);
  if (isDark > 0.5 && nightAmt < 0.5) {
    hazeCol = mix(vec3(0.34, 0.30, 0.26), hazeCol, nightAmt * 2.0);
  }
  col = mix(col, hazeCol, distHaze);

  // Subtle grounded contact AO right where limestone courses meet the sand ridge
  float contactAO = 1.0 - smoothstep(0.0, 0.075, yn);
  col *= mix(1.0, mix(0.84, 0.70, dimNight), contactAO * 0.45);

  return vec4(clamp(col, 0.0, 1.0), clamp(fadeAlpha, 0.0, 1.0));
}

/* -------------------------------------------------------------------------
 * 24h Sky Celestial Bodies (Realistic White-Gold Sun + Cratered 3D Moon)
 * ----------------------------------------------------------------------- */

vec4 drawSunBody(vec2 uv, float aspect, vec2 center, float alt, float vis) {
  if (vis <= 0.004) return vec4(0.0);
  vec2 d = (uv - center) * vec2(aspect, 1.0);
  float r = length(d);

  // Photorealistic desert sunlight: incandescent near-white core, pale champagne-gold rim (zero orange!)
  float lowWarm = 1.0 - smoothstep(0.10, 0.68, alt);
  float sunR = 0.029;
  float u = clamp(r / sunR, 0.0, 1.0);
  float limb = pow(max(0.0, 1.0 - u * u), 0.38);
  float disc = 1.0 - smoothstep(sunR * 0.84, sunR * 1.06, r);

  vec3 rimNoon = vec3(1.0, 0.96, 0.86);
  vec3 rimLow  = vec3(1.0, 0.90, 0.70);
  vec3 coreNoon = vec3(1.0, 0.996, 0.975);
  vec3 coreLow  = vec3(1.0, 0.968, 0.875);
  vec3 discCol = mix(mix(rimNoon, rimLow, lowWarm), mix(coreNoon, coreLow, lowWarm), limb);

  // Tight white-cream solar corona + delicate airy atmospheric Mie bloom
  float corona = exp(-r * 28.0) * 0.64;
  float bloom = exp(-r * 7.6) * mix(0.20, 0.28, lowWarm);
  vec3 coronaCol = mix(vec3(1.0, 0.99, 0.94), vec3(1.0, 0.94, 0.80), lowWarm * 0.7);
  vec3 bloomCol = mix(vec3(0.99, 0.97, 0.91), vec3(0.99, 0.91, 0.76), lowWarm * 0.65);

  vec3 col = mix(bloomCol, coronaCol, clamp(corona / max(0.001, bloom + corona), 0.0, 1.0));
  col = mix(col, discCol, disc);
  float glowA = clamp(bloom + corona * 0.82, 0.0, 0.92);
  float a = clamp(max(glowA, disc), 0.0, 1.0) * vis;
  return vec4(col, a);
}

vec4 drawMoonBody(vec2 uv, float aspect, vec2 center, float moonR, float litDirX, float vis, float isDaytimeGhost) {
  if (vis <= 0.004) return vec4(0.0);
  vec2 d = (uv - center) * vec2(aspect, 1.0);
  float r = length(d);

  // Delicate pearl-ivory rim glow melting into a soft cool-indigo outer scatter
  float innerGlow = exp(-r * 16.5) * 0.30;
  float outerHalo = exp(-r * 5.2) * 0.11;
  float haloSum = (innerGlow + outerHalo) * (1.0 - isDaytimeGhost);
  vec3 col = mix(vec3(0.68, 0.76, 0.90), vec3(0.95, 0.94, 0.89), clamp(innerGlow / max(0.001, innerGlow + outerHalo), 0.0, 1.0));
  float a = clamp(haloSum * 0.85, 0.0, 0.85);

  if (r < moonR) {
    vec2 np = d / moonR;
    float nz = sqrt(max(0.0, 1.0 - dot(np, np)));
    vec3 N = normalize(vec3(np.x, np.y, nz));
    // Authentic lunar palette: cool slate-charcoal maria basins vs luminous warm pearl highlands
    float maria = fbm2(np * 3.4 + vec2(1.5, 0.8));
    float craters = noise2(np * 11.5 + 4.2);
    float micro = noise2(np * 24.0 + 9.7);
    float basinMask = smoothstep(0.36, 0.62, maria * 0.74 + craters * 0.26);
    vec3 mariaCol = vec3(0.46, 0.49, 0.55);
    vec3 highlandCol = vec3(0.96, 0.94, 0.88);
    vec3 moonAlbedo = mix(mariaCol, highlandCol, basinMask * 0.86 + micro * 0.14);

    vec3 L = normalize(vec3(litDirX, 0.36, 0.26));
    float ndl = dot(N, L);
    float lit = smoothstep(-0.05, 0.18, ndl);
    float edge = 1.0 - smoothstep(moonR * 0.89, moonR, r);
    if (isDaytimeGhost > 0.5) {
      // Real desert afternoon moon: subtle alabaster crescent fading cleanly into blue-ivory sky
      col = mix(vec3(0.88, 0.91, 0.96), highlandCol, basinMask * 0.65);
      a = max(a, edge * lit * 0.48);
    } else {
      // Faint cool-indigo earthshine reveals the dark side subtly without washing out contrast
      vec3 earthshine = mix(vec3(0.11, 0.13, 0.19), vec3(0.17, 0.19, 0.25), basinMask);
      vec3 litCol = moonAlbedo * (0.58 + 0.46 * max(0.0, ndl));
      vec3 mCol = mix(earthshine, litCol, lit);
      col = mix(col, mCol, edge);
      a = max(a, edge);
    }
  }
  return vec4(col, clamp(a * vis, 0.0, 1.0));
}

vec4 renderCelestial(vec2 uv, float aspect, float isDark, float fadeAlpha, float orbitProg, float yBack) {
  if (fadeAlpha <= 0.005 || uv.y < max(0.08, yBack - 0.04)) return vec4(0.0);

  float op = clamp(orbitProg, 0.0, 1.0);
  vec3 pm = vec3(0.0);
  float aa = 0.0;

  // Seamless periodic Sun arc wrapping smoothly across op=0.94 -> 1.0 -> 0.0 -> 0.54 (zero start jump!)
  float sunPhase = fract(op + 0.06);
  if (sunPhase < 0.60) {
    float sunT = clamp(sunPhase / 0.60, 0.0, 1.0);
    float sunAng = 3.14159265 * (1.0 - sunT);
    vec2 sunCenter = vec2(0.50 + cos(sunAng) * 0.44, 0.24 + sin(sunAng) * 0.56);
    float alt = clamp(sin(sunAng), 0.0, 1.0);
    float vis = fadeAlpha * smoothstep(0.0, 0.06, sunT) * (1.0 - smoothstep(0.92, 1.0, sunT));
    vec4 sun = drawSunBody(uv, aspect, sunCenter, alt, vis);
    pm = sun.rgb * sun.a + pm * (1.0 - sun.a);
    aa = sun.a + aa * (1.0 - sun.a);
  }

  // Nighttime Moon arc (rises left op=0.46 while sun sets right -> midnight op=0.72 -> sets right op=0.98)
  if (op > 0.44 && op < 0.99) {
    float moonT = clamp((op - 0.46) / 0.52, 0.0, 1.0);
    float moonAng = 3.14159265 * (1.0 - moonT);
    vec2 moonCenter = vec2(0.50 + cos(moonAng) * 0.44, 0.24 + sin(moonAng) * 0.54);
    float vis = fadeAlpha * smoothstep(0.44, 0.50, op) * (1.0 - smoothstep(0.92, 0.99, op));
    vec4 moon = drawMoonBody(uv, aspect, moonCenter, 0.036, mix(-0.75, 0.75, moonT), vis, 0.0);
    pm = moon.rgb * moon.a + pm * (1.0 - moon.a);
    aa = moon.a + aa * (1.0 - moon.a);
  }

  // Subtle daytime crescent moon resting opposite the sun so both appear together in daytime/idle
  if (op < 0.48) {
    float ghostVis = fadeAlpha * smoothstep(0.0, 0.08, op) * (1.0 - smoothstep(0.36, 0.48, op)) * (isDark > 0.5 ? 0.52 : 0.42);
    vec2 ghostCenter = vec2(0.62 - (op - 0.27) * 0.06, 0.78);
    vec4 gMoon = drawMoonBody(uv, aspect, ghostCenter, 0.025, 0.65, ghostVis, 1.0);
    pm = gMoon.rgb * gMoon.a + pm * (1.0 - gMoon.a);
    aa = gMoon.a + aa * (1.0 - gMoon.a);
  }

  return vec4(aa > 0.001 ? clamp(pm / aa, 0.0, 1.0) : vec3(0.0), clamp(aa, 0.0, 1.0));
}

/* -------------------------------------------------------------------------
 * Silky Photorealistic Barchan Dune Shading
 * ----------------------------------------------------------------------- */

float sandRipple(vec2 uv, float scale, float slope, float phase) {
  float warp = fbm2(uv * vec2(2.3, 3.6) + vec2(phase * 0.06, 0.0)) * 2.25;
  float raw = sin(uv.x * scale + uv.y * slope + warp * 1.9 + phase) * 0.5 + 0.5;
  // Asymmetric aeolian sand ripple profile (gentle windward climb, slightly steeper leeward face)
  return pow(max(0.0001, raw), 1.38) * (1.24 - 0.24 * raw);
}

// Crisp multi-scale mineral quartz + iron-oxide dotted sand grain evolving from fine silica to coarse erg grit
vec3 applyDottedSandGrain(
  vec3 col,
  vec2 px,
  float dBelow,
  float slopeLit,
  float hollow,
  float t,
  float mMask,
  float fill,
  float isDark
) {
  float fgBias = smoothstep(0.0, 0.24, dBelow);
  // Texture evolves continuously with duration: ultra-fine hourglass silica -> medium quartz -> coarser desert grit
  float scaleMul = mix(1.42, 0.76, smoothstep(0.0, 0.88, fill));
  float gFine = hash21(floor(px * (0.96 * scaleMul)));
  float gCrisp = hash21(floor(px * (1.48 * scaleMul)) + 3.7);
  float gClump = hash21(floor(px * (0.48 * mix(1.3, 0.78, fill))) + 11.3);
  float gCoarse = hash21(floor(px * (0.26 * mix(1.2, 0.82, fill))) + 21.9);

  // Authentic dark magnetite/iron-oxide pinpoint flecks (sparser in fine silica, richer in deep ergs)
  float gritGain = smoothstep(0.10, 0.85, fill);
  float darkProb = 0.972 - gritGain * 0.024 - hollow * 0.022 - fgBias * 0.015;
  float darkDot = step(darkProb, hash21(floor(px * (0.90 * scaleMul)) + 31.7));
  float darkDotTiny = step(0.974 - gritGain * 0.012 - fgBias * 0.010, hash21(floor(px * (1.36 * scaleMul)) + 47.1));

  // Bright sunlit quartz & feldspar pinpoint specks catching light along crests & slopes
  float lightProb = 0.968 - gritGain * 0.014 - (1.0 - hollow) * 0.018 - slopeLit * 0.014;
  float lightDot = step(lightProb, hash21(floor(px * (0.92 * scaleMul)) + 63.4));
  float lightDotTiny = step(0.972 - gritGain * 0.008, hash21(floor(px * (1.42 * scaleMul)) + 89.2));

  // Subtle living mica glints reacting gently to hover cursor
  float spark = hash21(floor(px * 0.78 + vec2(t * 0.42, 0.0)) + 19.9);
  float mica = smoothstep(0.986, 0.9995, spark) * (0.42 + slopeLit * 0.58) * (0.55 + mMask * 1.25);

  vec3 darkSpeck = isDark > 0.5 ? vec3(0.11, 0.072, 0.036) : vec3(0.36, 0.23, 0.11);
  vec3 lightSpeck = isDark > 0.5 ? vec3(0.95, 0.82, 0.54) : vec3(0.99, 0.94, 0.81);

  float grainAmp = mix(0.028, 0.072, fgBias * 0.6 + gritGain * 0.4);
  col += (gFine - 0.5) * grainAmp;
  col += (gCrisp - 0.5) * grainAmp * 0.56;
  col += (gClump - 0.5) * (isDark > 0.5 ? 0.030 : 0.034 + gritGain * 0.014);
  col += (gCoarse - 0.5) * (0.010 + gritGain * 0.016);

  col = mix(col, darkSpeck, max(darkDot * 0.28, darkDotTiny * 0.18) * (0.55 + 0.45 * gritGain));
  col = mix(col, lightSpeck, max(lightDot * 0.28, lightDotTiny * 0.18) * (0.45 + 0.55 * slopeLit));
  col += vec3(0.24, 0.19, 0.11) * mica;
  return col;
}

// Dynamic ridge shape evolving smoothly with fill & amount (mirrored by JS evalDynamicRidgeJS!)
float evalDynamicRidge(float x, float fill, float sA) {
  float pL = mix(0.14, 0.24, smoothstep(0.0, 0.70, fill)) + 0.04 * sin(fill * 6.28318);
  float pM = 0.44 + 0.12 * sin(fill * 5.2 - 0.8);
  float pR = 0.74 + 0.14 * smoothstep(0.32, 1.0, fill);
  float hL = (0.026 + 0.014 * sin(fill * 4.4)) * sA;
  float hM = 0.018 * smoothstep(0.18, 0.50, fill) * sin(fill * 7.4 - 1.2) * sA;
  float hR = (0.018 * smoothstep(0.55, 0.98, fill) + 0.006 * cos(fill * 6.0)) * smoothstep(0.45, 0.92, fill);
  float saddleX = mix(0.40, 0.62, fill);
  float saddleAmp = (0.014 + 0.010 * sin(fill * 4.8)) * sA;
  return gauss(x, pL, 0.22) * hL
       + gauss(x, pM, 0.19) * hM
       + gauss(x, pR, 0.26) * hR
       - gauss(x, saddleX, 0.18) * saddleAmp;
}

// Realistic dotted sand surface whose geometry, ripples, textures & layers all evolve continuously with time
vec3 shadeSingleDune(
  vec2 uv,
  float crestY,
  float slopeX,
  float t,
  vec2 mShift,
  float mMask,
  float sandScale,
  float fill,
  float endShade
) {
  float dBelow = max(0.0, crestY - uv.y);
  float depthT = clamp(dBelow / max(0.10, crestY), 0.0, 1.0);
  vec2 px = gl_FragCoord.xy;
  vec2 sUv = uv - mShift * (0.018 * (1.0 - smoothstep(0.0, 0.36, dBelow)));

  // Grain-dithered noise so internal sand bank edges dissolve as real scattered quartz dots
  float edgeDither = (hash21(floor(px * 0.95) + 5.1) - 0.5) * 0.026;
  float edgeDither2 = (hash21(floor(px * 0.52) + 17.8) - 0.5) * 0.018;

  // Dynamic solar/lunar lighting synced to seamless wrapped 24h cycle
  float op = clamp(u_orbitProg, 0.0, 1.0);
  float dNight = smoothstep(0.46, 0.60, op) * (1.0 - smoothstep(0.84, 0.96, op));
  float sunT = clamp(fract(op + 0.06) / 0.60, 0.0, 1.0);
  float moonT = clamp((op - 0.46) / 0.52, 0.0, 1.0);
  float phaseT = mix(sunT, moonT, dNight);
  float lx = mix(-0.66, mix(-0.74, 0.68, phaseT), u_pyramids * 0.55);
  float ly = mix(0.52, mix(0.42, 0.72, sin(phaseT * 3.14159265)), u_pyramids * 0.55);
  vec3 L = normalize(vec3(lx, ly, 0.54));

  // Broad multi-scale wind-swept swells shifted gently by fill so dunes morph in character
  vec2 wShift = vec2(fill * 2.1, sin(fill * 4.2) * 0.65);
  float warp = fbm2(vec2(sUv.x * 2.2 + 0.4, sUv.y * 3.8 + 1.1) + wShift);
  float swellDx = fbm2(vec2((sUv.x + 0.02) * 2.2 + 0.4, sUv.y * 3.8 + 1.1) + wShift);
  float swellDy = fbm2(vec2(sUv.x * 2.2 + 0.4, (sUv.y + 0.02) * 3.8 + 1.1) + wShift);

  // Ripples evolve continuously: whisper-smooth silica -> wide Bagnold -> diagonal cross-rippled desert erg
  float ripFreq1 = mix(4.2, 8.8, smoothstep(0.08, 0.92, fill));
  float ripSlope1 = mix(10.0, 32.0, smoothstep(0.10, 0.85, fill)) + sin(fill * 6.28318) * 11.0;
  float ripSlope2 = mix(-14.0, 36.0, smoothstep(0.25, 0.95, fill)) - cos(fill * 5.4) * 12.0;
  float crossMix = smoothstep(0.42, 0.88, fill) * 0.46;
  float persp = 1.0 / max(0.30, 0.42 + dBelow * 2.4);
  vec2 rUv = vec2(sUv.x, (sUv.y - crestY * 0.52) * (0.90 + persp * 0.36));
  float h1 = sandRipple(rUv, ripFreq1, ripSlope1, t * 0.12 + fill * 2.4);
  float h2 = sandRipple(rUv, ripFreq1 * 1.65, ripSlope2, t * 0.08 + 1.4 - fill * 1.8);
  float hSum = mix(h1, h2, crossMix);
  float hx = mix(
    sandRipple(rUv + vec2(0.008, 0.0), ripFreq1, ripSlope1, t * 0.12 + fill * 2.4),
    sandRipple(rUv + vec2(0.008, 0.0), ripFreq1 * 1.65, ripSlope2, t * 0.08 + 1.4 - fill * 1.8),
    crossMix
  );
  float hy = mix(
    sandRipple(rUv + vec2(0.0, 0.008), ripFreq1, ripSlope1, t * 0.12 + fill * 2.4),
    sandRipple(rUv + vec2(0.0, 0.008), ripFreq1 * 1.65, ripSlope2, t * 0.08 + 1.4 - fill * 1.8),
    crossMix
  );

  // Dynamic desert layering evolving from 1 serene silica drift -> 2 tongues -> 3 barchan banks -> 4 star-dune facets
  float l2Vis = smoothstep(0.10, 0.36, fill);
  float l3Vis = smoothstep(0.28, 0.60, fill);
  float l4Vis = smoothstep(0.56, 0.88, fill);
  float softWarp = (warp - 0.5) * (0.020 + 0.022 * l2Vis);

  // Layer A (sweeping mid-ground barchan slip-face shifting center & tilt with fill!)
  float aCenter = mix(0.14, 0.62, fill);
  float aSlope = mix(0.32, 0.62, 0.5 + 0.5 * sin(fill * 4.6));
  float fanAH = crestY * (0.68 - aSlope * smoothstep(aCenter - 0.36, aCenter + 0.36, uv.x - uv.y * 0.38)) + softWarp;
  float fanADist = fanAH - (uv.y + edgeDither * 0.36);
  float fanAMask = smoothstep(-0.018, 0.016, fanADist) * l2Vis;
  float fanAShadow = exp(-max(0.0, -fanADist) * 28.0) * step(0.0, -fanADist) * l2Vis;
  float fanALip = exp(-abs(fanADist) * 42.0) * l2Vis;

  // Layer B (broad foreground sculpted mound gliding & swapping side emphasis smoothly!)
  float bCenter = 0.72 - 0.34 * sin(fill * 3.8 + 0.6);
  float fanBH = crestY * (0.14 + 0.44 * smoothstep(bCenter - 0.42, bCenter + 0.34, uv.x + uv.y * 0.28))
              + (fbm2(vec2(uv.x * 2.5 + 3.2 + fill * 1.9, uv.y * 2.2)) - 0.5) * 0.024;
  float fanBDist = fanBH - (uv.y + edgeDither2 * 0.40);
  float fanBMask = smoothstep(-0.022, 0.018, fanBDist) * l3Vis;
  float fanBShadow = exp(-max(0.0, -fanBDist) * 26.0) * step(0.0, -fanBDist) * l3Vis;
  float fanBLip = exp(-abs(fanBDist) * 40.0) * l3Vis;

  // Layer C (sculpted central hollow/saddle pocket gliding horizontally with fill)
  float cPos = 0.48 + 0.16 * cos(fill * 5.6);
  float fanCH = crestY * (0.30 + gauss(uv.x, cPos, 0.24) * 0.24) + softWarp * 0.7;
  float fanCDist = fanCH - (uv.y + edgeDither * 0.48);
  float fanCShadow = exp(-abs(fanCDist) * 24.0) * (1.0 - smoothstep(0.0, 0.055, fanCDist)) * (0.18 + 0.45 * l2Vis);

  // Layer D (star-dune diagonal facet emerging at 14h-24h with migrating sunlit ridge spine!)
  float dPivot = 0.38 + 0.26 * smoothstep(0.56, 1.0, fill) + 0.08 * sin(fill * 7.2);
  float dSpine = abs(uv.x - (dPivot + (uv.y - 0.06) * 0.85));
  float fanDMask = smoothstep(0.14, 0.0, uv.x - (dPivot + (uv.y - 0.06) * 0.85)) * l4Vis * smoothstep(0.24, 0.02, uv.y);
  float fanDLip = exp(-dSpine * 30.0) * l4Vis * smoothstep(0.22, 0.03, uv.y);

  // Surface normal blends natural rolling ridge slope (NO vertical cliff spike!) + evolving ripples
  float ripMask = smoothstep(0.0, 0.024, dBelow) * mix(0.14, 0.92, smoothstep(0.08, 0.82, fill));
  vec3 N = normalize(vec3(
    -clamp(slopeX * 1.15, -0.34, 0.34) + (warp - swellDx) * 1.5 + (hSum - hx) * 0.56 * ripMask,
    mix(0.42, -0.06, depthT) + (warp - swellDy) * 1.2 + (hSum - hy) * 0.50 * ripMask,
    0.50
  ));
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float wrapDiff = clamp((dot(N, L) + 0.52) / 1.52, 0.0, 1.0);

  // Subtle mineral palette shift: pale champagne silica -> honey gold -> rich warm Sahara erg -> Giza limestone-gold
  float ergWarm = smoothstep(0.10, 0.72, fill);
  vec3 cSun;
  vec3 cMid;
  vec3 cShade;
  float moonTone = u_pyramids * dNight;
  if (u_isDark > 0.5) {
    cSun   = mix(vec3(0.90, 0.76, 0.50), vec3(0.84, 0.65, 0.37), ergWarm);
    cMid   = mix(vec3(0.66, 0.50, 0.28), vec3(0.58, 0.41, 0.20), ergWarm);
    cShade = mix(vec3(0.32, 0.22, 0.12), vec3(0.23, 0.15, 0.075), ergWarm);
  } else {
    vec3 sunDay = mix(vec3(0.988, 0.942, 0.818), vec3(0.982, 0.908, 0.728), ergWarm);
    vec3 midDay = mix(vec3(0.902, 0.790, 0.575), vec3(0.848, 0.684, 0.415), ergWarm);
    vec3 shDay  = mix(vec3(0.708, 0.542, 0.330), vec3(0.562, 0.376, 0.186), ergWarm);
    cSun   = mix(sunDay, vec3(0.64, 0.61, 0.55), moonTone * 0.85);
    cMid   = mix(midDay, vec3(0.41, 0.38, 0.34), moonTone * 0.85);
    cShade = mix(shDay,  vec3(0.17, 0.17, 0.21), moonTone * 0.85);
  }

  vec3 col = mix(cShade, cSun, smoothstep(0.08, 0.94, wrapDiff));
  col = mix(col, cMid, 0.18);
  float horizonRim = exp(-dBelow * 48.0) * (0.65 + 0.35 * (1.0 - moonTone));
  col = mix(col, cSun, horizonRim * 0.50);

  // Sculpted diagonal trailing barchan flank shade (replaces harsh vertical loaf stripe!)
  col = mix(col, cShade, endShade * (u_isDark > 0.5 ? 0.40 : 0.30));

  // Sculpted central hollow shade
  col = mix(col, cShade, fanCShadow * (u_isDark > 0.5 ? 0.36 : 0.28));

  // Layer A (mid-ground barchan bank with crisp sunlit slip-face rim & deep leeward shadow)
  col = mix(col, cShade, fanAShadow * (u_isDark > 0.5 ? 0.46 : 0.36) * (1.0 - fanBMask * 0.45));
  col = mix(col, mix(cSun, cMid, 0.24), fanAMask * 0.38);
  col = mix(col, cSun, fanALip * 0.40 * (1.0 - fanBMask * 0.55));
  col = mix(col, cShade, fanAMask * smoothstep(0.0, 0.14, fanADist) * 0.24);

  // Layer B (foreground mound with dramatic golden rim & deep umber contour trough)
  col = mix(col, cShade, fanBShadow * (u_isDark > 0.5 ? 0.52 : 0.42));
  col = mix(col, mix(cMid, cShade, 0.38), fanBMask * 0.48);
  col = mix(col, mix(cSun, cMid, 0.14), fanBLip * 0.42);

  // Layer D (star-dune diagonal facet for 14h-24h)
  col = mix(col, cShade, fanDMask * (u_isDark > 0.5 ? 0.30 : 0.22));
  col = mix(col, cSun, fanDLip * 0.36);

  // Broad vertical warmth rolling gently downward from sunlit crest to richer grounded foreground
  col = mix(col, cShade, smoothstep(0.30, 1.0, depthT) * (0.16 + 0.16 * ergWarm));

  // Luminous silica rim along the top ridge crest
  float rim = exp(-dBelow * 42.0);
  col += (u_isDark > 0.5 ? vec3(0.075, 0.055, 0.026) : vec3(0.046, 0.038, 0.022)) * rim;

  // Apply evolving dotted sand grain (fine silica -> medium quartz -> coarser erg grit)
  float hollowAmt = clamp(fanBShadow + fanCShadow + endShade * 0.5 + smoothstep(0.35, 1.0, depthT) * 0.45, 0.0, 1.0);
  col = applyDottedSandGrain(col, px, dBelow, ndl, hollowAmt, t, mMask, fill, u_isDark);

  // Subtle sunlit sheen responding to cursor fanning across sand
  col += (u_isDark > 0.5 ? vec3(0.065, 0.048, 0.022) : vec3(0.042, 0.034, 0.018)) * mMask * max(0.0, 1.0 - dBelow * 2.2);
  return col;
}

// Broad natural C2 concave barchan curve (zero shoulder knuckle, zero straight ramp); full ONLY at 24h
float driftEnvelope(float x, float reach, float tailW, float fill) {
  float fullBlend = smoothstep(0.992, 1.0, fill);
  float dEdge = (reach - x) / max(0.08, tailW);
  float e = clamp(dEdge, 0.0, 1.0);
  float q = e * e * e * (e * (e * 6.0 - 15.0) + 10.0);
  float ec = q * q * 0.25 + q * 0.75;
  return mix(ec, 1.0, fullBlend);
}

void main() {
  float aspect = u_res.x / max(1.0, u_res.y);
  vec2 uv = v_uv;
  float t = u_reduced > 0.5 ? 0.0 : u_time;
  float a = clamp(u_amount, 0.0, 1.0);
  float fill = clamp(u_sandFill, 0.0, 1.0);
  float disp = clamp(u_disperse, 0.0, 1.0) * (u_reduced > 0.5 ? 0.0 : 1.0);
  float gust = clamp(u_gust, 0.0, 1.0) * (u_reduced > 0.5 ? 0.0 : 1.0);
  float run = clamp(u_running, 0.0, 1.0) * (u_reduced > 0.5 ? 0.0 : 1.0);
  float pxAA = 1.8 / max(1.0, u_res.y);

  vec2 dM = (uv - u_mouse) * vec2(aspect, 1.0);
  float mDist = length(dM);
  float mMask = (1.0 - smoothstep(0.0, 0.40, mDist)) * u_hover * (u_reduced > 0.5 ? 0.0 : 1.0);
  vec2 mDir = mDist > 0.001 ? normalize(dM) : vec2(1.0, 0.0);
  vec2 mShift = vec2(mDir.x / aspect, mDir.y) * mMask;

  float breeze = t * 0.04;
  float x = uv.x;

  // Broad low-angle concave barchan curve tapering seamlessly right past Khafre's edge (zero seam hump!)
  float fullBlend = smoothstep(0.992, 1.0, fill);
  float rawReach = mix(0.10, 1.0, fill);
  float tailW = mix(0.22, 0.31, fill);
  float pyrRightUv = 0.26 + 0.492 / max(1.0, aspect);
  float minPyrReach = pyrRightUv + tailW * 0.95;
  float pyrTargetReach = mix(max(rawReach, minPyrReach), minPyrReach, smoothstep(0.0, 1.0, disp));
  float reach = mix(rawReach, pyrTargetReach, u_pyramids);
  float envBack = driftEnvelope(uv.x, reach, tailW, fill);
  // Fade ridge bumps well before the shoulder drops so no peak creates a bump before the slope
  float ridgeFade = smoothstep(0.45, 0.98, envBack);

  // Soft curved leeward shade following the gentle natural roll-off
  float endShade = smoothstep(reach - tailW * 0.85, reach - tailW * 0.10, uv.x)
                 * (1.0 - fullBlend)
                 * smoothstep(0.0, 0.14, uv.y + 0.04);

  float driftH = smoothstep(0.0, 0.30, fill) * (0.06 + 0.045 * smoothstep(0.14, 0.36, fill));
  float sA = smoothstep(0.02, 0.52, a);
  float flattenDisp = 1.0 - disp * 0.28;
  // Sleeker dune height shrinking cleanly down to 62% during countdown while keeping pyramids grounded
  float pyrSandScale = mix(1.0, 0.62, smoothstep(0.0, 1.0, disp));

  float bBase = max(driftH, 0.135 + 0.105 * sA);
  float bDriftBump = gauss(x, 0.12, 0.22) * 0.020 * (1.0 - sA) * smoothstep(0.0, 0.30, fill);
  float bRipple = (fbm2(vec2(x * 2.6 + fill * 1.4, 1.4)) - 0.5) * 0.004;

  // Dynamic evolving ridge for non-pyramid modes; sculpted desert horizon across full 24h (flat under pyramids, sweeping trough + crest right!)
  float dynRidge = evalDynamicRidge(x, fill, sA);
  float pyrRightSweep = (-gauss(x, 0.66, 0.16) * 0.024 + gauss(x, 0.94, 0.20) * 0.052) * smoothstep(0.54, 0.66, x) * fullBlend;
  float pyrRidge = gauss(x, 0.22, 0.30) * 0.014 * sA + pyrRightSweep;

  float yBackRaw = (bBase + (dynRidge + bDriftBump + bRipple) * ridgeFade) * envBack * flattenDisp;
  float yBackPyr = (bBase + (pyrRidge + bRipple) * ridgeFade) * envBack * pyrSandScale;
  float yBack = mix(yBackRaw, yBackPyr, u_pyramids);

  // Slope computed purely from the smooth rolling ridge wave (NOT multiplied by envBack -> zero vertical stripe!)
  float sdEps = 0.06;
  float pyrRL = gauss(x - sdEps, 0.22, 0.30) * 0.014 * sA + (-gauss(x - sdEps, 0.66, 0.16) * 0.024 + gauss(x - sdEps, 0.94, 0.20) * 0.052) * smoothstep(0.54, 0.66, x - sdEps) * fullBlend;
  float pyrRR = gauss(x + sdEps, 0.22, 0.30) * 0.014 * sA + (-gauss(x + sdEps, 0.66, 0.16) * 0.024 + gauss(x + sdEps, 0.94, 0.20) * 0.052) * smoothstep(0.54, 0.66, x + sdEps) * fullBlend;
  float rL = mix(evalDynamicRidge(x - sdEps, fill, sA), pyrRL, u_pyramids);
  float rR = mix(evalDynamicRidge(x + sdEps, fill, sA), pyrRR, u_pyramids);
  float slopeBack = (rR - rL) / (sdEps * 2.0);
  // Pyramids smoothly descend flush with the sleeker ridge anchor (zero hanging at any state!)
  float pyrDrop = clamp((0.286 - (bBase - 0.002) * pyrSandScale) * u_pyramids, 0.0, 0.24);

  // Cursor press gently parts the sand crest beneath pointer
  float crestDep = mMask * 0.016;
  yBack = max(0.0, yBack - crestDep * 0.65);

  // Keep sand mass solid and undistorted across countdown and completion (zero eroded holes!)
  float farDispMask = 1.0;

  vec3 pmCol = vec3(0.0);
  float accA = 0.0;

  // Full 24h atmospheric sky behind pyramids (seamless periodic wrap across 1.0 -> 0.0!)
  if (u_pyramids > 0.005) {
    float opH = clamp(u_orbitProg, 0.0, 1.0);
    float nightAmt = smoothstep(0.46, 0.60, opH) * (1.0 - smoothstep(0.84, 0.96, opH));
    float sunsetAmt = smoothstep(0.38, 0.50, opH) * (1.0 - smoothstep(0.50, 0.64, opH));
    float distDawn = min(abs(opH - 0.96), abs(opH + 0.04));
    float dawnAmt = 1.0 - smoothstep(0.0, 0.11, distDawn);
    float duskAmt = clamp(max(sunsetAmt, dawnAmt * 0.72), 0.0, 1.0);
    float skyY = clamp((uv.y - yBack) / max(0.15, 1.0 - yBack), 0.0, 1.0);

    vec3 dayZ = u_isDark > 0.5 ? vec3(0.24, 0.30, 0.40) : vec3(0.84, 0.895, 0.955);
    vec3 dayH = u_isDark > 0.5 ? vec3(0.50, 0.45, 0.39) : vec3(0.975, 0.958, 0.922);
    vec3 duskZ = vec3(0.42, 0.48, 0.62);
    vec3 duskH = vec3(0.92, 0.83, 0.76);
    vec3 nightZ = vec3(0.075, 0.098, 0.165);
    vec3 nightH = vec3(0.18, 0.20, 0.275);

    vec3 skyZ = mix(dayZ, duskZ, duskAmt);
    skyZ = mix(skyZ, nightZ, nightAmt);
    vec3 skyH = mix(dayH, duskH, duskAmt);
    skyH = mix(skyH, nightH, nightAmt);
    vec3 skyCol = mix(skyH, skyZ, smoothstep(0.0, 0.92, skyY));

    // Tiny crisp pinpoint stars strictly during night above horizon
    if (nightAmt > 0.18 && uv.y > yBack + 0.04) {
      vec2 sCell = floor(gl_FragCoord.xy * 0.45);
      float sRand = hash21(sCell);
      if (sRand > 0.9968) {
        float twinkle = 0.62 + 0.38 * sin(t * 2.4 + sRand * 190.0);
        skyCol += vec3(0.92, 0.94, 1.0) * twinkle * smoothstep(0.18, 0.62, nightAmt) * smoothstep(yBack + 0.04, yBack + 0.24, uv.y) * 0.85;
      }
    }

    float skyAlpha = u_isDark > 0.5 ? mix(0.86, 0.58, nightAmt) : 1.0;
    float sA2 = u_pyramids * skyAlpha * step(yBack - 0.03, uv.y);
    pmCol = skyCol * sA2 + pmCol * (1.0 - sA2);
    accA = sA2 + accA * (1.0 - sA2);
  }

  // 24h Celestial Bodies (realistic white-gold sun + cratered 3D moon)
  if (u_pyramids > 0.005) {
    vec4 orb = renderCelestial(uv, aspect, u_isDark, u_pyramids, u_orbitProg, yBack);
    if (orb.a > 0.002) {
      pmCol = orb.rgb * orb.a + pmCol * (1.0 - orb.a);
      accA = orb.a + accA * (1.0 - orb.a);
    }
  }

  // 24h Great Pyramids drawn BEHIND the ridge crest so every base embeds solidly into the sand
  if (u_pyramids > 0.005) {
    vec4 pyr = renderPyramids(uv, aspect, u_isDark, u_pyramids, u_orbitProg, pyrDrop);
    if (pyr.a > 0.002) {
      pmCol = pyr.rgb * pyr.a + pmCol * (1.0 - pyr.a);
      accA = pyr.a + accA * (1.0 - pyr.a);
    }
  }

  // Unified solid sand body with clean anti-aliased edge (zero trailing dots or edge scatter)
  float visBack = smoothstep(0.002, 0.012, yBack);
  float maskBack = (1.0 - smoothstep(yBack - pxAA, yBack + pxAA, uv.y)) * visBack * farDispMask;
  if (maskBack > 0.002) {
    vec3 cSand = shadeSingleDune(uv, yBack, slopeBack, t * 0.55, mShift, mMask, sA, fill, endShade);
    // Grounded contact AO + directional cast shadows projecting across the sand from all 3 pyramids
    if (u_pyramids > 0.005) {
      float opS = clamp(u_orbitProg, 0.0, 1.0);
      float sunLean = mix(0.62, -0.58, clamp(fract(opS + 0.06) / 0.60, 0.0, 1.0));
      float dDown = max(0.0, yBack - uv.y);
      float skewX = uv.x - dDown * sunLean;
      float aoBase = smoothstep(0.02, 0.10, uv.x) * (1.0 - smoothstep(0.45, 0.56, uv.x)) * exp(-dDown * 22.0);
      float shM = gauss(skewX, 0.10, 0.065) * exp(-dDown * 12.0);
      float shK = gauss(skewX, 0.25, 0.105) * exp(-dDown * 8.5);
      float shF = gauss(skewX, 0.42, 0.088) * exp(-dDown * 10.5);
      float castSh = clamp(max(aoBase * 0.62, max(shM * 0.46, max(shK * 0.58, shF * 0.48))), 0.0, 0.72);
      cSand *= mix(1.0, u_isDark > 0.5 ? 0.58 : 0.72, castSh * u_pyramids);
    }
    pmCol = cSand * maskBack + pmCol * (1.0 - maskBack);
    accA = maskBack + accA * (1.0 - maskBack);
  }

  gl_FragColor = vec4(clamp(pmCol, 0.0, 1.0), clamp(accA, 0.0, 1.0));
}
`

/* ---------------------------------------------------------------------------
 * 3. Dedicated PBR Raymarched Hero Artifact WebGL Shader
 *    - 15s: Pocket Brass Sundial (anisotropic brushed brass, knurled bezel,
 *           travertine dial plate, engraved hour ticks + compass rose, raised
 *           cutout triangular gnomon casting real raymarched soft shadow!)
 *    - 5m:  Heirloom Blown-Glass Hourglass (the SOLE hourglass - lathed Fresnel
 *           glass, studio softbox highlights, stepped brass caps, 3 tie pillars,
 *           stratified granular quartz sand, funnel dimple, pouring stream,
 *           caustic amber light pool, full 3D flip rotation!)
 *    - 2h:  Antique Brass Armillary Sphere (nested beveled meridian, horizon,
 *           ecliptic, and colure rings rotating smoothly around a burnished
 *           sun sphere and orbiting moon bead atop a carved stone plinth).
 * ------------------------------------------------------------------------- */

const HERO_ARTIFACT_FRAG_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 v_uv;
uniform vec2 u_res;
uniform float u_time;
uniform float u_sundial;
uniform float u_hourglass;
uniform float u_armillary;
uniform float u_armSweep;
uniform float u_sunSweep;
uniform float u_fillTop;
uniform float u_fillBot;
uniform float u_flipRot;
uniform float u_shake;
uniform float u_flowing;
uniform float u_isDark;
uniform float u_reduced;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise2(p);
    p *= 2.03;
    a *= 0.5;
  }
  return v;
}

mat2 rot2(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float smax(float a, float b, float k) {
  return -smin(-a, -b, k);
}

float sdCylinder(vec3 p, float r, float h) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r, h);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));
}

float sdRoundCyl(vec3 p, float r, float h, float bevel) {
  vec2 d = abs(vec2(length(p.xz), p.y)) - vec2(r - bevel, h - bevel);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - bevel;
}

float sdTriPrismGnomon(vec3 p) {
  // Sleek classic nautical brass gnomon fin with beveled edges and circular cutout eyelet
  float thick = 0.016;
  float xSlope = (p.x - 0.14) * 0.92 + (p.y - 0.04) * 0.85;
  float dBox = max(abs(p.z) - thick, max(-p.y + 0.03, p.x - 0.18));
  // Lowered sleek slope peaking cleanly at y ~ 0.28 so it frames with breathing room
  float dHyp = (p.y - 0.035) * 0.78 - (p.x + 0.22) * 0.62;
  float dFin = smax(dBox, dHyp, 0.006);
  float dHole = length(vec2(p.x - 0.068, p.y - 0.105)) - 0.030;
  dFin = max(dFin, -dHole);
  return dFin + 0.0002 * xSlope;
}

/* --------------------- 15s: PBR Pocket Brass Sundial --------------------- */

// matId: 0 = brushed brass plinth/bezel, 1 = travertine dial plate, 2 = brass gnomon
float mapSundial(vec3 p, out float matId) {
  float r = length(p.xz);
  float ang = atan(p.z, p.x);

  // Machined brass housing with stepped rim & knurled radial grip edge
  float dBase = sdRoundCyl(p + vec3(0.0, 0.025, 0.0), 0.43, 0.055, 0.012);
  float knurl = sin(ang * 48.0) * 0.0022 * smoothstep(0.39, 0.43, r) * (1.0 - smoothstep(0.022, 0.035, abs(p.y + 0.025)));
  dBase += knurl;

  float dBezel = sdRoundCyl(p - vec3(0.0, 0.035, 0.0), 0.425, 0.022, 0.009);
  float dWell = sdCylinder(p - vec3(0.0, 0.052, 0.0), 0.362, 0.036);
  float dBrass = smax(min(dBase, dBezel), -dWell, 0.004);

  // Recessed travertine stone dial plate
  float dPlate = sdCylinder(p - vec3(0.0, 0.024, 0.0), 0.366, 0.014);

  // Raised triangular gnomon rotated slightly for handsome profile
  vec3 gp = p;
  gp.xz = rot2(-0.42) * gp.xz;
  float dGnomon = sdTriPrismGnomon(gp);
  float dPin = sdRoundCyl(p - vec3(0.0, 0.044, 0.0), 0.022, 0.012, 0.005);

  matId = 0.0;
  float d = dBrass;
  if (dPlate < d) {
    d = dPlate;
    matId = 1.0;
  }
  if (dGnomon < d) {
    d = dGnomon;
    matId = 2.0;
  }
  if (dPin < d) {
    d = dPin;
    matId = 2.0;
  }
  return d;
}

vec3 calcSundialNormal(vec3 p) {
  float e = 0.0014;
  float m;
  return normalize(vec3(
    mapSundial(p + vec3(e, 0.0, 0.0), m) - mapSundial(p - vec3(e, 0.0, 0.0), m),
    mapSundial(p + vec3(0.0, e, 0.0), m) - mapSundial(p - vec3(0.0, e, 0.0), m),
    mapSundial(p + vec3(0.0, 0.0, e), m) - mapSundial(p - vec3(0.0, 0.0, e), m)
  ));
}

vec4 renderSundial(vec2 uv, float aspect, float isDark, float fadeAlpha, float sunSweep) {
  if (fadeAlpha <= 0.005) return vec4(0.0);

  vec2 sp = vec2((uv.x - 0.5) * aspect, uv.y - 0.52);
  vec3 ro = vec3(0.0, 1.06, 1.62);
  vec3 ta = vec3(0.0, 0.06, 0.0);
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(sp.x * uu + sp.y * vv + 1.88 * ww);

  // Moving sunlight casting real sweeping gnomon shadow across hour ticks
  float sunAng = -2.2 + sunSweep * 2.15;
  vec3 L = normalize(vec3(cos(sunAng) * 0.72, 0.56, sin(sunAng) * 0.62));

  float t = 0.5;
  float matId = 0.0;
  bool hit = false;
  for (int i = 0; i < 64; i++) {
    vec3 p = ro + rd * t;
    float d = mapSundial(p, matId);
    if (d < 0.0009) {
      hit = true;
      break;
    }
    t += d * 0.88;
    if (t > 2.8) break;
  }

  // Contact shadow on card plane y = -0.075 when ray misses sundial
  if (!hit) {
    if (rd.y < -0.001) {
      float tp = (-0.075 - ro.y) / rd.y;
      if (tp > 0.0) {
        vec3 pp = ro + rd * tp;
        float distR = length(pp.xz);
        float shAlpha = (1.0 - smoothstep(0.32, 0.52, distR)) * (isDark > 0.5 ? 0.58 : 0.24);
        return vec4(vec3(isDark > 0.5 ? 0.0 : 0.16, isDark > 0.5 ? 0.0 : 0.10, isDark > 0.5 ? 0.0 : 0.04), shAlpha * fadeAlpha);
      }
    }
    return vec4(0.0);
  }

  vec3 p = ro + rd * t;
  vec3 N = calcSundialNormal(p);
  vec3 V = -rd;
  vec3 H = normalize(L + V);

  // Soft raymarched gnomon shadow across the limestone dial
  float sh = 1.0;
  float st = 0.012;
  float dm;
  for (int i = 0; i < 20; i++) {
    float sd = mapSundial(p + L * st, dm);
    sh = min(sh, clamp(10.0 * sd / st, 0.0, 1.0));
    st += clamp(sd, 0.008, 0.04);
    if (st > 0.55 || sh < 0.03) break;
  }

  float ao = 1.0;
  for (int i = 1; i <= 3; i++) {
    float h = 0.012 * float(i);
    ao -= max(0.0, h - mapSundial(p + N * h, dm)) * (2.4 / float(i));
  }
  ao = clamp(ao, 0.25, 1.0);

  vec3 col = vec3(0.0);
  if (matId > 0.5 && matId < 1.5) {
    // Rich honed sandstone-travertine dial plate with diagonal calcite veining & bevel shadow
    float r = length(p.xz);
    float ang = atan(p.z, p.x);
    float stone = fbm2(p.xz * 26.0);
    float vein = smoothstep(0.32, 0.78, sin((p.x * 11.0 + p.z * 7.5) + stone * 3.2) * 0.5 + 0.5);
    float pit = smoothstep(0.70, 0.94, noise2(p.xz * 82.0));
    vec3 ivory = isDark > 0.5
      ? mix(vec3(0.18, 0.14, 0.09), vec3(0.28, 0.22, 0.14), stone * 0.7 + vein * 0.3)
      : mix(vec3(0.79, 0.67, 0.47), vec3(0.93, 0.85, 0.69), stone * 0.68 + vein * 0.32);
    ivory *= 1.0 - pit * 0.11;
    // Recessed inner bevel shadow beneath raised brass bezel rim
    float wellAO = mix(0.68, 1.0, 1.0 - smoothstep(0.295, 0.365, r));
    ivory *= wellAO;

    // Engraved concentric chapter rings + 12 hour lines + 24 half-hour dots + 8-point compass star
    float ring1 = 1.0 - smoothstep(0.0028, 0.0085, abs(r - 0.322));
    float ring2 = 1.0 - smoothstep(0.0022, 0.0068, abs(r - 0.224));
    float ring3 = 1.0 - smoothstep(0.0018, 0.0056, abs(r - 0.165));
    float tickPhase = abs(fract((ang + 3.14159265) / 6.2831853 * 12.0 + 0.5) - 0.5);
    float isTick = (1.0 - smoothstep(0.018, 0.048, tickPhase)) * smoothstep(0.224, 0.232, r) * (1.0 - smoothstep(0.320, 0.328, r));
    float minorPhase = abs(fract((ang + 3.14159265) / 6.2831853 * 24.0 + 0.5) - 0.5);
    float isMinor = (1.0 - smoothstep(0.032, 0.072, minorPhase)) * smoothstep(0.286, 0.292, r) * (1.0 - smoothstep(0.318, 0.323, r)) * 0.65;
    float majorPhase = abs(fract((ang + 3.14159265) / 6.2831853 * 4.0 + 0.5) - 0.5);
    float isMajor = (1.0 - smoothstep(0.015, 0.038, majorPhase)) * smoothstep(0.168, 0.178, r) * (1.0 - smoothstep(0.332, 0.340, r));
    float starAng = abs(sin(ang * 4.0));
    float star = (1.0 - smoothstep(0.0, 0.17, starAng)) * (1.0 - smoothstep(0.02, 0.162, r)) * 0.68;

    float etch = clamp(max(max(ring1 * 0.85, max(ring2 * 0.68, ring3 * 0.52)), max(max(isTick * 0.90, isMinor), max(isMajor, star))), 0.0, 1.0);
    vec3 etchCol = isDark > 0.5 ? vec3(0.90, 0.72, 0.42) : vec3(0.22, 0.13, 0.045);
    ivory = mix(ivory, etchCol, etch * 0.88);
    // Warm sunlit bounce spilling softly off inner brass rim onto dial plate
    ivory += vec3(0.14, 0.09, 0.03) * smoothstep(0.26, 0.36, r) * (isDark > 0.5 ? 0.35 : 0.28);

    float ndl = clamp(dot(N, L), 0.0, 1.0);
    col = ivory * mix(isDark > 0.5 ? 0.40 : 0.56, 1.08, ndl * sh) * ao;
  } else {
    // Rich aged champagne-gold brushed brass PBR metal (plinth, knurled bezel, raised gnomon fin)
    float r = length(p.xz);
    float brush = noise2(vec2(r * 170.0, atan(p.z, p.x) * 3.0)) - 0.5;
    float brush2 = noise2(vec2(p.x * 130.0, p.y * 85.0)) - 0.5;
    N = normalize(N + vec3(brush * 0.065, brush2 * 0.04, brush * 0.065));

    vec3 R = reflect(-V, N);
    float fres = 0.74 + 0.26 * pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 3.6);
    float envSky = smoothstep(-0.2, 0.75, R.y);
    float softbox1 = pow(max(dot(R, normalize(vec3(-0.55, 0.72, 0.42))), 0.0001), 20.0);
    float softbox2 = pow(max(dot(R, normalize(vec3(0.65, 0.38, 0.55))), 0.0001), 28.0);
    vec3 brassBase = isDark > 0.5 ? vec3(0.84, 0.64, 0.33) : vec3(0.90, 0.71, 0.37);
    vec3 brassDark = isDark > 0.5 ? vec3(0.22, 0.14, 0.055) : vec3(0.32, 0.20, 0.075);
    float ndl = clamp(dot(N, L), 0.0, 1.0);
    float spec = pow(max(dot(N, H), 0.0001), 46.0) * 1.18;

    col = mix(brassDark, brassBase, 0.26 + 0.74 * (envSky * 0.52 + ndl * 0.48 * sh));
    col += vec3(1.0, 0.94, 0.78) * (softbox1 * 0.60 + softbox2 * 0.28 + spec * sh) * fres;
    col *= ao;
  }

  return vec4(clamp(col, 0.0, 1.0), fadeAlpha);
}

/* --------------------- 5m: PBR Blown-Glass Hourglass --------------------- */

// Classic hourglass S-curve double-bulb profile (narrow sculpted waist, rounded belly tucked cleanly inside brass columns)
float bulbRadius(float ay) {
  float u = clamp(ay / 0.382, 0.0, 1.0);
  float s = smoothstep(0.0, 0.80, u);
  float belly = sin(pow(max(u, 0.0001), 0.90) * 1.98);
  return 0.019 + 0.194 * (0.35 * s * s + 0.65 * pow(max(belly, 0.0001), 0.92)) * (1.0 - 0.10 * smoothstep(0.76, 1.0, u));
}

float sdBulbOuter(vec3 p) {
  float ay = abs(p.y);
  float rProf = bulbRadius(ay);
  float dRad = length(p.xz) - rProf;
  float dCap = ay - 0.386;
  return max(dRad, dCap);
}

// Brass hardware: stepped end-caps, bulb collars, and 2 flanking turned pillars (ZERO rear center rod blocking glass!)
float mapHGBrass(vec3 p) {
  float ay = abs(p.y);
  float dCap = sdRoundCyl(vec3(p.x, ay - 0.414, p.z), 0.264, 0.028, 0.009);
  float dRim = sdRoundCyl(vec3(p.x, ay - 0.382, p.z), 0.206, 0.012, 0.005);

  // 2 open flanking turned brass columns at x = +/-0.242 (leaves glass bulb & waist 100% clear)
  vec3 pp = vec3(abs(p.x) - 0.242, p.y, p.z);
  float rP = 0.0122;
  float dP = sdCylinder(pp, rP, 0.402);
  // Subtle heirloom turned brass rings near end caps and mid-height
  float dRingEnd = sdRoundCyl(vec3(pp.x, ay - 0.344, pp.z), 0.0185, 0.007, 0.0035);
  float dRingMid = sdRoundCyl(pp, 0.0165, 0.0055, 0.003);
  float dPillars = min(dP, min(dRingEnd, dRingMid));

  return min(min(dCap, dRim), dPillars);
}

// Smooth lower mound apex height helper (shared between SDF, ripples, and analytical stream)
float hgApexY(float fillBot) {
  float botFloor = -0.376;
  float moundH = 0.290 * pow(max(fillBot, 0.001), 0.80);
  return botFloor + moundH;
}

// Granular ultra-fine silica sand inside upper & lower blown-glass bulbs (stream is composited analytically for silkiness)
float mapHGSand(vec3 p, float fillTop, float fillBot, float flowAmt, float t) {
  float dGlassIn = sdBulbOuter(p) + 0.009;
  float rXZ = length(p.xz);
  float dSand = 10.0;

  // Upper bulb sand with natural breathing concave funnel meniscus
  if (fillTop > 0.005) {
    float topH = 0.036 + 0.312 * pow(max(fillTop, 0.001), 0.84);
    float breath = flowAmt > 0.01 ? sin(t * 1.45) * 0.0028 * flowAmt : 0.0;
    float funnel = (0.018 + flowAmt * 0.044 + breath) * exp(-rXZ * rXZ * 95.0)
                 + (0.012 + flowAmt * 0.016) * (1.0 - smoothstep(0.0, 0.145, rXZ));
    float rimRise = 0.011 * pow(clamp(rXZ / 0.195, 0.0001, 1.0), 1.85);
    float wave = (noise2(p.xz * 22.0 + vec2(3.1, flowAmt > 0.01 ? t * 0.12 : 0.0)) - 0.5) * 0.006;
    float dTop = p.y - (topH - funnel + rimRise + wave);
    float dNeck = -p.y + (flowAmt > 0.01 ? -0.002 : 0.006);
    // Smooth glass-wall meniscus bevel eliminates sharp seam line
    float dUp = smax(dGlassIn, max(dNeck, dTop), 0.008);
    dSand = min(dSand, dUp);
  }

  // Lower bulb sand forming softly rounded natural angle-of-repose cone mound
  if (fillBot > 0.005) {
    float botFloor = -0.376;
    float apexY = hgApexY(fillBot);
    float impactDimple = flowAmt * 0.0065 * exp(-rXZ * rXZ * 3800.0);
    float coneDrop = sqrt(rXZ * rXZ + 0.0009) * 0.50 + rXZ * rXZ * 0.26;
    float waveB = (noise2(p.xz * 26.0 + 9.4) - 0.5) * 0.0045;
    float dCone = p.y - (apexY - coneDrop - impactDimple + waveB);
    // Softly beveled contact where sand cone presses against curved glass bulb (zero hard horizontal band!)
    float dLow = smax(dGlassIn, smax(dCone, botFloor - p.y, 0.005), 0.011);
    dSand = min(dSand, dLow);
  }

  return dSand;
}

float mapHGOpaque(vec3 p, float fillTop, float fillBot, float flowAmt, float t, out float matId) {
  float dBrass = mapHGBrass(p);
  float dSand = mapHGSand(p, fillTop, fillBot, flowAmt, t);
  if (dBrass < dSand) {
    matId = 0.0;
    return dBrass;
  }
  matId = 1.0;
  return dSand;
}

vec3 calcHGOpaqueNormal(vec3 p, float fillTop, float fillBot, float flowAmt, float t) {
  float e = 0.0014;
  float m;
  return normalize(vec3(
    mapHGOpaque(p + vec3(e, 0.0, 0.0), fillTop, fillBot, flowAmt, t, m) - mapHGOpaque(p - vec3(e, 0.0, 0.0), fillTop, fillBot, flowAmt, t, m),
    mapHGOpaque(p + vec3(0.0, e, 0.0), fillTop, fillBot, flowAmt, t, m) - mapHGOpaque(p - vec3(0.0, e, 0.0), fillTop, fillBot, flowAmt, t, m),
    mapHGOpaque(p + vec3(0.0, 0.0, e), fillTop, fillBot, flowAmt, t, m) - mapHGOpaque(p - vec3(0.0, 0.0, e), fillTop, fillBot, flowAmt, t, m)
  ));
}

vec3 calcGlassNormal(vec3 p) {
  float e = 0.0015;
  return normalize(vec3(
    sdBulbOuter(p + vec3(e, 0.0, 0.0)) - sdBulbOuter(p - vec3(e, 0.0, 0.0)),
    sdBulbOuter(p + vec3(0.0, e, 0.0)) - sdBulbOuter(p - vec3(0.0, e, 0.0)),
    sdBulbOuter(p + vec3(0.0, 0.0, e)) - sdBulbOuter(p - vec3(0.0, 0.0, e))
  ));
}

// Analytical translucent falling silica stream + air mist + bouncing apex sand beads
vec4 evalHGStreamAndSplash(vec3 roR, vec3 rdR, float maxT, float fillTop, float fillBot, float flowAmt, float t, float isDark) {
  if (flowAmt <= 0.01 || fillTop <= 0.012) return vec4(0.0);

  float apexY = hgApexY(fillBot);
  // Actual rendered cone peak includes sqrt(0.0009) * 0.50 = 0.015 smoothing offset
  float crestY = apexY - 0.015;
  float streamTop = 0.042;
  float streamBot = crestY - 0.009;
  if (streamTop <= streamBot) return vec4(0.0);

  vec3 pm = vec3(0.0);
  float acc = 0.0;

  // Closest point of camera ray to the hourglass vertical axis (x, z ~ 0)
  float denom = max(dot(rdR.xz, rdR.xz), 0.00001);
  float ts = -dot(roR.xz, rdR.xz) / denom;
  if (ts > 0.1 && ts < maxT) {
    vec3 ps = roR + rdR * ts;
    if (ps.y >= streamBot && ps.y <= streamTop) {
      float fallDist = max(0.0, streamTop - ps.y);
      float swayAmp = (0.0009 + fallDist * 0.0032) * (0.65 + 0.35 * flowAmt);
      float swayX = sin(ps.y * 24.0 + t * 7.8) * swayAmp + sin(ps.y * 52.0 + t * 13.5) * 0.00045;
      float swayZ = cos(ps.y * 19.0 + t * 6.5) * swayAmp * 0.7;
      float dAxis = length(ps.xz - vec2(swayX, swayZ));

      // Gravity continuity taper: wider at neck exit, silky-thin mid-air, fanning slightly into impact mist
      float neckFade = smoothstep(streamTop, streamTop - 0.014, ps.y);
      float impactFan = smoothstep(0.048, 0.0, ps.y - crestY);
      float rCore = mix(0.0040, 0.0021, smoothstep(0.0, 0.16, fallDist)) * mix(0.76, 1.0, flowAmt);
      rCore += impactFan * 0.0034;
      float rHalo = rCore * 3.1;

      // Downward-accelerating granular falling streaks (zero rigid solid pipe!)
      float fallSpeed = 0.56 + 0.34 * flowAmt;
      float stretchY = ps.y + t * fallSpeed * (0.85 + 0.55 * sqrt(fallDist + 0.012));
      float streakA = noise2(vec2(stretchY * 145.0, dAxis * 650.0 + sin(ps.y * 30.0) * 1.4));
      float streakB = noise2(vec2(stretchY * 260.0 + 7.2, ps.y * 42.0 - t * 6.0));
      float grainFlow = mix(0.46, 1.0, streakA * 0.65 + streakB * 0.35);

      float coreMask = smoothstep(rCore * 1.45, rCore * 0.12, dAxis);
      float haloMask = exp(-dAxis * dAxis / max(0.000004, rHalo * rHalo)) * (0.20 + impactFan * 0.24);
      float endsMask = smoothstep(streamBot - 0.003, streamBot + 0.009, ps.y) * (0.82 + 0.18 * neckFade);
      float streamA = clamp((coreMask * 0.80 * grainFlow + haloMask * 0.32) * endsMask * (0.68 + 0.32 * flowAmt), 0.0, 0.90);

      vec3 sLight = isDark > 0.5 ? vec3(0.98, 0.86, 0.60) : vec3(0.95, 0.84, 0.58);
      vec3 sCore = isDark > 0.5 ? vec3(0.86, 0.68, 0.39) : vec3(0.82, 0.64, 0.37);
      vec3 sCol = mix(sCore, sLight, clamp(streakB * 0.6 + coreMask * 0.45 + impactFan * 0.25, 0.0, 1.0));
      // Subtle micro-sparkle glints riding down the falling thread
      float glint = smoothstep(0.84, 0.99, noise2(vec2(stretchY * 320.0, 19.7)));
      sCol += vec3(1.0, 0.97, 0.86) * glint * 0.32 * coreMask;

      pm = sCol * streamA;
      acc = streamA;
    }

    // Soft backlit dust puff seated flush at the lower cone peak
    float dyImp = ps.y - (crestY + 0.002);
    float dImp = length(vec2(length(ps.xz), dyImp * 1.35));
    float puffA = exp(-dImp * dImp / 0.00042) * 0.30 * (0.65 + 0.35 * flowAmt);
    vec3 puffCol = isDark > 0.5 ? vec3(0.96, 0.84, 0.56) : vec3(0.95, 0.85, 0.62);
    pm = puffCol * puffA + pm * (1.0 - puffA);
    acc = puffA + acc * (1.0 - puffA);
  }

  // 10 tiny animated bouncing silica beads hopping off the cone apex
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float phase = fract(t * (1.55 + mod(fi, 3.0) * 0.34) + fi * 0.37);
    float ang = fi * 2.399963 + sin(t * 0.7 + fi) * 0.35;
    float reach = 0.005 + (0.018 + 0.016 * fract(fi * 0.618)) * phase;
    float hopY = 4.0 * phase * (1.0 - phase) * (0.008 + 0.012 * fract(fi * 0.43));
    vec3 bPos = vec3(cos(ang) * reach, crestY + hopY - 0.001 - reach * 0.14, sin(ang) * reach);
    float tb = dot(bPos - roR, rdR);
    if (tb > 0.1 && tb < maxT) {
      float db = length(roR + rdR * tb - bPos);
      float lifeA = (1.0 - phase) * smoothstep(0.0, 0.10, phase) * (0.65 + 0.35 * flowAmt);
      float beadA = smoothstep(0.0036, 0.0008, db) * lifeA * 0.90;
      if (beadA > 0.01) {
        vec3 bCol = isDark > 0.5 ? vec3(0.99, 0.88, 0.64) : vec3(0.96, 0.84, 0.56);
        pm = bCol * beadA + pm * (1.0 - beadA);
        acc = beadA + acc * (1.0 - beadA);
      }
    }
  }

  if (acc <= 0.002) return vec4(0.0);
  return vec4(clamp(pm / acc, 0.0, 1.0), clamp(acc, 0.0, 1.0));
}

vec4 renderHourglass(vec2 uv, float aspect, float isDark, float fadeAlpha, float fillTop, float fillBot, float flipRot, float flowing, float t) {
  if (fadeAlpha <= 0.005) return vec4(0.0);

  float flowAmt = clamp(flowing, 0.0, 1.0);
  vec2 sp = vec2((uv.x - 0.5) * aspect, uv.y - 0.53);
  vec3 ro = vec3(0.0, 0.04, 1.92);
  vec3 rd = normalize(vec3(sp.x, sp.y - 0.015, -1.60));
  vec3 L = normalize(vec3(-0.62, 0.68, 0.54));

  // Apply flip/shake rotation cleanly around hourglass center
  mat2 rFlip = rot2(flipRot);
  vec3 roR = vec3(rFlip * ro.xy, ro.z);
  vec3 rdR = vec3(rFlip * rd.xy, rd.z);

  // Subtle floor contact shadow + golden amber caustic pool below base cap
  vec4 ground = vec4(0.0);
  if (rd.y < -0.001) {
    float tp = (-0.460 - ro.y) / rd.y;
    if (tp > 0.0 && tp < 3.5) {
      vec3 gp = ro + rd * tp;
      float gDist = length(gp.xz);
      float shA = (1.0 - smoothstep(0.14, 0.39, gDist)) * (isDark > 0.5 ? 0.58 : 0.20);
      vec3 shCol = vec3(isDark > 0.5 ? 0.0 : 0.16, isDark > 0.5 ? 0.0 : 0.10, isDark > 0.5 ? 0.0 : 0.04);
      // Warm caustic glow refracted through bottom sand cone
      float cDist = length(gp.xz - vec2(0.09, 0.02));
      float cA = (1.0 - smoothstep(0.0, 0.26, cDist)) * (0.12 + 0.22 * fillBot);
      vec3 cCol = vec3(0.92, 0.68, 0.28);
      float totA = clamp(shA + cA * 0.62, 0.0, 1.0);
      ground = vec4(mix(shCol, cCol, cA / max(0.001, totA)), totA);
    }
  }

  // Pass 1: Trace front blown-glass wall for Fresnel edge + clean white window ribbons
  float tGlass = 0.4;
  bool hitGlass = false;
  for (int i = 0; i < 42; i++) {
    vec3 p = roR + rdR * tGlass;
    float d = sdBulbOuter(p);
    if (d < 0.0012) {
      hitGlass = true;
      break;
    }
    tGlass += d * 0.85;
    if (tGlass > 2.6) break;
  }

  // Pass 2: Trace opaque interior (turned brass caps, flanking columns, fine silica sand)
  float tOp = 0.4;
  float matId = 0.0;
  bool hitOp = false;
  for (int i = 0; i < 64; i++) {
    vec3 p = roR + rdR * tOp;
    float d = mapHGOpaque(p, fillTop, fillBot, flowAmt, t, matId);
    if (d < 0.001) {
      hitOp = true;
      break;
    }
    tOp += d * 0.72;
    if (tOp > 2.6) break;
  }

  vec3 pmCol = ground.rgb * ground.a;
  float accA = ground.a;

  // Composite opaque core behind glass
  if (hitOp) {
    vec3 p = roR + rdR * tOp;
    vec3 N = calcHGOpaqueNormal(p, fillTop, fillBot, flowAmt, t);
    vec3 V = -rdR;
    vec3 H = normalize(L + V);
    float ndl = clamp(dot(N, L), 0.0, 1.0);

    vec3 opCol;
    if (matId < 0.5) {
      // Turned brushed brass caps, collars, and flanking columns
      float ang = atan(p.z, p.x);
      float brush = noise2(vec2(p.y * 165.0, ang * 4.0)) - 0.5;
      N = normalize(N + vec3(brush * 0.05, brush * 0.035, brush * 0.05));
      vec3 R = reflect(-V, N);
      float fres = 0.65 + 0.35 * pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 4.0);
      float sb1 = pow(max(dot(R, normalize(vec3(-0.6, 0.7, 0.45))), 0.0001), 16.0);
      float sb2 = pow(max(dot(R, normalize(vec3(0.65, 0.2, 0.6))), 0.0001), 22.0);
      vec3 bHi = isDark > 0.5 ? vec3(0.86, 0.69, 0.40) : vec3(0.89, 0.74, 0.44);
      vec3 bLo = isDark > 0.5 ? vec3(0.24, 0.16, 0.07) : vec3(0.44, 0.30, 0.13);
      float spec = pow(max(dot(N, H), 0.0001), 40.0);
      opCol = mix(bLo, bHi, 0.26 + 0.74 * ndl);
      opCol += vec3(1.0, 0.95, 0.80) * (sb1 * 0.48 + sb2 * 0.26 + spec * 0.82) * fres;
    } else {
      // Ultra-fine silky quartz sand (multi-scale smooth noise + 1px screen shimmer, ZERO blocky pixel squares!)
      float rXZ = length(p.xz);
      float isLower = step(p.y, 0.0);
      float apexY = hgApexY(fillBot);

      // Gentle downhill cascading micro-ripples on lower cone slope while sand is trickling
      float avalanche = 0.0;
      if (isLower > 0.5 && flowAmt > 0.01 && p.y > apexY - 0.16) {
        float slopeBand = smoothstep(apexY - 0.16, apexY - 0.015, p.y);
        avalanche = sin(rXZ * 135.0 - t * (5.2 + 4.0 * flowAmt) + noise2(p.xz * 28.0) * 3.2) * 0.028 * slopeBand * flowAmt;
      }

      // Soft settled strata bands + multi-octave smooth quartz grain (no floor() blocks!)
      float strataWarp = noise2(p.xz * 18.0 + 2.4) * 1.6;
      float strata = sin(p.y * 62.0 + strataWarp) * 0.5 + 0.5;
      float fine1 = noise2(p.xy * 115.0 + vec2(p.z * 78.0, 4.1));
      float fine2 = noise2(p.xz * 165.0 + vec2(p.y * 220.0, 11.7));
      float grainPx = hash21(floor(gl_FragCoord.xy) + (flowAmt > 0.01 && isLower > 0.5 && p.y > apexY - 0.05 ? floor(t * 24.0) * 0.13 : 0.0));
      float microGrain = (fine1 * 0.45 + fine2 * 0.35 + grainPx * 0.20) - 0.5;

      vec3 sHi = isDark > 0.5 ? vec3(0.95, 0.80, 0.52) : vec3(0.96, 0.87, 0.66);
      vec3 sMid = isDark > 0.5 ? vec3(0.79, 0.60, 0.32) : vec3(0.87, 0.70, 0.43);
      vec3 sLo = isDark > 0.5 ? vec3(0.46, 0.30, 0.13) : vec3(0.64, 0.46, 0.23);

      // Smooth wrap lighting eliminates sharp dark-band seam where sand meets curved glass wall
      float wrap = clamp((dot(N, L) + 0.64) / 1.64, 0.0, 1.0);
      opCol = mix(sLo, sHi, smoothstep(0.12, 0.94, wrap));
      opCol = mix(opCol, sMid, 0.22 * (1.0 - strata * 0.45));
      opCol += avalanche * vec3(0.95, 0.80, 0.52);
      opCol += microGrain * 0.048;

      // Subtle warm glass-edge bounce light + gentle apex landing brighten
      float rimBounce = pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 2.4) * (isDark > 0.5 ? 0.10 : 0.14);
      opCol += vec3(0.98, 0.88, 0.68) * rimBounce;
      if (isLower > 0.5 && flowAmt > 0.01) {
        float impactGlow = exp(-rXZ * rXZ * 1800.0) * smoothstep(apexY - 0.03, apexY, p.y) * 0.14 * flowAmt;
        opCol += vec3(1.0, 0.94, 0.78) * impactGlow;
      }

      // Delicate single-pixel quartz sparkle glints weighted to sunlit side (no floating dots in shadow)
      float mica = smoothstep(0.985, 0.999, hash21(floor(gl_FragCoord.xy) * 1.17 + vec2(3.7, 9.1)));
      opCol += vec3(1.0, 0.97, 0.88) * mica * (0.04 + 0.34 * smoothstep(0.15, 0.85, ndl));

      // Soft ambient occlusion tucked under top cap rim / glass curve
      float capAO = 1.0 - 0.18 * smoothstep(0.32, 0.382, abs(p.y));
      opCol *= capAO;
    }

    pmCol = opCol;
    accA = 1.0;
  }

  // Composite analytical translucent falling silica stream + bouncing apex splash beads inside glass
  vec4 stream = evalHGStreamAndSplash(roR, rdR, hitOp ? tOp : 2.6, fillTop, fillBot, flowAmt, t, isDark);
  if (stream.a > 0.004) {
    pmCol = stream.rgb * stream.a + pmCol * (1.0 - stream.a);
    accA = stream.a + accA * (1.0 - stream.a);
  }

  // Composite crisp blown borosilicate glass (negative-fill slate rim visible on bright white + pure white studio ribbons)
  if (hitGlass && (!hitOp || tGlass <= tOp + 0.002)) {
    vec3 pG = roR + rdR * tGlass;
    vec3 NG = calcGlassNormal(pG);
    vec3 V = -rdR;
    float ndv = clamp(dot(NG, V), 0.0, 1.0);
    float fres = pow(max(1.0 - ndv, 0.0001), 2.8);
    float outerLine = smoothstep(0.55, 0.90, 1.0 - ndv);
    float wallD = ndv - 0.32;
    float innerWall = exp(-(wallD * wallD) / 0.0045) * (isDark > 0.5 ? 0.18 : 0.24);

    vec3 R = reflect(-V, NG);
    // Crisp curved pure-white studio window reflections hugging the blown-glass contour
    float ribbonL = smoothstep(0.088, 0.015, abs(R.x + 0.56)) * smoothstep(0.18, 0.62, R.z) * smoothstep(-0.80, -0.22, R.y) * smoothstep(0.86, 0.20, R.y);
    float ribbonR = smoothstep(0.052, 0.009, abs(R.x - 0.66)) * smoothstep(0.20, 0.62, R.z) * smoothstep(-0.70, 0.68, R.y) * 0.46;
    float specHi = pow(max(dot(R, L), 0.0001), 72.0) * 0.88;
    // Continuous thick-glass refraction band uniting top and bottom bulbs through the pinched waist
    float waistBand = exp(-pG.y * pG.y / 0.00085);

    // Negative-fill dark cool-slate grazing rim makes both empty glass bulbs crisp on white background
    vec3 coolEdge = isDark > 0.5 ? vec3(0.84, 0.82, 0.76) : vec3(0.30, 0.39, 0.48);
    vec3 bodyTint = isDark > 0.5 ? vec3(0.76, 0.78, 0.82) : vec3(0.72, 0.80, 0.87);
    vec3 warmBounce = vec3(0.88, 0.72, 0.44);
    vec3 edgeTint = mix(bodyTint, coolEdge, clamp(outerLine * 0.88 + fres * 0.55 + waistBand * 0.35, 0.0, 1.0));
    edgeTint = mix(edgeTint, warmBounce, smoothstep(-0.08, -0.35, pG.y) * (1.0 - outerLine) * 0.30);

    float edgeA = (isDark > 0.5 ? 0.045 : 0.055)
                + fres * (isDark > 0.5 ? 0.38 : 0.40)
                + outerLine * (isDark > 0.5 ? 0.28 : 0.42)
                + waistBand * (isDark > 0.5 ? 0.14 : 0.20)
                + innerWall * (isDark > 0.5 ? 0.22 : 0.32);
    float finalEdgeA = clamp(edgeA, 0.0, 0.72) * (hitOp ? 0.34 : 0.94);

    pmCol = edgeTint * finalEdgeA + pmCol * (1.0 - finalEdgeA);
    accA = finalEdgeA + accA * (1.0 - finalEdgeA);

    // Composite pure white highlights separately so they NEVER mix with coolEdge into a gray smudge
    float hiA = clamp(ribbonL * 0.58 + ribbonR * 0.30 + specHi * 0.68 + waistBand * 0.30 + innerWall * 0.28, 0.0, 0.90);
    if (hiA > 0.003) {
      vec3 specCol = vec3(1.0, 0.996, 0.985);
      pmCol = specCol * hiA + pmCol * (1.0 - hiA);
      accA = hiA + accA * (1.0 - hiA);
    }
  }

  vec3 outRgb = accA > 0.002 ? pmCol / accA : vec3(0.0);
  return vec4(clamp(outRgb, 0.0, 1.0), clamp(accA * fadeAlpha, 0.0, 1.0));
}

/* --------------------- 2h: PBR Brass Armillary Sphere --------------------- */

float sdFlatRing(vec3 p, float R, float radHalf, float widthHalf) {
  vec2 q = vec2(length(p.xz) - R, p.y);
  vec2 d = abs(q) - vec2(radHalf, widthHalf);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - 0.0026;
}

float sdSegmentCap(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a;
  vec3 ba = b - a;
  float h = clamp(dot(pa, ba) / max(0.0001, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

float sdArrowCone(vec3 p, float h, float rBase) {
  vec2 q = vec2(length(p.xz), p.y);
  vec2 k1 = vec2(0.0, h);
  vec2 k2 = vec2(-rBase, h);
  vec2 ca = vec2(q.x - min(q.x, q.y < 0.0 ? rBase : 0.0), abs(q.y) - h);
  vec2 cb = q - k1 + k2 * clamp(dot(k1 - q, k2) / dot(k2, k2), 0.0, 1.0);
  float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
  return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}

// matId: 0 = brushed champagne brass, 1 = carved stone plinth, 2 = gilded sun orb,
//        3 = aged bronze ecliptic band, 4 = orbiting silver-ivory bead
float mapArmillary(vec3 p, float armSweep, float t, out float matId) {
  // 1. Carved circular stepped plinth & waisted column (grounded bottom at y = -0.391)
  float dDisc = sdRoundCyl(p + vec3(0.0, 0.365, 0.0), 0.228, 0.026, 0.009);
  float dTrimBot = sdRoundCyl(p + vec3(0.0, 0.334, 0.0), 0.168, 0.011, 0.005);

  float uCol = clamp((p.y + 0.332) / 0.118, 0.0, 1.0);
  float rCol = 0.056 + 0.090 * exp(-uCol * uCol * 6.2) + 0.018 * smoothstep(0.58, 1.0, uCol);
  float dCol = max(length(p.xz) - rCol, abs(p.y + 0.273) - 0.062);
  float dStone = min(dDisc, dCol);

  // Brass seat collar uniting pedestal top cleanly to the cradle arcs
  float dCollar = sdRoundCyl(p + vec3(0.0, 0.212, 0.0), 0.068, 0.018, 0.007);
  float dCup = sdRoundCyl(p + vec3(0.0, 0.198, 0.0), 0.044, 0.014, 0.006);

  // 2. Stationary outer brass horizon ring & 4-arm Renaissance cradle cup
  vec3 q = p - vec3(0.0, 0.10, 0.0);
  vec3 qM = q;
  qM.xz = rot2(-0.38) * q.xz;

  float dHorizon = sdFlatRing(q, 0.316, 0.011, 0.0155);
  // Subtle cardinal brass boss pins on outer horizon rim
  float cAng = atan(q.z, q.x);
  vec2 cLocal = vec2(cos(fract((cAng + 0.785398) / 1.570796) * 1.570796 - 0.785398) * length(q.xz), sin(fract((cAng + 0.785398) / 1.570796) * 1.570796 - 0.785398) * length(q.xz));
  float dPinCard = length(vec3(cLocal.x - 0.328, q.y, cLocal.y)) - 0.009;

  // Vertical outer meridian ring in qM XY plane
  float dMeridian = sdFlatRing(vec3(qM.x, qM.z, qM.y), 0.310, 0.010, 0.0175);
  // Perpendicular lower half-cradle forming solid 4-arm support under horizon ring
  float dCradleCross = max(sdFlatRing(vec3(qM.z, qM.x, qM.y), 0.314, 0.009, 0.011), q.y + 0.004);

  // 3. Nested rotating concentric rings (tilted polar axis 23.5 deg)
  vec3 qTilt = qM;
  qTilt.xy = rot2(0.41) * qTilt.xy;

  // Polar shaft piercing from bottom meridian anchor up to sculpted spear finial
  float dRod = sdSegmentCap(qTilt, vec3(0.0, -0.305, 0.0), vec3(0.0, 0.375, 0.0), 0.0068);
  float dFinial = sdArrowCone(qTilt - vec3(0.0, 0.365, 0.0), 0.048, 0.020);
  float dNodeTop = length(qTilt - vec3(0.0, 0.310, 0.0)) - 0.016;
  float dNodeBot = length(qTilt - vec3(0.0, -0.310, 0.0)) - 0.016;

  // Equinoctial colure ring (spins smoothly around tilted polar axis)
  float spinA = armSweep * 1.1 + t * 0.24;
  vec3 qColure = qTilt;
  qColure.xz = rot2(spinA) * qColure.xz;
  float dColure = sdFlatRing(vec3(qColure.x, qColure.z, qColure.y), 0.258, 0.0085, 0.0135);

  // Inner solstitial ring (counter-rotates perpendicular for airy layered depth)
  float spinB = -armSweep * 0.72 - t * 0.17 + 1.05;
  vec3 qInner = qTilt;
  qInner.xz = rot2(spinB) * qInner.xz;
  float dInner = sdFlatRing(vec3(qInner.x, qInner.z, qInner.y), 0.194, 0.0075, 0.0115);

  // Broad engraved Ecliptic band (tilted across equatorial plane, slowly precessing)
  float spinE = armSweep * 0.55 + t * 0.14;
  vec3 qEcl = qTilt;
  qEcl.xz = rot2(spinE) * qEcl.xz;
  qEcl.yz = rot2(0.42) * qEcl.yz;
  float dEcliptic = sdFlatRing(qEcl, 0.278, 0.0085, 0.024);

  // 4. Tiny orbiting silvered bronze moon/planet bead riding outer ecliptic rim
  float orbAng = armSweep * 2.2 + t * 0.42 + 0.65;
  vec3 orbPos = vec3(cos(orbAng) * 0.278, 0.0, sin(orbAng) * 0.278);
  float dOrbBead = length(qEcl - orbPos) - 0.0175;

  // 5. Central burnished gilded sun orb
  float dSun = length(q) - 0.064;

  // Union brass hardware
  float dBrass = min(dTrimBot, min(dCollar, dCup));
  dBrass = min(dBrass, min(dHorizon, min(dPinCard, dMeridian)));
  dBrass = min(dBrass, min(dCradleCross, min(dRod, dFinial)));
  dBrass = min(dBrass, min(dNodeTop, dNodeBot));
  dBrass = min(dBrass, min(dColure, dInner));

  matId = 0.0;
  float d = dBrass;
  if (dStone < d) {
    d = dStone;
    matId = 1.0;
  }
  if (dSun < d) {
    d = dSun;
    matId = 2.0;
  }
  if (dEcliptic < d) {
    d = dEcliptic;
    matId = 3.0;
  }
  if (dOrbBead < d) {
    d = dOrbBead;
    matId = 4.0;
  }
  return d;
}

vec3 calcArmillaryNormal(vec3 p, float armSweep, float t) {
  float e = 0.0014;
  float m;
  return normalize(vec3(
    mapArmillary(p + vec3(e, 0.0, 0.0), armSweep, t, m) - mapArmillary(p - vec3(e, 0.0, 0.0), armSweep, t, m),
    mapArmillary(p + vec3(0.0, e, 0.0), armSweep, t, m) - mapArmillary(p - vec3(0.0, e, 0.0), armSweep, t, m),
    mapArmillary(p + vec3(0.0, 0.0, e), armSweep, t, m) - mapArmillary(p - vec3(0.0, 0.0, e), armSweep, t, m)
  ));
}

vec4 renderArmillary(vec2 uv, float aspect, float isDark, float fadeAlpha, float armSweep, float t) {
  if (fadeAlpha <= 0.005) return vec4(0.0);

  vec2 sp = vec2((uv.x - 0.5) * aspect, uv.y - 0.52);
  vec3 ro = vec3(0.0, 0.16, 1.98);
  vec3 ta = vec3(0.0, 0.02, 0.0);
  vec3 ww = normalize(ta - ro);
  vec3 uu = normalize(cross(ww, vec3(0.0, 1.0, 0.0)));
  vec3 vv = cross(uu, ww);
  vec3 rd = normalize(sp.x * uu + sp.y * vv + 1.80 * ww);

  vec3 L = normalize(vec3(-0.56, 0.72, 0.52));

  float hitT = 1.0;
  float matId = 0.0;
  bool hit = false;
  for (int i = 0; i < 68; i++) {
    vec3 p = ro + rd * hitT;
    float d = mapArmillary(p, armSweep, t, matId);
    if (d < 0.00095) {
      hit = true;
      break;
    }
    hitT += d * 0.86;
    if (hitT > 2.95) break;
  }

  // Soft grounded contact shadow beneath circular plinth base (y = -0.391)
  if (!hit) {
    if (rd.y < -0.001) {
      float tp = (-0.391 - ro.y) / rd.y;
      if (tp > 0.0 && tp < 3.8) {
        vec3 gp = ro + rd * tp;
        float distR = length(gp.xz);
        float shA = (1.0 - smoothstep(0.14, 0.33, distR)) * (isDark > 0.5 ? 0.62 : 0.25);
        vec3 shCol = vec3(isDark > 0.5 ? 0.0 : 0.18, isDark > 0.5 ? 0.0 : 0.11, isDark > 0.5 ? 0.0 : 0.04);
        return vec4(shCol, shA * fadeAlpha);
      }
    }
    return vec4(0.0);
  }

  vec3 p = ro + rd * hitT;
  vec3 N = calcArmillaryNormal(p, armSweep, t);
  vec3 V = -rd;
  vec3 H = normalize(L + V);

  // Soft raymarched self-shadow across nested rings & stone plinth
  float sh = 1.0;
  float st = 0.014;
  float dm;
  for (int i = 0; i < 16; i++) {
    float sd = mapArmillary(p + L * st, armSweep, t, dm);
    sh = min(sh, clamp(9.5 * sd / st, 0.0, 1.0));
    st += clamp(sd, 0.009, 0.045);
    if (st > 0.55 || sh < 0.04) break;
  }

  float ao = 1.0;
  for (int i = 1; i <= 3; i++) {
    float h = 0.013 * float(i);
    ao -= max(0.0, h - mapArmillary(p + N * h, armSweep, t, dm)) * (2.6 / float(i));
  }
  ao = clamp(ao, 0.24, 1.0);

  vec3 col = vec3(0.0);
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  vec3 R = reflect(-V, N);
  float fres = 0.68 + 0.32 * pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 4.0);
  float sb1 = pow(max(dot(R, normalize(vec3(-0.58, 0.72, 0.44))), 0.0001), 16.0);
  float sb2 = pow(max(dot(R, normalize(vec3(0.68, 0.32, 0.56))), 0.0001), 24.0);
  float spec = pow(max(dot(N, H), 0.0001), 42.0);

  // Subtle warm fill bounced from the gilded central sun sphere onto inner ring faces
  vec3 toSun = vec3(0.0, 0.10, 0.0) - p;
  float sunDist = length(toSun);
  float sunFill = clamp(dot(N, toSun / max(0.001, sunDist)), 0.0, 1.0) * exp(-sunDist * 4.2);

  if (matId > 0.5 && matId < 1.5) {
    // Travertine / dark basalt carved plinth with fine horizontal mineral veining
    float vein = fbm2(vec2(p.x * 16.0 + p.z * 12.0, p.y * 42.0));
    float pit = smoothstep(0.75, 0.94, noise2(p.xz * 72.0 + p.y * 36.0));
    vec3 baseCol = isDark > 0.5
      ? mix(vec3(0.14, 0.12, 0.09), vec3(0.24, 0.20, 0.15), vein)
      : mix(vec3(0.84, 0.76, 0.62), vec3(0.95, 0.90, 0.80), vein);
    baseCol *= 1.0 - pit * 0.10;
    col = baseCol * mix(isDark > 0.5 ? 0.36 : 0.54, 1.08, ndl * sh) * ao;
  } else if (matId > 1.5 && matId < 2.5) {
    // Burnished gilded central sun sphere with gentle luminous inner warmth
    float hammered = (noise2(vec2(atan(p.z, p.x) * 8.0, p.y * 32.0)) - 0.5) * 0.05;
    N = normalize(N + vec3(hammered));
    float sNdl = clamp(dot(N, L), 0.0, 1.0);
    float sFres = pow(max(1.0 - max(dot(N, V), 0.0), 0.0001), 2.5);
    vec3 gLo = isDark > 0.5 ? vec3(0.56, 0.34, 0.08) : vec3(0.66, 0.43, 0.14);
    vec3 gHi = isDark > 0.5 ? vec3(1.0, 0.84, 0.42) : vec3(0.98, 0.84, 0.46);
    col = mix(gLo, gHi, 0.35 + 0.65 * sNdl);
    col += vec3(1.0, 0.92, 0.68) * (sb1 * 0.65 + spec * 0.95 + sFres * (isDark > 0.5 ? 0.42 : 0.18));
    if (isDark > 0.5) col += vec3(0.22, 0.14, 0.04);
  } else if (matId > 2.5 && matId < 3.5) {
    // Engraved antique bronze ecliptic band with degree ticks & border grooves
    vec3 qTilt = p - vec3(0.0, 0.10, 0.0);
    qTilt.xz = rot2(-0.38) * qTilt.xz;
    qTilt.xy = rot2(0.41) * qTilt.xy;
    qTilt.xz = rot2(armSweep * 0.55 + t * 0.14) * qTilt.xz;
    qTilt.yz = rot2(0.42) * qTilt.yz;
    float ang = atan(qTilt.z, qTilt.x);
    float tick = 1.0 - smoothstep(0.06, 0.16, abs(fract(ang / 6.2831853 * 36.0 + 0.5) - 0.5));
    float groove = 1.0 - smoothstep(0.001, 0.0038, abs(abs(qTilt.y) - 0.017));
    float etch = clamp(max(tick * 0.72 * (1.0 - smoothstep(0.010, 0.016, abs(qTilt.y))), groove), 0.0, 1.0);

    vec3 bLo = isDark > 0.5 ? vec3(0.20, 0.12, 0.05) : vec3(0.32, 0.21, 0.09);
    vec3 bHi = isDark > 0.5 ? vec3(0.76, 0.54, 0.25) : vec3(0.78, 0.58, 0.30);
    vec3 bCol = mix(bLo, bHi, 0.28 + 0.72 * (smoothstep(-0.2, 0.7, R.y) * 0.45 + ndl * 0.55 * sh));
    bCol = mix(bCol, isDark > 0.5 ? vec3(0.08, 0.05, 0.02) : vec3(0.18, 0.11, 0.04), etch * 0.65);
    col = bCol + vec3(1.0, 0.90, 0.70) * (sb1 * 0.45 + sb2 * 0.22 + spec * 0.72 * sh) * fres;
    col += vec3(0.98, 0.68, 0.28) * sunFill * (isDark > 0.5 ? 0.55 : 0.22);
    col *= ao;
  } else if (matId > 3.5) {
    // Silvered ivory orbiting moon/planet bead
    vec3 mLo = isDark > 0.5 ? vec3(0.34, 0.31, 0.27) : vec3(0.56, 0.54, 0.50);
    vec3 mHi = isDark > 0.5 ? vec3(0.92, 0.89, 0.82) : vec3(0.96, 0.95, 0.91);
    col = mix(mLo, mHi, 0.25 + 0.75 * ndl * sh);
    col += vec3(1.0, 0.98, 0.94) * (sb1 * 0.5 + spec * 0.9) * fres;
  } else {
    // Anisotropic brushed champagne brass rings, cradle arms, finial rod
    float ang = atan(p.z, p.x);
    float brush = noise2(vec2(length(p.xz) * 140.0 + p.y * 90.0, ang * 4.0)) - 0.5;
    N = normalize(N + vec3(brush * 0.06, brush * 0.04, brush * 0.06));
    float envSky = smoothstep(-0.2, 0.75, R.y);
    float hTick = 1.0 - smoothstep(0.05, 0.14, abs(fract(ang / 6.2831853 * 24.0 + 0.5) - 0.5));
    float onRim = 1.0 - smoothstep(0.015, 0.025, abs(p.y - 0.10));

    vec3 brassBase = isDark > 0.5 ? vec3(0.84, 0.65, 0.33) : vec3(0.87, 0.70, 0.40);
    vec3 brassDark = isDark > 0.5 ? vec3(0.22, 0.15, 0.06) : vec3(0.40, 0.28, 0.12);
    vec3 bCol = mix(brassDark, brassBase, 0.26 + 0.74 * (envSky * 0.48 + ndl * 0.52 * sh));
    bCol = mix(bCol, brassDark * 0.55, hTick * onRim * 0.35);
    col = bCol + vec3(1.0, 0.94, 0.78) * (sb1 * 0.56 + sb2 * 0.28 + spec * 0.92 * sh) * fres;
    col += vec3(0.98, 0.70, 0.30) * sunFill * (isDark > 0.5 ? 0.58 : 0.24);
    col *= ao;
  }

  return vec4(clamp(col, 0.0, 1.0), fadeAlpha);
}

void main() {
  float aspect = u_res.x / max(1.0, u_res.y);
  float t = u_reduced > 0.5 ? 0.0 : u_time;

  vec3 pmCol = vec3(0.0);
  float accA = 0.0;

  if (u_sundial > 0.005) {
    vec4 sd = renderSundial(v_uv, aspect, u_isDark, u_sundial, u_sunSweep);
    pmCol = sd.rgb * sd.a + pmCol * (1.0 - sd.a);
    accA = sd.a + accA * (1.0 - sd.a);
  }

  if (u_hourglass > 0.005) {
    vec4 hg = renderHourglass(
      v_uv,
      aspect,
      u_isDark,
      u_hourglass,
      u_fillTop,
      u_fillBot,
      u_flipRot + u_shake,
      u_flowing,
      t
    );
    pmCol = hg.rgb * hg.a + pmCol * (1.0 - hg.a);
    accA = hg.a + accA * (1.0 - hg.a);
  }

  if (u_armillary > 0.005) {
    vec4 arm = renderArmillary(v_uv, aspect, u_isDark, u_armillary, u_armSweep, t);
    pmCol = arm.rgb * arm.a + pmCol * (1.0 - arm.a);
    accA = arm.a + accA * (1.0 - arm.a);
  }

  gl_FragColor = vec4(clamp(pmCol, 0.0, 1.0), clamp(accA, 0.0, 1.0));
}
`

/* ---------------------------------------------------------------------------
 * WebGL Canvas Wrappers
 * ------------------------------------------------------------------------- */

interface CardDunesWebGLProps {
  fragSrc: string
  isDark: boolean
  reducedMotion: boolean
  amountRef: React.MutableRefObject<number>
  sandFillRef: React.MutableRefObject<number>
  runningRef: React.MutableRefObject<boolean>
  disperseRef: React.MutableRefObject<number>
  gustRef: React.MutableRefObject<number>
  pyramidsRef: React.MutableRefObject<number>
  orbitProgRef: React.MutableRefObject<number>
  pointerRef: React.MutableRefObject<{ x: number; y: number; inside: boolean }>
}

function CardDunesWebGL({
  fragSrc,
  isDark,
  reducedMotion,
  amountRef,
  sandFillRef,
  runningRef,
  disperseRef,
  gustRef,
  pyramidsRef,
  orbitProgRef,
  pointerRef,
}: CardDunesWebGLProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ok, setOk] = useState(true)
  const isDarkRef = useRef(isDark)
  const reducedRef = useRef(reducedMotion)

  useEffect(() => {
    isDarkRef.current = isDark
    reducedRef.current = reducedMotion
  }, [isDark, reducedMotion])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      powerPreference: "low-power",
    })
    if (!gl) {
      setOk(false)
      return
    }

    const linked = linkProgram(gl, QUAD_VERT_SRC, fragSrc, "dune")
    if (!linked) {
      setOk(false)
      return
    }
    const { program, vs, fs } = linked
    gl.useProgram(program)

    const quad = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    )
    const aPos = gl.getAttribLocation(program, "a_pos")
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const u = {
      res: gl.getUniformLocation(program, "u_res"),
      time: gl.getUniformLocation(program, "u_time"),
      amount: gl.getUniformLocation(program, "u_amount"),
      sandFill: gl.getUniformLocation(program, "u_sandFill"),
      running: gl.getUniformLocation(program, "u_running"),
      disperse: gl.getUniformLocation(program, "u_disperse"),
      gust: gl.getUniformLocation(program, "u_gust"),
      pyramids: gl.getUniformLocation(program, "u_pyramids"),
      orbitProg: gl.getUniformLocation(program, "u_orbitProg"),
      mouse: gl.getUniformLocation(program, "u_mouse"),
      hover: gl.getUniformLocation(program, "u_hover"),
      isDark: gl.getUniformLocation(program, "u_isDark"),
      reduced: gl.getUniformLocation(program, "u_reduced"),
    }

    const resize = () => {
      const parent = canvas.parentElement
      if (!parent) return
      const rect = parent.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2.2)
      const w = Math.max(1, Math.round(rect.width * dpr))
      const h = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
    }
    resize()
    const ro = new ResizeObserver(resize)
    if (canvas.parentElement) ro.observe(canvas.parentElement)

    const handleLost = (e: Event) => {
      e.preventDefault()
      setOk(false)
    }
    canvas.addEventListener("webglcontextlost", handleLost, false)

    let rafId = 0
    let lastTs = performance.now()
    let elapsed = 0
    let smoothHover = 0
    let smoothX = 0.5
    let smoothY = 0.5
    let smoothFill = sandFillRef.current

    const tick = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - lastTs) / 1000))
      lastTs = now
      elapsed += dt

      const ptr = pointerRef.current
      smoothHover += ((ptr.inside ? 1 : 0) - smoothHover) * Math.min(1, dt * 6)
      smoothX += (ptr.x - smoothX) * Math.min(1, dt * 9)
      smoothY += (ptr.y - smoothY) * Math.min(1, dt * 9)
      smoothFill += (sandFillRef.current - smoothFill) * (reducedRef.current ? 1 : Math.min(1, dt * 16))

      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(u.res, canvas.width, canvas.height)
      gl.uniform1f(u.time, elapsed)
      gl.uniform1f(u.amount, amountRef.current)
      gl.uniform1f(u.sandFill, smoothFill)
      gl.uniform1f(u.running, runningRef.current && !reducedRef.current ? 1 : 0)
      gl.uniform1f(u.disperse, disperseRef.current)
      gl.uniform1f(u.gust, gustRef.current)
      gl.uniform1f(u.pyramids, pyramidsRef.current)
      gl.uniform1f(u.orbitProg, orbitProgRef.current)
      gl.uniform2f(u.mouse, smoothX, smoothY)
      gl.uniform1f(u.hover, smoothHover)
      gl.uniform1f(u.isDark, isDarkRef.current ? 1 : 0)
      gl.uniform1f(u.reduced, reducedRef.current ? 1 : 0)

      gl.drawArrays(gl.TRIANGLES, 0, 6)
      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)

    return () => {
      ro.disconnect()
      canvas.removeEventListener("webglcontextlost", handleLost)
      window.cancelAnimationFrame(rafId)
      gl.deleteBuffer(quad)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
      gl.deleteProgram(program)
    }
  }, [fragSrc, amountRef, sandFillRef, runningRef, disperseRef, gustRef, pyramidsRef, orbitProgRef, pointerRef])

  if (!ok) return null

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 1 }}
    />
  )
}

interface HeroArtifactState {
  sundial: number
  hourglass: number
  armillary: number
  armSweep: number
  sunSweep: number
  fillTop: number
  fillBot: number
  flipRot: number
  shake: number
  flowing: number
}

interface HeroArtifactWebGLProps {
  fragSrc: string
  isDark: boolean
  reducedMotion: boolean
  heroStateRef: React.MutableRefObject<HeroArtifactState>
}

function HeroArtifactWebGL({
  fragSrc,
  isDark,
  reducedMotion,
  heroStateRef,
}: HeroArtifactWebGLProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ok, setOk] = useState(true)
  const isDarkRef = useRef(isDark)
  const reducedRef = useRef(reducedMotion)

  useEffect(() => {
    isDarkRef.current = isDark
    reducedRef.current = reducedMotion
  }, [isDark, reducedMotion])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      powerPreference: "low-power",
    })
    if (!gl) {
      setOk(false)
      return
    }

    const linked = linkProgram(gl, QUAD_VERT_SRC, fragSrc, "hero")
    if (!linked) {
      setOk(false)
      return
    }
    const { program, vs, fs } = linked
    gl.useProgram(program)

    const quad = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    )
    const aPos = gl.getAttribLocation(program, "a_pos")
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    const u = {
      res: gl.getUniformLocation(program, "u_res"),
      time: gl.getUniformLocation(program, "u_time"),
      sundial: gl.getUniformLocation(program, "u_sundial"),
      hourglass: gl.getUniformLocation(program, "u_hourglass"),
      armillary: gl.getUniformLocation(program, "u_armillary"),
      armSweep: gl.getUniformLocation(program, "u_armSweep"),
      sunSweep: gl.getUniformLocation(program, "u_sunSweep"),
      fillTop: gl.getUniformLocation(program, "u_fillTop"),
      fillBot: gl.getUniformLocation(program, "u_fillBot"),
      flipRot: gl.getUniformLocation(program, "u_flipRot"),
      shake: gl.getUniformLocation(program, "u_shake"),
      flowing: gl.getUniformLocation(program, "u_flowing"),
      isDark: gl.getUniformLocation(program, "u_isDark"),
      reduced: gl.getUniformLocation(program, "u_reduced"),
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
      const w = Math.max(1, Math.round(rect.width * dpr))
      const h = Math.max(1, Math.round(rect.height * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const handleLost = (e: Event) => {
      e.preventDefault()
      setOk(false)
    }
    canvas.addEventListener("webglcontextlost", handleLost, false)

    let rafId = 0
    let lastTs = performance.now()
    let elapsed = 0

    const tick = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - lastTs) / 1000))
      lastTs = now
      elapsed += dt

      const st = heroStateRef.current
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      if (st.sundial > 0.004 || st.hourglass > 0.004 || st.armillary > 0.004) {
        gl.uniform2f(u.res, canvas.width, canvas.height)
        gl.uniform1f(u.time, elapsed)
        gl.uniform1f(u.sundial, st.sundial)
        gl.uniform1f(u.hourglass, st.hourglass)
        gl.uniform1f(u.armillary, st.armillary)
        gl.uniform1f(u.armSweep, st.armSweep)
        gl.uniform1f(u.sunSweep, st.sunSweep)
        gl.uniform1f(u.fillTop, st.fillTop)
        gl.uniform1f(u.fillBot, st.fillBot)
        gl.uniform1f(u.flipRot, st.flipRot)
        gl.uniform1f(u.shake, st.shake)
        gl.uniform1f(u.flowing, st.flowing)
        gl.uniform1f(u.isDark, isDarkRef.current ? 1 : 0)
        gl.uniform1f(u.reduced, reducedRef.current ? 1 : 0)
        gl.drawArrays(gl.TRIANGLES, 0, 6)
      }
      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)

    return () => {
      ro.disconnect()
      canvas.removeEventListener("webglcontextlost", handleLost)
      window.cancelAnimationFrame(rafId)
      gl.deleteBuffer(quad)
      gl.deleteShader(vs)
      gl.deleteShader(fs)
      gl.deleteProgram(program)
    }
  }, [fragSrc, heroStateRef])

  if (!ok) return null

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="w-[186px] h-[186px] sm:w-[224px] sm:h-[214px] pointer-events-none"
    />
  )
}

/* ---------------------------------------------------------------------------
 * 2D High-DPR Overlay: Anatomical Nomad Caravan + Orbital Arc + Saltation Dust
 * ------------------------------------------------------------------------- */

const LIGHT_GRAIN_COLORS = ["#F8E8C2", "#E3C080", "#CB9D5B", "#B07F45", "#8B5E2E"]
const DARK_GRAIN_COLORS = ["#F6E4BE", "#E4C07C", "#CE9B4E", "#B67F34", "#986423"]

/**
 * Draws one sculpted dromedary camel with realistic proportions,
 * woven Bedouin saddle blanket, leather straps, hanging tassels,
 * rim backlight, cast ridge shadow, and articulated pacing legs.
 */
function drawDetailedCamel(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number
    y: number
    scale: number
    stridePhase: number
    isDark: boolean
    hasCargoPack: boolean
    reducedMotion: boolean
  }
): { halterX: number; halterY: number } {
  const { x, y, scale, stridePhase, isDark, hasCargoPack, reducedMotion } = opts
  const s = reducedMotion ? 0 : Math.sin(stridePhase)
  const sOpp = -s

  const bodyDark = isDark ? "#2C1C0E" : "#442B15"
  const bodyMid = isDark ? "#5A3B1E" : "#7A522A"
  const bodyWarm = isDark ? "#724B26" : "#966638"
  const rimCol = isDark ? "rgba(250, 222, 158, 0.94)" : "rgba(255, 242, 208, 0.90)"
  const blanketMain = isDark ? "#8A3622" : "#983F26"
  const blanketIndigo = isDark ? "#263242" : "#2D3D52"
  const blanketTrim = isDark ? "#E0B96E" : "#EAC984"
  const shadowCol = isDark ? "rgba(14, 8, 2, 0.46)" : "rgba(88, 56, 18, 0.24)"

  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)

  // Long soft golden-hour cast shadow slanting smoothly across the minimal dune ridge
  ctx.fillStyle = shadowCol
  ctx.beginPath()
  ctx.ellipse(8.5, 1.4, 16.5, 2.2, 0.11, 0, Math.PI * 2)
  ctx.fill()

  const drawLeg = (
    hipX: number,
    hipY: number,
    swing: number,
    isFar: boolean,
    isHind: boolean
  ) => {
    const kShift = isHind ? -1.8 : 1.0
    const kneeX = hipX + swing * 2.1 + kShift
    const kneeY = hipY + (isHind ? 6.4 : 7.0)
    const fetX = hipX + swing * 3.8 + (isHind ? -0.3 : 0.4)
    const fetY = -1.6 - Math.max(0, swing) * 0.7
    const footX = fetX + 0.7
    const footY = 0.2 - Math.max(0, swing) * 0.85

    // Muscular upper thigh / shoulder tapered cleanly into slim ankle
    ctx.strokeStyle = isFar ? bodyDark : bodyMid
    ctx.lineCap = "round"
    ctx.lineJoin = "round"
    ctx.lineWidth = isHind ? 2.9 : 2.35
    ctx.beginPath()
    ctx.moveTo(hipX, hipY)
    ctx.lineTo(kneeX, kneeY)
    ctx.stroke()

    ctx.lineWidth = isHind ? 1.55 : 1.45
    ctx.beginPath()
    ctx.moveTo(kneeX, kneeY)
    ctx.lineTo(fetX, fetY)
    ctx.lineTo(footX, footY - 0.5)
    ctx.stroke()

    // Broad padded desert foot
    ctx.fillStyle = isFar ? bodyDark : bodyMid
    ctx.beginPath()
    ctx.ellipse(footX + 0.4, footY, 1.7, 0.74, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // Far-side legs (darker, behind torso)
  drawLeg(-7.6, -13.6, sOpp * 0.72, true, true)
  drawLeg(5.2, -13.9, s * 0.72, true, false)

  // Tail with tufted switch swaying gently behind rump
  ctx.strokeStyle = bodyDark
  ctx.lineWidth = 1.05
  ctx.beginPath()
  ctx.moveTo(-10.8, -17.4)
  ctx.quadraticCurveTo(-13.6, -12.6, -12.8 + s * 0.65, -8.8)
  ctx.stroke()
  ctx.fillStyle = bodyDark
  ctx.beginPath()
  ctx.ellipse(-12.7 + s * 0.65, -8.0, 1.05, 1.9, 0.16, 0, Math.PI * 2)
  ctx.fill()

  // Main muscular torso, deep chest keel, high single dromedary hump & S-curved neck
  const bodyGrad = ctx.createLinearGradient(-11, -29, 10, -10)
  bodyGrad.addColorStop(0, bodyWarm)
  bodyGrad.addColorStop(0.45, bodyMid)
  bodyGrad.addColorStop(1, bodyDark)

  ctx.fillStyle = bodyGrad
  ctx.beginPath()
  ctx.moveTo(-10.8, -15.6)
  ctx.bezierCurveTo(-11.4, -20.6, -8.4, -23.0, -5.4, -24.2)
  ctx.bezierCurveTo(-3.2, -29.2, 2.2, -29.4, 4.6, -23.6)
  ctx.bezierCurveTo(7.8, -22.2, 9.8, -20.0, 10.0, -16.8)
  ctx.bezierCurveTo(12.6, -16.4, 14.0, -19.2, 14.8, -24.8)
  ctx.bezierCurveTo(15.2, -27.4, 16.4, -29.0, 18.2, -28.4)
  // Roman-nosed camel snout with gentle split lip profile
  ctx.quadraticCurveTo(20.0, -28.2, 21.8, -26.8)
  ctx.quadraticCurveTo(22.1, -25.8, 21.2, -25.2)
  ctx.lineTo(20.4, -24.8)
  ctx.quadraticCurveTo(19.0, -24.6, 17.6, -24.6)
  // Underside throat sweeping smoothly into muscular chest
  ctx.bezierCurveTo(16.6, -19.4, 15.2, -12.6, 9.6, -11.6)
  ctx.bezierCurveTo(4.2, -10.8, -3.6, -11.6, -9.2, -13.6)
  ctx.closePath()
  ctx.fill()

  // Small upright rounded ear + fine halter leather noseband
  ctx.beginPath()
  ctx.moveTo(15.8, -28.1)
  ctx.lineTo(15.2, -30.5)
  ctx.lineTo(16.8, -28.6)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = blanketTrim
  ctx.lineWidth = 0.6
  ctx.beginPath()
  ctx.moveTo(19.2, -27.5)
  ctx.lineTo(18.6, -24.8)
  ctx.stroke()

  // Woven multi-stripe Bedouin kilim saddle blanket + diamond trim + tassels
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(-6.6, -21.8)
  ctx.quadraticCurveTo(-1.0, -29.0, 4.8, -21.6)
  ctx.lineTo(6.0, -14.8)
  ctx.quadraticCurveTo(-0.4, -13.6, -7.2, -15.0)
  ctx.closePath()
  ctx.fillStyle = blanketMain
  ctx.fill()

  // Indigo center woven runner band
  ctx.beginPath()
  ctx.moveTo(-5.8, -19.6)
  ctx.quadraticCurveTo(-0.6, -18.5, 5.2, -19.4)
  ctx.lineTo(5.6, -17.2)
  ctx.quadraticCurveTo(-0.5, -16.2, -6.4, -17.4)
  ctx.closePath()
  ctx.fillStyle = blanketIndigo
  ctx.fill()

  // Gold woven trim lines + geometric lozenge motifs
  ctx.strokeStyle = blanketTrim
  ctx.lineWidth = 0.72
  ctx.beginPath()
  ctx.moveTo(-6.2, -17.4)
  ctx.quadraticCurveTo(-0.5, -16.2, 5.5, -17.2)
  ctx.moveTo(-5.8, -19.7)
  ctx.quadraticCurveTo(-0.5, -18.6, 5.1, -19.5)
  ctx.stroke()
  ctx.fillStyle = blanketTrim
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath()
    ctx.arc(i * 2.0 - 0.3, -18.0, 0.45, 0, Math.PI * 2)
    ctx.fill()
  }

  // Fringe tassels swaying slightly along lower hem
  ctx.strokeStyle = blanketTrim
  ctx.lineWidth = 0.65
  for (let i = -3; i <= 3; i++) {
    const tx = i * 1.75 - 0.5
    ctx.beginPath()
    ctx.moveTo(tx, -14.7)
    ctx.lineTo(tx - s * 0.38, -12.8)
    ctx.stroke()
  }

  // Strapped leather saddlebags & rolled kilim bundle on cargo camel
  if (hasCargoPack) {
    ctx.fillStyle = isDark ? "#A9824D" : "#C49C65"
    ctx.beginPath()
    ctx.roundRect(-4.8, -28.0, 8.2, 4.6, 1.8)
    ctx.fill()
    ctx.fillStyle = isDark ? "#6E4427" : "#7F4D2A"
    ctx.beginPath()
    ctx.roundRect(-6.0, -23.6, 4.4, 5.0, 1.2)
    ctx.roundRect(0.6, -23.6, 4.4, 5.0, 1.2)
    ctx.fill()
    ctx.strokeStyle = bodyDark
    ctx.lineWidth = 0.72
    ctx.beginPath()
    ctx.moveTo(-2.4, -28.0)
    ctx.lineTo(-2.4, -23.4)
    ctx.moveTo(1.6, -28.0)
    ctx.lineTo(1.6, -23.4)
    ctx.stroke()
  }
  ctx.restore()

  // Near-side legs (brighter warm coat for crisp 3D depth separation)
  drawLeg(-6.8, -13.9, s * 0.84, false, true)
  drawLeg(6.0, -14.0, sOpp * 0.84, false, false)

  // Warm golden-hour sunlit rim highlight along upper-left contour
  ctx.strokeStyle = rimCol
  ctx.lineWidth = 0.95
  ctx.beginPath()
  ctx.moveTo(-10.6, -16.4)
  ctx.bezierCurveTo(-11.0, -20.6, -8.2, -22.8, -5.2, -24.1)
  ctx.bezierCurveTo(-3.0, -29.0, 2.0, -29.2, 4.4, -23.8)
  ctx.moveTo(14.8, -24.8)
  ctx.bezierCurveTo(15.2, -27.4, 16.4, -28.8, 18.2, -28.4)
  ctx.stroke()

  ctx.restore()
  return { halterX: x + 19.6 * scale, halterY: y - 25.4 * scale }
}

function drawRidgeCaravan(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number
    height: number
    duneAmount: number
    sandDisp: number
    sandFill: number
    alpha: number
    time: number
    marchU?: number
    isDark: boolean
    reducedMotion: boolean
  }
) {
  const { width, height, duneAmount, sandDisp, sandFill, alpha, time, marchU, isDark, reducedMotion } = opts
  if (alpha <= 0.01) return

  const drift = reducedMotion ? 0 : 0.021 * (1 - Math.cos(time * 0.24))
  const baseU = marchU !== undefined ? 0.058 + marchU : 0.058 + drift
  const scaleBase = width < 480 ? 1.40 : 1.68

  ctx.save()
  ctx.globalAlpha = alpha

  const halterPts: { x: number; y: number }[] = []
  for (let i = 0; i < 3; i++) {
    const u = baseU + i * 0.120
    const crestNormY = Math.max(0.015, evalLiveRawCrestY(Math.min(0.99, u), duneAmount, sandDisp, sandFill))
    const cx = u * width
    const cy = (1 - crestNormY) * height + 2.8
    const camelScale = scaleBase * (i === 0 ? 0.90 : i === 1 ? 0.98 : 1.06)
    const phase = time * 3.0 + i * 2.05

    const pt = drawDetailedCamel(ctx, {
      x: cx,
      y: cy,
      scale: camelScale,
      stridePhase: phase,
      isDark,
      hasCargoPack: i === 1,
      reducedMotion,
    })
    halterPts.push({ x: pt.halterX, y: pt.halterY })
  }

  // Leading robed Bedouin guide with billowing cloak, ivory keffiyeh, black agal & wooden staff
  const guideU = baseU + 3 * 0.112 + 0.012
  const guideCrestY = Math.max(0.015, evalLiveRawCrestY(Math.min(0.99, guideU), duneAmount, sandDisp, sandFill))
  const gx = guideU * width
  const gy = (1 - guideCrestY) * height + 2.8
  const walk = reducedMotion ? 0 : Math.sin(time * 3.4) * 1.35
  const cloakWave = reducedMotion ? 0 : Math.sin(time * 2.5) * 2.4

  const cloakCol = isDark ? "#4A2F17" : "#3E2612"
  const sashCol = isDark ? "#D4AF6A" : "#A14B2B"
  const rimCol = isDark ? "rgba(250, 222, 158, 0.92)" : "rgba(255, 242, 208, 0.88)"

  ctx.save()
  ctx.translate(gx, gy)
  ctx.scale(scaleBase * 1.02, scaleBase * 1.02)

  ctx.fillStyle = isDark ? "rgba(14, 8, 2, 0.46)" : "rgba(88, 56, 18, 0.24)"
  ctx.beginPath()
  ctx.ellipse(4.5, 1.3, 6.8, 1.7, 0.12, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = cloakCol
  ctx.beginPath()
  ctx.moveTo(-5.0 - cloakWave * 0.5, 0)
  ctx.bezierCurveTo(-6.0 - cloakWave * 0.35, -7.8, -4.4, -15.6, -2.0, -19.0)
  ctx.quadraticCurveTo(0.8, -20.2, 3.4, -18.0)
  ctx.lineTo(4.2 + walk * 0.3, 0)
  ctx.closePath()
  ctx.fill()

  ctx.strokeStyle = sashCol
  ctx.lineWidth = 1.65
  ctx.beginPath()
  ctx.moveTo(-2.9, -10.6)
  ctx.lineTo(3.4, -10.0)
  ctx.stroke()

  ctx.fillStyle = isDark ? "#E6CFA0" : "#EFE2C4"
  ctx.beginPath()
  ctx.arc(0.4, -22.2, 3.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = cloakCol
  ctx.beginPath()
  ctx.arc(1.2, -21.9, 2.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = "#1E140A"
  ctx.lineWidth = 1.0
  ctx.beginPath()
  ctx.moveTo(-2.5, -24.2)
  ctx.lineTo(3.1, -24.4)
  ctx.stroke()
  ctx.strokeStyle = rimCol
  ctx.lineWidth = 0.85
  ctx.beginPath()
  ctx.arc(0.4, -22.2, 3.6, Math.PI * 0.9, Math.PI * 1.6)
  ctx.stroke()

  ctx.strokeStyle = isDark ? "#BE965E" : "#6B4620"
  ctx.lineWidth = 1.28
  ctx.lineCap = "round"
  ctx.beginPath()
  ctx.moveTo(5.0, -19.0)
  ctx.lineTo(7.8, 0.4)
  ctx.stroke()

  ctx.restore()

  ctx.strokeStyle = isDark ? "rgba(236, 200, 134, 0.58)" : "rgba(88, 56, 20, 0.54)"
  ctx.lineWidth = 0.78
  for (let i = 0; i < halterPts.length - 1; i++) {
    const a = halterPts[i]
    const b = halterPts[i + 1]
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.quadraticCurveTo((a.x + b.x) * 0.5, Math.max(a.y, b.y) + 4.8, b.x - 19 * scaleBase, b.y + 4.6 * scaleBase)
    ctx.stroke()
  }
  const lead = halterPts[halterPts.length - 1]
  if (lead) {
    ctx.beginPath()
    ctx.moveTo(lead.x, lead.y)
    ctx.quadraticCurveTo(
      (lead.x + gx) * 0.5,
      Math.max(lead.y, gy - 15 * scaleBase) + 3.4,
      gx - 2.6 * scaleBase,
      gy - 14.4 * scaleBase
    )
    ctx.stroke()
  }

  ctx.restore()
}

/* ---------------------------------------------------------------------------
 * True Particle-to-Particle Dotted Sand Morph Engine
 *   Samples all 5 exact silhouettes (Sundial, Hourglass, Armillary Sphere,
 *   Camel Caravan, Great Pyramids) into fixed paired sand-grain point clouds
 *   so the exact same dotted grains fly from one shape to form the next.
 * ------------------------------------------------------------------------- */

const MORPH_PARTICLE_COUNT = 1900

interface MorphCloud {
  x: Float32Array
  y: Float32Array
  r: Uint8Array
  g: Uint8Array
  b: Uint8Array
  s1: Float32Array
  s2: Float32Array
}

interface MorphCloudCache {
  key: string
  clouds: MorphCloud[]
}

function detHash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function sampleCanvasCloud(
  canvas: HTMLCanvasElement,
  scaleInv: number,
  seedOffset: number,
  fallbackColor: [number, number, number],
  fallbackX: number,
  fallbackY: number
): MorphCloud {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  const w = canvas.width
  const h = canvas.height
  const raw: { x: number; y: number; r: number; g: number; b: number }[] = []

  if (ctx) {
    const data = ctx.getImageData(0, 0, w, h).data
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4
        if (data[idx + 3] > 82) {
          raw.push({
            x: x * scaleInv,
            y: y * scaleInv,
            r: data[idx],
            g: data[idx + 1],
            b: data[idx + 2],
          })
        }
      }
    }
  }

  const picked: { x: number; y: number; r: number; g: number; b: number }[] = new Array(
    MORPH_PARTICLE_COUNT
  )
  if (raw.length === 0) {
    for (let i = 0; i < MORPH_PARTICLE_COUNT; i++) {
      picked[i] = {
        x: fallbackX + (detHash(i + seedOffset) - 0.5) * 40,
        y: fallbackY + (detHash(i + seedOffset + 77) - 0.5) * 40,
        r: fallbackColor[0],
        g: fallbackColor[1],
        b: fallbackColor[2],
      }
    }
  } else {
    for (let i = 0; i < MORPH_PARTICLE_COUNT; i++) {
      // Golden-ratio stride spreads dots uniformly across the entire silhouette with zero striping
      const frac = (i * 0.61803398875 + detHash(i + seedOffset) * 0.08) % 1
      const p = raw[Math.floor(frac * raw.length)]
      picked[i] = {
        x: p.x + (detHash(i * 3 + seedOffset) - 0.5) * 1.4,
        y: p.y + (detHash(i * 5 + seedOffset) - 0.5) * 1.4,
        r: p.r,
        g: p.g,
        b: p.b,
      }
    }
  }

  // Sort left-to-right with slight vertical bias so particle streams flow cohesively without tangling
  picked.sort((a, b) => a.x * 0.88 + a.y * 0.12 - (b.x * 0.88 + b.y * 0.12))

  const x = new Float32Array(MORPH_PARTICLE_COUNT)
  const y = new Float32Array(MORPH_PARTICLE_COUNT)
  const r = new Uint8Array(MORPH_PARTICLE_COUNT)
  const g = new Uint8Array(MORPH_PARTICLE_COUNT)
  const b = new Uint8Array(MORPH_PARTICLE_COUNT)
  const s1 = new Float32Array(MORPH_PARTICLE_COUNT)
  const s2 = new Float32Array(MORPH_PARTICLE_COUNT)

  for (let i = 0; i < MORPH_PARTICLE_COUNT; i++) {
    const p = picked[i]
    x[i] = p.x
    y[i] = p.y
    r[i] = p.r
    g[i] = p.g
    b[i] = p.b
    s1[i] = detHash(i + seedOffset + 131)
    s2[i] = detHash(i + seedOffset + 977)
  }

  return { x, y, r, g, b, s1, s2 }
}

function sampleCaravanCloud(
  width: number,
  height: number,
  duneAmount: number,
  sandDisp: number,
  sandFill: number,
  walkTime: number,
  isDark: boolean,
  scratchCanvas: HTMLCanvasElement
): MorphCloud {
  const s = 0.5
  const sw = Math.max(8, Math.round(width * s))
  const sh = Math.max(8, Math.round(height * s))
  if (scratchCanvas.width !== sw || scratchCanvas.height !== sh) {
    scratchCanvas.width = sw
    scratchCanvas.height = sh
  }
  const ctx = scratchCanvas.getContext("2d", { willReadFrequently: true })
  if (ctx) {
    ctx.setTransform(s, 0, 0, s, 0, 0)
    ctx.clearRect(0, 0, width, height)
    drawRidgeCaravan(ctx, {
      width,
      height,
      duneAmount,
      sandDisp,
      sandFill,
      alpha: 1,
      time: walkTime,
      isDark,
      reducedMotion: false,
    })
  }
  const fallbackRgb: [number, number, number] = isDark ? [224, 185, 114] : [206, 158, 76]
  return sampleCanvasCloud(scratchCanvas, 1 / s, 53, fallbackRgb, width * 0.24, height * 0.68)
}

function buildEpochClouds(
  width: number,
  height: number,
  anchorX: number,
  anchorY: number,
  isDark: boolean,
  scratchCanvas: HTMLCanvasElement,
  caravanDune: number,
  caravanWalkTime: number
): MorphCloud[] {
  const s = 0.5
  const sw = Math.max(8, Math.round(width * s))
  const sh = Math.max(8, Math.round(height * s))
  if (scratchCanvas.width !== sw || scratchCanvas.height !== sh) {
    scratchCanvas.width = sw
    scratchCanvas.height = sh
  }
  const ctx = scratchCanvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return []

  const hW = width < 640 ? 204 : 244
  const hH = width < 640 ? 204 : 238
  const brassHi = isDark ? "#DFB364" : "#CFA04C"
  const brassLo = isDark ? "#8C6226" : "#9E702E"
  const stoneCol = isDark ? "#594A38" : "#DFD1B8"
  const sandGold = isDark ? "#E0B972" : "#DCBA79"
  const fallbackRgb: [number, number, number] = isDark ? [224, 185, 114] : [206, 158, 76]

  const reset = () => {
    ctx.setTransform(s, 0, 0, s, 0, 0)
    ctx.clearRect(0, 0, width, height)
  }

  // 0: Pocket Brass Sundial (exact projection aligned to renderSundial)
  reset()
  {
    const cx = anchorX
    const cy = anchorY + (0.5 - 0.44) * hH
    const rx = hH * 0.435
    const ry = hH * 0.252
    // Extruded brass housing rim
    ctx.fillStyle = brassLo
    ctx.beginPath()
    ctx.ellipse(cx, cy + hH * 0.055, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(cx - rx, cy, rx * 2, hH * 0.055)
    // Upper brass bezel
    ctx.fillStyle = brassHi
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    // Travertine dial plate
    ctx.fillStyle = stoneCol
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx * 0.82, ry * 0.80, 0, 0, Math.PI * 2)
    ctx.fill()
    // Engraved hour ticks
    ctx.strokeStyle = isDark ? "#332515" : "#6D5434"
    ctx.lineWidth = 2.2
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(a) * rx * 0.56, cy + Math.sin(a) * ry * 0.56)
      ctx.lineTo(cx + Math.cos(a) * rx * 0.78, cy + Math.sin(a) * ry * 0.78)
      ctx.stroke()
    }
    // Raised triangular gnomon fin
    ctx.fillStyle = brassHi
    ctx.beginPath()
    ctx.moveTo(cx - rx * 0.32, cy + ry * 0.06)
    ctx.lineTo(cx + rx * 0.24, cy - hH * 0.21)
    ctx.lineTo(cx + rx * 0.28, cy + ry * 0.18)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = brassLo
    ctx.lineWidth = 2
    ctx.stroke()
  }
  const cSundial = sampleCanvasCloud(scratchCanvas, 1 / s, 11, fallbackRgb, anchorX, anchorY)

  // 1: Heirloom Blown-Glass Hourglass (exact bounds aligned to renderHourglass)
  reset()
  {
    const cx = anchorX
    const cy = anchorY - 0.03 * hH
    const capW = hH * 0.31
    const capH = hH * 0.062
    const topY = cy - hH * 0.33
    const botY = cy + hH * 0.33
    // Glass twin-bulb silhouette
    ctx.fillStyle = isDark ? "rgba(218, 198, 162, 0.72)" : "rgba(182, 168, 146, 0.72)"
    ctx.beginPath()
    ctx.moveTo(cx - capW * 0.42, topY + capH * 0.4)
    ctx.bezierCurveTo(cx - capW * 0.54, cy - hH * 0.12, cx - capW * 0.10, cy - hH * 0.03, cx - capW * 0.06, cy)
    ctx.bezierCurveTo(cx - capW * 0.10, cy + hH * 0.03, cx - capW * 0.54, cy + hH * 0.12, cx - capW * 0.42, botY - capH * 0.4)
    ctx.lineTo(cx + capW * 0.42, botY - capH * 0.4)
    ctx.bezierCurveTo(cx + capW * 0.54, cy + hH * 0.12, cx + capW * 0.10, cy + hH * 0.03, cx + capW * 0.06, cy)
    ctx.bezierCurveTo(cx + capW * 0.10, cy - hH * 0.03, cx + capW * 0.54, cy - hH * 0.12, cx + capW * 0.42, topY + capH * 0.4)
    ctx.closePath()
    ctx.fill()
    // Upper sand fill + lower cone
    ctx.fillStyle = sandGold
    ctx.beginPath()
    ctx.moveTo(cx - capW * 0.36, topY + hH * 0.11)
    ctx.lineTo(cx + capW * 0.36, topY + hH * 0.11)
    ctx.bezierCurveTo(cx + capW * 0.36, cy - hH * 0.08, cx + capW * 0.06, cy - hH * 0.02, cx, cy)
    ctx.bezierCurveTo(cx - capW * 0.06, cy - hH * 0.02, cx - capW * 0.36, cy - hH * 0.08, cx - capW * 0.36, topY + hH * 0.11)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(cx - capW * 0.36, botY - capH * 0.4)
    ctx.quadraticCurveTo(cx, cy + hH * 0.12, cx + capW * 0.36, botY - capH * 0.4)
    ctx.closePath()
    ctx.fill()
    // Stepped brass tie pillars
    ctx.fillStyle = brassLo
    ctx.fillRect(cx - capW * 0.50, topY, 4.5, botY - topY)
    ctx.fillRect(cx + capW * 0.50 - 4.5, topY, 4.5, botY - topY)
    // Stepped brass caps
    ctx.fillStyle = brassHi
    ctx.beginPath()
    ctx.roundRect(cx - capW * 0.56, topY - capH * 0.3, capW * 1.12, capH, 4)
    ctx.roundRect(cx - capW * 0.56, botY - capH * 0.7, capW * 1.12, capH, 4)
    ctx.fill()
  }
  const cHourglass = sampleCanvasCloud(scratchCanvas, 1 / s, 23, fallbackRgb, anchorX, anchorY)

  // 2: Brass Armillary Sphere (exact bounds aligned to renderArmillary)
  reset()
  {
    const cx = anchorX
    const plinthY = anchorY + hH * 0.33
    const rcY = anchorY - hH * 0.03
    const R = hH * 0.305
    // Circular travertine/basalt plinth & stem
    ctx.fillStyle = stoneCol
    ctx.beginPath()
    ctx.ellipse(cx, plinthY, hH * 0.155, hH * 0.052, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillRect(cx - hH * 0.095, plinthY - hH * 0.055, hH * 0.19, hH * 0.055)
    ctx.fillStyle = brassLo
    ctx.fillRect(cx - 4.5, rcY + R * 0.78, 9, plinthY - hH * 0.05 - (rcY + R * 0.78))
    // Nested brass rings
    ctx.strokeStyle = brassHi
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.arc(cx, rcY, R, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = brassLo
    ctx.lineWidth = 5.5
    ctx.beginPath()
    ctx.ellipse(cx, rcY, R * 0.96, R * 0.30, 0.34, 0, Math.PI * 2)
    ctx.stroke()
    ctx.strokeStyle = brassHi
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.ellipse(cx, rcY, R * 0.42, R * 0.94, -0.32, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(cx, rcY, R * 0.92, R * 0.22, -0.10, 0, Math.PI * 2)
    ctx.stroke()
    // Tilted polar arrow rod
    ctx.strokeStyle = brassHi
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(cx - R * 0.62, rcY - R * 1.06)
    ctx.lineTo(cx + R * 0.56, rcY + R * 0.92)
    ctx.stroke()
    // Gilded central sun sphere
    ctx.fillStyle = isDark ? "#F5CA6D" : "#E8B752"
    ctx.beginPath()
    ctx.arc(cx, rcY, hH * 0.056, 0, Math.PI * 2)
    ctx.fill()
  }
  const cArmillary = sampleCanvasCloud(scratchCanvas, 1 / s, 37, fallbackRgb, anchorX, anchorY)

  // 3: Real Camel Caravan (exact pixels sampled at the live pose & dune ridge!)
  const cCaravan = sampleCaravanCloud(
    width,
    height,
    caravanDune,
    0,
    1,
    caravanWalkTime,
    isDark,
    scratchCanvas
  )
  // Restore scratch buffer transform/size before drawing Pyramids
  if (scratchCanvas.width !== sw || scratchCanvas.height !== sh) {
    scratchCanvas.width = sw
    scratchCanvas.height = sh
  }

  // 4: Great Pyramids of Giza (exact 3D perspective projection matching renderPyramids!)
  const cPyramids = samplePyramidsCloud(width, height, 0, isDark, scratchCanvas)

  return [cSundial, cHourglass, cArmillary, cCaravan, cPyramids]
}

function samplePyramidsCloud(
  width: number,
  height: number,
  pyrDrop: number,
  isDark: boolean,
  scratchCanvas: HTMLCanvasElement
): MorphCloud {
  const s = 2
  const sw = Math.max(2, Math.round(width * s))
  const sh = Math.max(2, Math.round(height * s))
  if (scratchCanvas.width !== sw || scratchCanvas.height !== sh) {
    scratchCanvas.width = sw
    scratchCanvas.height = sh
  }
  const ctx = scratchCanvas.getContext("2d", { willReadFrequently: true })
  const fallbackRgb: [number, number, number] = isDark ? [208, 166, 98] : [168, 124, 62]
  if (ctx) {
    ctx.setTransform(s, 0, 0, s, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const aspect = width / Math.max(1, height)
    const proj = (px: number, py: number, pz: number) => {
      const dz = 1.92 - pz
      const spX = px * (1.62 / dz)
      const spY = (py - 0.032) * (1.62 / dz) + 0.018
      const uvX = spX / 1.08 / aspect + 0.26
      const uvY = spY / 1.08 + 0.286 - pyrDrop
      return { x: uvX * width, y: (1 - uvY) * height }
    }
    const drawPyr = (
      cx: number,
      cz: number,
      r: number,
      ph: number,
      rot: number,
      opts: { isCap?: boolean; isGranite?: boolean }
    ) => {
      const c = Math.cos(rot)
      const sn = Math.sin(rot)
      const corners = [
        [-r, -r],
        [r, -r],
        [r, r],
        [-r, r],
      ].map(([dx, dz]) => proj(cx + dx * c - dz * sn, 0, cz + dx * sn + dz * c))
      const apex = proj(cx, ph, cz)
      const lightFace = isDark ? "#B88C4B" : "#E0BA7B"
      const shadowFace = isDark ? "#593E1E" : "#9E7843"
      const capCol = isDark ? "#E6D9BE" : "#F5ECD8"
      const granCol = isDark ? "#73422F" : "#BC7F62"

      const faces = [
        { a: corners[0], b: corners[1], lit: true },
        { a: corners[1], b: corners[2], lit: false },
        { a: corners[2], b: corners[3], lit: false },
        { a: corners[3], b: corners[0], lit: true },
      ]
      for (const f of faces) {
        const cross = (f.b.x - f.a.x) * (apex.y - f.a.y) - (f.b.y - f.a.y) * (apex.x - f.a.x)
        if (cross > 0) {
          ctx.fillStyle = f.lit ? lightFace : shadowFace
          ctx.beginPath()
          ctx.moveTo(apex.x, apex.y)
          ctx.lineTo(f.a.x, f.a.y)
          ctx.lineTo(f.b.x, f.b.y)
          ctx.closePath()
          ctx.fill()

          if (opts.isCap) {
            ctx.fillStyle = f.lit ? capCol : isDark ? "#9E8D70" : "#CFC0A3"
            ctx.beginPath()
            ctx.moveTo(apex.x, apex.y)
            ctx.lineTo(apex.x + (f.a.x - apex.x) * 0.29, apex.y + (f.a.y - apex.y) * 0.29)
            ctx.lineTo(apex.x + (f.b.x - apex.x) * 0.29, apex.y + (f.b.y - apex.y) * 0.29)
            ctx.closePath()
            ctx.fill()
          }
          if (opts.isGranite) {
            ctx.fillStyle = f.lit ? granCol : isDark ? "#4D2B1D" : "#8F5A41"
            ctx.beginPath()
            ctx.moveTo(f.a.x, f.a.y)
            ctx.lineTo(f.b.x, f.b.y)
            ctx.lineTo(f.b.x + (apex.x - f.b.x) * 0.30, f.b.y + (apex.y - f.b.y) * 0.30)
            ctx.lineTo(f.a.x + (apex.x - f.a.x) * 0.30, f.a.y + (apex.y - f.a.y) * 0.30)
            ctx.closePath()
            ctx.fill()
          }
        }
      }
    }
    drawPyr(0.27, -0.22, 0.29, 0.46, 0.62, { isCap: true })
    drawPyr(-0.02, 0.02, 0.34, 0.51, 0.56, {})
    drawPyr(-0.29, 0.12, 0.19, 0.285, 0.52, { isGranite: true })
  }
  return sampleCanvasCloud(scratchCanvas, 1 / s, 71, fallbackRgb, width * 0.275, height * 0.52)
}

function renderExitMorphCloud(
  ctx: CanvasRenderingContext2D,
  fromCloud: MorphCloud,
  width: number,
  height: number,
  progress: number,
  isDark: boolean
) {
  if (progress <= 0 || progress >= 1) return
  const gR = isDark ? 214 : 162
  const gG = isDark ? 174 : 120
  const gB = isDark ? 104 : 62
  const fade = 1 - glslSmoothstep(0.70, 1.0, progress)
  if (fade <= 0.01) return

  ctx.save()
  ctx.globalAlpha = fade
  for (let i = 0; i < MORPH_PARTICLE_COUNT; i++) {
    const s1 = fromCloud.s1[i]
    const s2 = fromCloud.s2[i]
    const delay = (i / MORPH_PARTICLE_COUNT) * 0.18 + (s1 - 0.5) * 0.05
    const tp = Math.max(0, Math.min(1, (progress - delay) / 0.78))
    if (tp >= 1) continue
    const e = tp * tp * (3 - 2 * tp)
    const arc = Math.sin(tp * Math.PI)

    const ax = fromCloud.x[i]
    const ay = fromCloud.y[i]
    // Cohesive dotted wave dissolves straight off the LEFT edge along the floor (never crosses right UI!)
    const bx = -42 - s1 * 34
    const by = height * (0.82 + s2 * 0.15)
    const dx = bx - ax
    const dy = by - ay
    const dist = Math.hypot(dx, dy)
    const nx = dist > 1 ? -dy / dist : 0
    const ny = dist > 1 ? dx / dist : -1
    const swirl = arc * ((s2 - 0.5) * Math.min(46, 10 + dist * 0.18) - Math.min(14, 4 + dist * 0.06))

    const px = ax + dx * e + nx * swirl
    const py = ay + dy * e + ny * swirl
    if (px < -16 || px > width + 16) continue

    const goldMix = arc * 0.36
    const invGold = 1 - goldMix
    const rr = Math.round(fromCloud.r[i] * invGold + gR * goldMix)
    const gg = Math.round(fromCloud.g[i] * invGold + gG * goldMix)
    const bb = Math.round(fromCloud.b[i] * invGold + gB * goldMix)
    const rad = (0.86 + s1 * 0.56 + arc * 0.18) * (1 - e * 0.25)

    ctx.fillStyle = `rgb(${rr},${gg},${bb})`
    ctx.beginPath()
    ctx.arc(px, py, rad, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function renderMorphParticleCloud(
  ctx: CanvasRenderingContext2D,
  fromCloud: MorphCloud,
  toCloud: MorphCloud,
  frac: number,
  cloudAlpha: number,
  isDark: boolean
) {
  if (cloudAlpha <= 0.01) return
  const gR = isDark ? 226 : 216
  const gG = isDark ? 186 : 178
  const gB = isDark ? 114 : 108

  ctx.save()
  ctx.globalAlpha = cloudAlpha
  for (let i = 0; i < MORPH_PARTICLE_COUNT; i++) {
    const s1 = fromCloud.s1[i]
    const s2 = fromCloud.s2[i]
    const delay = (i / MORPH_PARTICLE_COUNT) * 0.20 + (s1 - 0.5) * 0.07
    const tp = Math.max(0, Math.min(1, (frac - delay) / 0.74))
    const e = tp * tp * (3 - 2 * tp)
    const arc = Math.sin(tp * Math.PI)

    const ax = fromCloud.x[i]
    const ay = fromCloud.y[i]
    const bx = toCloud.x[i]
    const by = toCloud.y[i]
    const dx = bx - ax
    const dy = by - ay
    const dist = Math.hypot(dx, dy)
    const nx = dist > 1 ? -dy / dist : 0
    const ny = dist > 1 ? dx / dist : -1
    const swirl =
      arc * ((s2 - 0.5) * Math.min(58, 14 + dist * 0.25) - Math.min(22, 5 + dist * 0.10))

    const px = ax + dx * e + nx * swirl
    const py = ay + dy * e + ny * swirl

    const goldMix = arc * 0.34
    const invGold = 1 - goldMix
    const rr = Math.round((fromCloud.r[i] * (1 - e) + toCloud.r[i] * e) * invGold + gR * goldMix)
    const gg = Math.round((fromCloud.g[i] * (1 - e) + toCloud.g[i] * e) * invGold + gG * goldMix)
    const bb = Math.round((fromCloud.b[i] * (1 - e) + toCloud.b[i] * e) * invGold + gB * goldMix)
    const rad = 0.78 + s1 * 0.56 + arc * 0.20

    ctx.fillStyle = `rgb(${rr},${gg},${bb})`
    ctx.beginPath()
    ctx.arc(px, py, rad, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

/* ---------------------------------------------------------------------------
 * 2D Overlay Simulation (Caravan + Orbital Arc + Airborne Dust + Rings)
 * ------------------------------------------------------------------------- */

interface SandGrain {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  colorIdx: number
  alpha: number
  life: number
  maxLife: number
  kind: "breeze" | "button"
}

interface AcousticRing {
  x: number
  y: number
  r: number
  maxR: number
  alpha: number
  lineWidth: number
}

interface SimState {
  width: number
  height: number
  dpr: number
  anchorX: number
  anchorY: number
  isDark: boolean
  reducedMotion: boolean
  phase: TimeInputPhase
  totalSeconds: number
  remainingSeconds: number
  speedMultiplier: number
  duneAmount: number
  targetDuneAmount: number
  duneDisperse: number
  duneGust: number
  sundialAlpha: number
  targetSundialAlpha: number
  hourglassAlpha: number
  targetHourglassAlpha: number
  armillaryAlpha: number
  targetArmillaryAlpha: number
  caravanAlpha: number
  targetCaravanAlpha: number
  pyramidsAlpha: number
  targetPyramidsAlpha: number
  heroShakeTime: number
  heroFillTop: number
  heroFillBottom: number
  heroIdleElapsed: number
  heroFlipActive: boolean
  heroFlipProgress: number
  heroFlipSwapped: boolean
  heroFlipRot: number
  grains: SandGrain[]
  btnGrains: SandGrain[]
  btnDrainCarry: number
  rings: AcousticRing[]
  pointerX: number
  pointerY: number
  pointerVx: number
  pointerVy: number
  pointerInside: boolean
  time: number
  orbitStartProg: number
  caravanWalkTime: number
  wasCloudActive: boolean
  lastCaravanCloudDune: number
  lastPyrDrop: number
  exitMorphActive: boolean
  exitMorphProgress: number
  epochPos: number
  targetEpochPos: number
  breezeCarry: number
  scratchCanvas: HTMLCanvasElement | null
  cloudCache: MorphCloudCache | null
}

function createInitialSim(initialSeconds: number): SimState {
  const initDune = getTargetDuneAmount(initialSeconds)
  const initEpoch = getEpochPos(initialSeconds)
  const weights = getEpochWeights(initEpoch, false)
  const initFill = getTargetHourglassFill(initialSeconds)
  return {
    width: 560,
    height: 300,
    dpr: 2,
    anchorX: 118,
    anchorY: 110,
    isDark: false,
    reducedMotion: false,
    phase: "idle",
    totalSeconds: initialSeconds,
    remainingSeconds: initialSeconds,
    speedMultiplier: 1,
    duneAmount: initDune,
    targetDuneAmount: initDune,
    duneDisperse: 0,
    duneGust: 0,
    sundialAlpha: weights.sundial,
    targetSundialAlpha: weights.sundial,
    hourglassAlpha: weights.hourglass,
    targetHourglassAlpha: weights.hourglass,
    armillaryAlpha: weights.armillary,
    targetArmillaryAlpha: weights.armillary,
    caravanAlpha: weights.caravan,
    targetCaravanAlpha: weights.caravan,
    pyramidsAlpha: weights.pyramids,
    targetPyramidsAlpha: weights.pyramids,
    heroShakeTime: 0,
    heroFillTop: initFill.top,
    heroFillBottom: initFill.bot,
    heroIdleElapsed: 0,
    heroFlipActive: false,
    heroFlipProgress: 0,
    heroFlipSwapped: false,
    heroFlipRot: 0,
    grains: [],
    btnGrains: [],
    btnDrainCarry: 0,
    rings: [],
    pointerX: -999,
    pointerY: -999,
    pointerVx: 0,
    pointerVy: 0,
    pointerInside: false,
    time: 0,
    orbitStartProg: 0.24,
    caravanWalkTime: 0,
    wasCloudActive: false,
    lastCaravanCloudDune: initDune,
    lastPyrDrop: 0,
    exitMorphActive: false,
    exitMorphProgress: 0,
    epochPos: initEpoch,
    targetEpochPos: initEpoch,
    breezeCarry: 0,
    scratchCanvas: typeof document !== "undefined" ? document.createElement("canvas") : null,
    cloudCache: null,
  }
}

function spawnSliderEdgeDust(
  sim: SimState,
  edgeX: number,
  btnTop: number,
  btnHeight: number,
  deltaDir: number
) {
  if (sim.reducedMotion) return
  // Minimal floor-hugging dots strictly inside the bottom sand strip (never rise over UI/artifacts)
  const count = 2
  const cap = 48
  for (let i = 0; i < count; i++) {
    if (sim.btnGrains.length >= cap) sim.btnGrains.shift()
    sim.btnGrains.push({
      x: edgeX + (Math.random() - 0.5) * 6,
      y: btnTop + btnHeight * (0.68 + Math.random() * 0.26),
      vx: deltaDir * (38 + Math.random() * 44),
      vy: 4 + Math.random() * 14,
      r: 0.68 + Math.random() * 0.52,
      colorIdx: Math.floor(Math.random() * 5),
      alpha: 0.66,
      life: 0,
      maxLife: 0.30 + Math.random() * 0.20,
      kind: "button",
    })
  }
}

function evalLiveCrestY(u: number, sim: SimState): number {
  const disp = sim.reducedMotion ? 0 : Math.max(0, Math.min(1, sim.duneDisperse))
  const s = disp * disp * (3 - 2 * disp)
  const pyrScale = 1 - 0.38 * s
  const baseAmt = sim.pyramidsAlpha > 0.05 ? sim.targetDuneAmount : sim.duneAmount
  const hRaw = evalFarCrestY(u, baseAmt) * (1 - disp * 0.28)
  const hPyr = evalFarCrestY(u, sim.targetDuneAmount) * pyrScale
  return hRaw + (hPyr - hRaw) * sim.pyramidsAlpha
}

function evalLivePyrDrop(sim: SimState): number {
  const disp = sim.reducedMotion ? 0 : Math.max(0, Math.min(1, sim.duneDisperse))
  const s = disp * disp * (3 - 2 * disp)
  const pyrSandScale = 1 - 0.38 * s
  const sA = glslSmoothstep(0.02, 0.52, sim.duneAmount)
  const bBase = 0.135 + 0.105 * sA
  return Math.max(0, Math.min(0.24, 0.286 - (bBase - 0.002) * pyrSandScale))
}

function stepAndRenderOverlay(
  ctx: CanvasRenderingContext2D,
  btnCtx: CanvasRenderingContext2D | null,
  cardRectW: number,
  cardRectH: number,
  btnLocalRect: { left: number; top: number; width: number; height: number } | null,
  sim: SimState,
  dt: number,
  duneAmountRef: React.MutableRefObject<number>,
  disperseRef: React.MutableRefObject<number>,
  gustRef: React.MutableRefObject<number>,
  pyramidsRef: React.MutableRefObject<number>,
  orbitProgRef: React.MutableRefObject<number>,
  heroStateRef: React.MutableRefObject<HeroArtifactState>
) {
  const { width, height, dpr } = sim
  if (width <= 0 || height <= 0) return

  sim.time += dt
  sim.pointerVx *= Math.pow(0.05, dt)
  sim.pointerVy *= Math.pow(0.05, dt)

  const remFrac =
    sim.totalSeconds > 0
      ? Math.max(0, Math.min(1, sim.remainingSeconds / sim.totalSeconds))
      : 0

  const goalDune =
    sim.phase === "idle"
      ? sim.targetDuneAmount
      : sim.phase === "complete"
        ? sim.targetDuneAmount * 0.76
        : sim.targetDuneAmount * (0.76 + 0.24 * remFrac)
  const duneRate = sim.reducedMotion ? 1 : Math.min(1, dt * (sim.phase === "launching" ? 2.6 : 4.2))
  sim.duneAmount += (goalDune - sim.duneAmount) * duneRate
  duneAmountRef.current = sim.duneAmount

  // Smooth calm settle tracks elapsed progress (dunes stay rich and grounded through completion)
  const goalDisperse =
    sim.phase === "idle"
      ? 0
      : sim.phase === "complete"
        ? 1.0
        : Math.max(0, 1 - remFrac)
  const dispRate = sim.reducedMotion ? 1 : Math.min(1, dt * (sim.phase === "idle" ? 5.2 : 2.8))
  sim.duneDisperse += (goalDisperse - sim.duneDisperse) * dispRate
  const goalGust = sim.phase === "launching" ? 0.25 : sim.phase === "running" ? 0.15 : 0
  sim.duneGust += (goalGust - sim.duneGust) * Math.min(1, dt * 4.5)
  disperseRef.current = sim.reducedMotion ? 0 : sim.duneDisperse
  gustRef.current = sim.reducedMotion ? 0 : sim.duneGust

  // Advance continuous epoch coordinate (0=Sundial..4=Pyramids); monuments stay fully visible at complete!
  const epochRate = sim.reducedMotion
    ? 1
    : Math.min(1, dt * (sim.speedMultiplier > 4 ? 7.2 : 4.8))
  sim.epochPos += (sim.targetEpochPos - sim.epochPos) * epochRate
  if (Math.abs(sim.targetEpochPos - sim.epochPos) < 0.012) {
    sim.epochPos = sim.targetEpochPos
  }
  const weights = getEpochWeights(sim.epochPos, sim.reducedMotion)
  sim.exitMorphActive = false
  sim.exitMorphProgress = 0
  sim.sundialAlpha = weights.sundial
  sim.hourglassAlpha = weights.hourglass
  sim.armillaryAlpha = weights.armillary
  sim.caravanAlpha = weights.caravan
  sim.pyramidsAlpha = weights.pyramids

  pyramidsRef.current = sim.pyramidsAlpha
  orbitProgRef.current =
    sim.phase === "idle"
      ? sim.reducedMotion
        ? 0.24
        : 0.24 + 0.08 * Math.sin(sim.time * 0.14)
      : sim.phase === "complete"
        ? sim.orbitStartProg
        : (sim.orbitStartProg + (1 - remFrac)) % 1

  // Hourglass flip / shake physics fed directly into the 3D raymarched shader
  let shakeRot = 0
  if (sim.heroFlipActive) {
    sim.heroFlipProgress = Math.min(1, sim.heroFlipProgress + dt * 2.2)
    const p = sim.heroFlipProgress
    const ease = 1 - Math.pow(1 - p, 3)
    const overshoot = Math.sin(p * Math.PI) * (p > 0.65 ? Math.sin((p - 0.65) * 18) * 0.08 : 0)
    sim.heroFlipRot = (ease + overshoot) * Math.PI
    if (!sim.heroFlipSwapped && p >= 0.56) {
      sim.heroFlipSwapped = true
      sim.heroFillTop = 0.94
      sim.heroFillBottom = 0.04
    }
    if (p >= 1) {
      sim.heroFlipActive = false
      sim.heroFlipRot = 0
      sim.heroFillTop = 0.94
      sim.heroFillBottom = 0.04
    }
  } else {
    sim.heroFlipRot += (0 - sim.heroFlipRot) * Math.min(1, dt * 10)
    if (sim.heroShakeTime > 0 && !sim.reducedMotion) {
      sim.heroShakeTime = Math.max(0, sim.heroShakeTime - dt)
      shakeRot = Math.sin(sim.time * 40) * 0.12 * (sim.heroShakeTime / 1.1)
    }
  }

  if (!sim.heroFlipActive) {
    if (sim.phase === "idle") {
      if (sim.totalSeconds > 0 && !sim.reducedMotion) {
        sim.heroIdleElapsed += dt
      } else {
        sim.heroIdleElapsed = 0
      }
      const target = getTargetHourglassFill(sim.totalSeconds)
      const idleTrickle =
        sim.totalSeconds > 0 && !sim.reducedMotion
          ? Math.min(target.top * 0.45, 0.14 * (1 - Math.exp(-sim.heroIdleElapsed * 0.16)))
          : 0
      const desiredTop = Math.max(0.04 * (sim.totalSeconds > 0 ? 1 : 0), target.top - idleTrickle)
      const desiredBot = Math.min(0.86, target.bot + idleTrickle)
      sim.heroFillTop += (desiredTop - sim.heroFillTop) * Math.min(1, dt * 6.5)
      sim.heroFillBottom += (desiredBot - sim.heroFillBottom) * Math.min(1, dt * 6.5)
    } else if (sim.phase === "running" || sim.phase === "paused") {
      sim.heroFillTop += (remFrac * 0.94 - sim.heroFillTop) * Math.min(1, dt * 14)
      sim.heroFillBottom += ((1 - remFrac) * 0.94 - sim.heroFillBottom) * Math.min(1, dt * 14)
    } else if (sim.phase === "complete") {
      sim.heroFillTop += (0 - sim.heroFillTop) * Math.min(1, dt * 14)
      sim.heroFillBottom += (0.94 - sim.heroFillBottom) * Math.min(1, dt * 14)
    }
  }

  const flowIntensity =
    sim.reducedMotion || sim.heroFlipActive
      ? 0
      : sim.phase === "running" && sim.remainingSeconds > 0
        ? 1.0
        : sim.phase === "idle" && sim.totalSeconds > 0 && sim.heroFillTop > 0.02
          ? 0.72
          : 0

  const sunSweep =
    sim.phase === "idle"
      ? 0.42 + (sim.reducedMotion ? 0 : Math.sin(sim.time * 0.55) * 0.25)
      : 1 - remFrac

  heroStateRef.current.sundial = sim.sundialAlpha
  heroStateRef.current.hourglass = sim.hourglassAlpha
  heroStateRef.current.armillary = sim.armillaryAlpha
  heroStateRef.current.armSweep = sim.phase === "idle" ? 0.32 : (1 - remFrac) * 6.2831853
  heroStateRef.current.sunSweep = sunSweep
  heroStateRef.current.fillTop = sim.heroFillTop
  heroStateRef.current.fillBot = sim.heroFillBottom
  heroStateRef.current.flipRot = sim.heroFlipRot
  heroStateRef.current.shake = shakeRot
  heroStateRef.current.flowing = flowIntensity

  // No bottom dispersing/edge dust particles
  sim.breezeCarry = 0
  sim.grains.length = 0
  sim.btnGrains.length = 0

  // Step minimal floor-exit grains straight off the right edge of the card (never rise into sky/artifacts/UI)
  for (let i = sim.grains.length - 1; i >= 0; i--) {
    const g = sim.grains[i]
    g.life += dt
    if (g.life >= g.maxLife) {
      sim.grains.splice(i, 1)
      continue
    }
    g.vx += 34 * dt
    g.vy = Math.max(0, g.vy + 18 * dt)
    g.x += g.vx * dt
    g.y += g.vy * dt
    if (g.x > width + 18 || g.y > height + 12) {
      sim.grains.splice(i, 1)
    }
  }

  // Step minimal slider-floor dust directly out of the bottom card edge
  for (let i = sim.btnGrains.length - 1; i >= 0; i--) {
    const g = sim.btnGrains[i]
    g.life += dt
    if (g.life >= g.maxLife) {
      sim.btnGrains.splice(i, 1)
      continue
    }
    g.vy += 45 * dt
    g.x += g.vx * dt
    g.y += g.vy * dt
    if (g.y > cardRectH + 10 || g.x < -12 || g.x > cardRectW + 12) {
      sim.btnGrains.splice(i, 1)
    }
  }

  for (let i = sim.rings.length - 1; i >= 0; i--) {
    const r = sim.rings[i]
    r.r += (r.maxR - r.r) * Math.min(1, dt * 3.4) + 42 * dt
    r.alpha -= dt * 0.85
    if (r.alpha <= 0.01) sim.rings.splice(i, 1)
  }

  // Render crisp upper scene overlay (Caravan, wind motes, rings)
  ctx.save()
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)

  // Only advance the caravan walk cycle when settled & actively walking (freezes cleanly on pause/complete/morph)
  const cloudActive = weights.cloudAlpha > 0.01 && weights.fromIdx !== weights.toIdx
  const caravanMarching = sim.phase === "running" || sim.phase === "idle"
  if (!sim.reducedMotion && sim.caravanAlpha >= 0.992 && !cloudActive && caravanMarching) {
    sim.caravanWalkTime += dt
  }

  const liveCaravanDisp = sim.reducedMotion ? 0 : sim.duneDisperse
  const idleCaravanFill = sim.totalSeconds <= 0 ? 0 : secondsToSlider(sim.totalSeconds)
  const caravanMarchProgress =
    sim.phase === "idle" || sim.phase === "launching"
      ? 0
      : sim.phase === "complete"
        ? 1
        : 1 - remFrac
  const caravanMarchU =
    sim.phase === "idle" || sim.phase === "launching"
      ? undefined
      : caravanMarchProgress * 0.52
  // Extend desert floor cleanly beneath the marching caravan so guide arrives grounded at right edge at 00:00
  const liveCaravanFill =
    sim.phase === "idle" || sim.phase === "launching"
      ? idleCaravanFill
      : Math.max(idleCaravanFill, Math.min(1, 0.38 + caravanMarchProgress * 0.72))

  if (sim.caravanAlpha > 0.01) {
    drawRidgeCaravan(ctx, {
      width,
      height,
      duneAmount: sim.duneAmount,
      sandDisp: liveCaravanDisp,
      sandFill: liveCaravanFill,
      alpha: sim.caravanAlpha,
      time: sim.caravanWalkTime,
      marchU: caravanMarchU,
      isDark: sim.isDark,
      reducedMotion: sim.reducedMotion,
    })
  }

  // True dotted sand-particle morph cloud connecting outgoing shape directly into incoming shape (or exit edge)
  const ensureCloudCache = () => {
    if (!sim.scratchCanvas) return null
    const cacheKey = `${Math.round(width)}x${Math.round(height)}:${Math.round(sim.anchorX)}x${Math.round(sim.anchorY)}:${sim.isDark ? 1 : 0}`
    if (!sim.cloudCache || sim.cloudCache.key !== cacheKey) {
      sim.cloudCache = {
        key: cacheKey,
        clouds: buildEpochClouds(
          width,
          height,
          sim.anchorX,
          sim.anchorY,
          sim.isDark,
          sim.scratchCanvas,
          sim.duneAmount,
          sim.caravanWalkTime
        ),
      }
      sim.lastCaravanCloudDune = sim.duneAmount
      sim.lastPyrDrop = 0
    }
    return sim.cloudCache
  }

  if (cloudActive && sim.scratchCanvas) {
    const cache = ensureCloudCache()
    if (cache) {
      if (
        (weights.fromIdx === 3 || weights.toIdx === 3) &&
        (!sim.wasCloudActive || Math.abs(sim.duneAmount - sim.lastCaravanCloudDune) > 0.015)
      ) {
        // Snapshot caravan dots at the exact frozen walk pose & live dune ridge height
        cache.clouds[3] = sampleCaravanCloud(
          width,
          height,
          sim.duneAmount,
          liveCaravanDisp,
          liveCaravanFill,
          sim.caravanWalkTime,
          sim.isDark,
          sim.scratchCanvas
        )
        sim.lastCaravanCloudDune = sim.duneAmount
      }
      if ((weights.fromIdx === 4 || weights.toIdx === 4) && !sim.wasCloudActive) {
        const drop = evalLivePyrDrop(sim)
        if (Math.abs(drop - sim.lastPyrDrop) > 0.008) {
          cache.clouds[4] = samplePyramidsCloud(width, height, drop, sim.isDark, sim.scratchCanvas)
          sim.lastPyrDrop = drop
        }
      }
      const fromCloud = cache.clouds[weights.fromIdx]
      const toCloud = cache.clouds[weights.toIdx]
      if (fromCloud && toCloud) {
        renderMorphParticleCloud(ctx, fromCloud, toCloud, weights.frac, weights.cloudAlpha, sim.isDark)
      }
    }
  } else if (sim.exitMorphActive && sim.scratchCanvas) {
    const cache = ensureCloudCache()
    const exitCloud = cache?.clouds[Math.max(0, Math.min(4, Math.round(sim.epochPos)))]
    if (exitCloud) {
      renderExitMorphCloud(ctx, exitCloud, width, height, sim.exitMorphProgress, sim.isDark)
    }
  }
  sim.wasCloudActive = cloudActive

  const grainPalette = sim.isDark ? DARK_GRAIN_COLORS : LIGHT_GRAIN_COLORS
  const gustActive = sim.phase === "running" || sim.phase === "launching"
  if (gustActive && sim.grains.length > 0) {
    for (let c = 0; c < grainPalette.length; c++) {
      ctx.fillStyle = grainPalette[c]
      ctx.beginPath()
      let any = false
      for (let i = 0; i < sim.grains.length; i++) {
        const g = sim.grains[i]
        if ((g.colorIdx % grainPalette.length) !== c) continue
        const lp = g.life / g.maxLife
        const fade = lp < 0.12 ? lp / 0.12 : lp > 0.70 ? 1 - (lp - 0.70) / 0.30 : 1
        if (fade <= 0.05) continue
        const rDraw = g.r * (0.55 + 0.45 * fade)
        ctx.moveTo(g.x + rDraw, g.y)
        ctx.arc(g.x, g.y, rDraw, 0, Math.PI * 2)
        any = true
      }
      if (any) {
        ctx.globalAlpha = sim.isDark ? 0.68 : 0.64
        ctx.fill()
      }
    }
  }
  ctx.globalAlpha = 1

  const ringColor = sim.isDark ? "rgba(230, 188, 112, 0.56)" : "rgba(180, 122, 38, 0.48)"
  for (const r of sim.rings) {
    ctx.save()
    ctx.globalAlpha = Math.max(0, r.alpha)
    ctx.strokeStyle = ringColor
    ctx.lineWidth = r.lineWidth
    ctx.beginPath()
    ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()

  // Render outer-card falling / dispersing sand button particles
  if (btnCtx) {
    btnCtx.save()
    btnCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
    btnCtx.clearRect(0, 0, cardRectW, cardRectH)
    for (const g of sim.btnGrains) {
      const fadeOut = g.life / g.maxLife > 0.6 ? 1 - (g.life / g.maxLife - 0.6) / 0.4 : 1
      btnCtx.globalAlpha = g.alpha * fadeOut
      btnCtx.fillStyle = grainPalette[g.colorIdx] || grainPalette[1]
      btnCtx.beginPath()
      btnCtx.arc(g.x, g.y, g.r, 0, Math.PI * 2)
      btnCtx.fill()
    }
    btnCtx.restore()
  }
}

/* ---------------------------------------------------------------------------
 * Main Component (Zoomed-In Native Resolution + 3 Unified WebGL Shader Layers)
 * ------------------------------------------------------------------------- */

export function TimeInput({
  className,
  theme,
  initialTheme = "light",
  onThemeChange,
  embedded = false,
  initialValue = 5,
  initialUnit = "min",
  onStart,
  onComplete,
  onReset,
}: TimeInputProps) {
  const shouldReduceMotion = useReducedMotion() ?? false

  const [internalTheme, setInternalTheme] = useState<"light" | "dark">(initialTheme)
  const activeTheme = theme ?? internalTheme
  const isDark = activeTheme === "dark"

  const toggleTheme = useCallback(() => {
    const next = activeTheme === "dark" ? "light" : "dark"
    if (theme === undefined) setInternalTheme(next)
    onThemeChange?.(next)
  }, [activeTheme, theme, onThemeChange])

  const initialTotal = toTotalSeconds(initialValue, initialUnit)
  const [rawValue, setRawValue] = useState<string>(String(initialValue))
  const [unit, setUnit] = useState<TimeUnit>(initialUnit)
  const [isFocused, setIsFocused] = useState(false)
  const [phase, setPhase] = useState<TimeInputPhase>("idle")
  const [totalSeconds, setTotalSeconds] = useState<number>(initialTotal)
  const [remainingSeconds, setRemainingSeconds] = useState<number>(initialTotal)
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1)
  const [statusMessage, setStatusMessage] = useState<string>("")
  const [inputError, setInputError] = useState<string>("")

  const idPrefix = React.useId()
  const inputId = `${idPrefix}-duration`
  const errorId = `${idPrefix}-error`

  const wrapperRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const sliderTrackRef = useRef<HTMLDivElement>(null)
  const slotRef = useRef<HTMLDivElement>(null)
  const countdownTextRef = useRef<HTMLDivElement>(null)
  const ffBtnRef = useRef<HTMLButtonElement>(null)
  const resetBtnRef = useRef<HTMLButtonElement>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null)
  const buttonDustCanvasRef = useRef<HTMLCanvasElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const simRef = useRef<SimState>(createInitialSim(initialTotal))
  const draggingRef = useRef<boolean>(false)
  const [isDraggingSlider, setIsDraggingSlider] = useState(false)

  const duneAmountRef = useRef<number>(getTargetDuneAmount(initialTotal))
  const sandFillRef = useRef<number>(initialTotal <= 0 ? 0 : secondsToSlider(initialTotal))
  const runningRef = useRef<boolean>(false)
  const disperseRef = useRef<number>(0)
  const gustRef = useRef<number>(0)
  const lastEdgeDustRef = useRef<number>(0)
  const prevSliderRef = useRef<number>(secondsToSlider(initialTotal))
  const initWeights = getEpochWeights(getEpochPos(initialTotal), false)
  const pyramidsRef = useRef<number>(initWeights.pyramids)
  const orbitProgRef = useRef<number>(0.62)
  const initFill = getTargetHourglassFill(initialTotal)
  const heroStateRef = useRef<HeroArtifactState>({
    sundial: initWeights.sundial,
    hourglass: initWeights.hourglass,
    armillary: initWeights.armillary,
    armSweep: 0.32,
    sunSweep: 0.42,
    fillTop: initFill.top,
    fillBot: initFill.bot,
    flipRot: 0,
    shake: 0,
    flowing: initialTotal > 0 ? 0.72 : 0,
  })
  const dunePointerRef = useRef<{ x: number; y: number; inside: boolean }>({
    x: 0.5,
    y: 0.5,
    inside: false,
  })

  const phaseRef = useRef<TimeInputPhase>(phase)
  const remainingRef = useRef<number>(remainingSeconds)
  const totalRef = useRef<number>(totalSeconds)
  const speedRef = useRef<number>(speedMultiplier)
  const lastUiSyncRef = useRef<number>(0)
  const launchTimeoutRef = useRef<number | null>(null)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  const parsedValue = useMemo(() => {
    const num = Number.parseFloat(rawValue)
    return Number.isFinite(num) && num >= 0 ? num : 0
  }, [rawValue])

  const liveTotalSeconds = useMemo(
    () => toTotalSeconds(parsedValue, unit),
    [parsedValue, unit]
  )

  const sliderPos = useMemo(() => secondsToSlider(liveTotalSeconds), [liveTotalSeconds])

  useEffect(() => {
    phaseRef.current = phase
    simRef.current.phase = phase
  }, [phase])

  useEffect(() => {
    simRef.current.isDark = isDark
  }, [isDark])

  useEffect(() => {
    simRef.current.reducedMotion = shouldReduceMotion
  }, [shouldReduceMotion])

  useEffect(() => {
    speedRef.current = speedMultiplier
    simRef.current.speedMultiplier = speedMultiplier
  }, [speedMultiplier])

  useEffect(() => {
    if (phase !== "idle") return
    const sim = simRef.current
    const targetEpoch = getEpochPos(liveTotalSeconds)
    const w = getEpochWeights(targetEpoch, shouldReduceMotion)
    sim.totalSeconds = liveTotalSeconds
    sim.remainingSeconds = liveTotalSeconds
    sim.heroIdleElapsed = 0
    sim.targetDuneAmount = getTargetDuneAmount(liveTotalSeconds)
    sim.targetEpochPos = targetEpoch
    sim.targetSundialAlpha = w.sundial
    sim.targetHourglassAlpha = w.hourglass
    sim.targetArmillaryAlpha = w.armillary
    sim.targetCaravanAlpha = w.caravan
    sim.targetPyramidsAlpha = w.pyramids
    totalRef.current = liveTotalSeconds
    remainingRef.current = liveTotalSeconds
  }, [liveTotalSeconds, phase, shouldReduceMotion])

  useEffect(() => {
    return () => {
      if (launchTimeoutRef.current !== null) window.clearTimeout(launchTimeoutRef.current)
    }
  }, [])

  const syncOverlayGeometry = useCallback(() => {
    const wrapper = wrapperRef.current
    const card = cardRef.current
    const slot = slotRef.current
    const canvas = overlayCanvasRef.current
    const btnCanvas = buttonDustCanvasRef.current
    if (!wrapper || !card || !slot || !canvas) return

    const wrapRect = wrapper.getBoundingClientRect()
    const cardRect = card.getBoundingClientRect()
    const slotRect = slot.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 3)

    const cw = Math.max(1, Math.round(cardRect.width))
    const ch = Math.max(1, Math.round(cardRect.height))
    const targetCw = Math.round(cw * dpr)
    const targetCh = Math.round(ch * dpr)
    if (canvas.width !== targetCw || canvas.height !== targetCh) {
      canvas.width = targetCw
      canvas.height = targetCh
    }
    if (btnCanvas) {
      const ww = Math.max(1, Math.round(wrapRect.width))
      const wh = Math.max(1, Math.round(wrapRect.height))
      const targetWw = Math.round(ww * dpr)
      const targetWh = Math.round(wh * dpr)
      if (btnCanvas.width !== targetWw || btnCanvas.height !== targetWh) {
        btnCanvas.width = targetWw
        btnCanvas.height = targetWh
      }
    }

    const sim = simRef.current
    sim.width = cw
    sim.height = ch
    sim.dpr = dpr
    sim.anchorX = slotRect.left - cardRect.left + slotRect.width * 0.5
    sim.anchorY = slotRect.top - cardRect.top + slotRect.height * 0.5
  }, [])

  useEffect(() => {
    syncOverlayGeometry()
    const wrapper = wrapperRef.current
    const card = cardRef.current
    const slot = slotRef.current
    const ro = new ResizeObserver(() => syncOverlayGeometry())
    if (wrapper) ro.observe(wrapper)
    if (card) ro.observe(card)
    if (slot) ro.observe(slot)

    let rafId = 0
    let lastTs = performance.now()

    const tick = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - lastTs) / 1000))
      lastTs = now

      if (phaseRef.current === "running" && !simRef.current.heroFlipActive) {
        const nextRem = Math.max(0, remainingRef.current - dt * speedRef.current)
        remainingRef.current = nextRem
        simRef.current.remainingSeconds = nextRem

        const syncInterval = nextRem < 10 ? 60 : 120
        if (now - lastUiSyncRef.current >= syncInterval || nextRem <= 0) {
          lastUiSyncRef.current = now
          setRemainingSeconds(nextRem)
        }

        if (nextRem <= 0) {
          phaseRef.current = "complete"
          simRef.current.phase = "complete"
          simRef.current.heroShakeTime = 0
          setPhase("complete")
          setSpeedMultiplier(1)
          setRemainingSeconds(0)
          setStatusMessage("Timer finished.")
          onCompleteRef.current?.()
        }
      }

      const canvas = overlayCanvasRef.current
      const btnCanvas = buttonDustCanvasRef.current
      if (canvas) {
        const ctx = canvas.getContext("2d")
        const btnCtx = btnCanvas ? btnCanvas.getContext("2d") : null
        const wRect = wrapperRef.current?.getBoundingClientRect()
        const bRect = sliderTrackRef.current?.getBoundingClientRect()
        const localBtn =
          wRect && bRect
            ? {
                left: bRect.left - wRect.left,
                top: bRect.top - wRect.top,
                width: bRect.width,
                height: bRect.height,
              }
            : null
        if (ctx) {
          stepAndRenderOverlay(
            ctx,
            btnCtx,
            wRect?.width ?? 590,
            wRect?.height ?? 320,
            localBtn,
            simRef.current,
            dt,
            duneAmountRef,
            disperseRef,
            gustRef,
            pyramidsRef,
            orbitProgRef,
            heroStateRef
          )
        }
      }

      // Smoothly match dark-mode text & secondary buttons during the night sky phase of the 24h cycle
      const simNow = simRef.current
      const op = Math.max(0, Math.min(1, orbitProgRef.current))
      const nightAmt =
        !simNow.isDark && simNow.pyramidsAlpha > 0.05 && simNow.phase !== "idle"
          ? glslSmoothstep(0.46, 0.60, op) * (1 - glslSmoothstep(0.84, 0.96, op)) * simNow.pyramidsAlpha
          : 0

      const cdEl = countdownTextRef.current
      if (cdEl) {
        if (nightAmt > 0.02) {
          const isDone = simNow.phase === "complete"
          const sR = isDone ? 141 : 110
          const sG = isDone ? 91 : 70
          const sB = isDone ? 31 : 24
          const eR = isDone ? 233 : 250
          const eG = isDone ? 201 : 241
          const eB = isDone ? 136 : 220
          const rr = Math.round(sR + (eR - sR) * nightAmt)
          const gg = Math.round(sG + (eG - sG) * nightAmt)
          const bb = Math.round(sB + (eB - sB) * nightAmt)
          cdEl.style.color = `rgb(${rr}, ${gg}, ${bb})`
        } else {
          cdEl.style.color = ""
        }
      }

      const secBtns = [ffBtnRef.current, resetBtnRef.current]
      for (const btn of secBtns) {
        if (!btn) continue
        if (nightAmt > 0.02) {
          const topR = Math.round(255 + (42 - 255) * nightAmt)
          const topG = Math.round(255 + (35 - 255) * nightAmt)
          const topB = Math.round(255 + (24 - 255) * nightAmt)
          const botR = Math.round(247 + (42 - 247) * nightAmt)
          const botG = Math.round(241 + (35 - 241) * nightAmt)
          const botB = Math.round(229 + (24 - 229) * nightAmt)
          const topA = (1 - 0.08 * nightAmt).toFixed(3)
          const txtR = Math.round(34 + (244 - 34) * nightAmt)
          const txtG = Math.round(21 + (230 - 21) * nightAmt)
          const txtB = Math.round(6 + (200 - 6) * nightAmt)
          const bdR = Math.round(92 + (245 - 92) * nightAmt)
          const bdG = Math.round(63 + (224 - 63) * nightAmt)
          const bdB = Math.round(22 + (181 - 22) * nightAmt)
          const bdA = (0.16 + 0.04 * nightAmt).toFixed(3)
          btn.style.background = `linear-gradient(to bottom, rgba(${topR}, ${topG}, ${topB}, ${topA}), rgba(${botR}, ${botG}, ${botB}, ${topA}))`
          btn.style.color = `rgb(${txtR}, ${txtG}, ${txtB})`
          btn.style.borderColor = `rgba(${bdR}, ${bdG}, ${bdB}, ${bdA})`
        } else {
          btn.style.background = ""
          btn.style.color = ""
          btn.style.borderColor = ""
        }
      }

      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => {
      ro.disconnect()
      window.cancelAnimationFrame(rafId)
    }
  }, [syncOverlayGeometry])

  // Completion stays calm and still with no expanding wave rings

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      if (phase !== "idle") return
      const input = e.target.value.trim().toLowerCase()
      setInputError("")

      const shorthandMatch = input.match(/^(\d*\.?\d*)\s*([smhd])$/)
      if (shorthandMatch) {
        const [, numStr, suffix] = shorthandMatch
        let nextUnit: TimeUnit = unit
        let valNum = Number.parseFloat(numStr || "0")
        if (suffix === "s") nextUnit = "sec"
        if (suffix === "m") nextUnit = "min"
        if (suffix === "h") nextUnit = "hr"
        if (suffix === "d") {
          nextUnit = "hr"
          valNum = valNum * 24
        }
        const capped = Math.min(valNum, MAX_VALUE_BY_UNIT[nextUnit])
        setUnit(nextUnit)
        setRawValue(numStr ? String(capped) : "")
        return
      }

      const cleaned = input.replace(/[^\d.]/g, "")
      const dotIdx = cleaned.indexOf(".")
      const normalized =
        dotIdx >= 0
          ? `${cleaned.slice(0, dotIdx + 1)}${cleaned.slice(dotIdx + 1).replace(/\./g, "").slice(0, 1)}`
          : cleaned

      if (!normalized) {
        setRawValue("")
        return
      }

      const num = Number.parseFloat(normalized)
      if (Number.isFinite(num) && num > MAX_VALUE_BY_UNIT[unit]) {
        setRawValue(String(MAX_VALUE_BY_UNIT[unit]))
        setInputError(`Maximum ${MAX_VALUE_BY_UNIT[unit].toLocaleString("en-US")} ${unit}`)
        return
      }

      setRawValue(normalized)
    },
    [phase, unit]
  )

  const applySliderPosition = useCallback((rawPos: number, _emitDust = false) => {
    void _emitDust
    const clamped = Math.max(0, Math.min(1, rawPos))
    const secs = sliderToSeconds(clamped)
    const next = secondsToEditableInput(secs)
    setRawValue(next.raw)
    setUnit(next.unit)
    setInputError("")
    prevSliderRef.current = clamped
  }, [])

  const handleSliderKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (phase !== "idle") return
      const step = e.shiftKey ? 0.1 : 0.04
      if (e.key === "ArrowRight" || e.key === "ArrowUp") {
        e.preventDefault()
        applySliderPosition(sliderPos + step, true)
      } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
        e.preventDefault()
        applySliderPosition(sliderPos - step, true)
      } else if (e.key === "Home") {
        e.preventDefault()
        applySliderPosition(0, true)
      } else if (e.key === "End") {
        e.preventDefault()
        applySliderPosition(1, true)
      }
    },
    [phase, sliderPos, applySliderPosition]
  )

  const getTrackPosFromClientX = useCallback((clientX: number) => {
    const track = sliderTrackRef.current
    if (!track) return 0
    const rect = track.getBoundingClientRect()
    // Full edge-to-edge sand picker track (Start button lives separately inside Island 1)
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)))
  }, [])

  const handleTrackPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (phase !== "idle") return
      if (e.button !== 0 && e.pointerType === "mouse") return
      e.currentTarget.setPointerCapture(e.pointerId)
      draggingRef.current = true
      setIsDraggingSlider(true)
      applySliderPosition(getTrackPosFromClientX(e.clientX), true)
    },
    [phase, applySliderPosition, getTrackPosFromClientX]
  )

  const handleTrackPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (draggingRef.current && phase === "idle") {
        applySliderPosition(getTrackPosFromClientX(e.clientX), true)
      }
    },
    [phase, applySliderPosition, getTrackPosFromClientX]
  )

  const handleTrackPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) {
      draggingRef.current = false
      setIsDraggingSlider(false)
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
    }
  }, [])

  const handleUnitCycle = useCallback(() => {
    if (phase !== "idle") return
    const nextUnit: TimeUnit = unit === "sec" ? "min" : unit === "min" ? "hr" : "sec"
    const converted = liveTotalSeconds / unitMultiplier(nextUnit)
    const clean =
      converted >= 10 ? String(Math.round(converted)) : converted > 0 ? converted.toFixed(1).replace(/\.0$/, "") : "1"
    setUnit(nextUnit)
    setRawValue(clean)
    setInputError("")
  }, [phase, unit, liveTotalSeconds])

  const handleStart = useCallback(() => {
    if (liveTotalSeconds <= 0) {
      setInputError("Enter a duration greater than zero.")
      inputRef.current?.focus()
      return
    }
    setInputError("")
    setIsFocused(false)
    setTotalSeconds(liveTotalSeconds)
    setRemainingSeconds(liveTotalSeconds)
    totalRef.current = liveTotalSeconds
    remainingRef.current = liveTotalSeconds
    setSpeedMultiplier(1)
    setStatusMessage(`Timer started for ${formatDurationLabel(liveTotalSeconds)}.`)

    const sim = simRef.current
    sim.totalSeconds = liveTotalSeconds
    sim.remainingSeconds = liveTotalSeconds
    sim.orbitStartProg = orbitProgRef.current
    sim.grains = []
    sim.btnGrains = []
    sim.breezeCarry = 0
    sim.btnDrainCarry = 0
    sim.exitMorphActive = false
    sim.exitMorphProgress = 0

    if (sim.targetHourglassAlpha > 0.25 && !sim.reducedMotion) {
      sim.heroFlipActive = true
      sim.heroFlipProgress = 0
      sim.heroFlipSwapped = false
    } else if (sim.targetHourglassAlpha > 0.25) {
      sim.heroFillTop = 0.94
      sim.heroFillBottom = 0.04
    }

    phaseRef.current = "launching"
    sim.phase = "launching"
    setPhase("launching")
    onStart?.(liveTotalSeconds)

    if (launchTimeoutRef.current !== null) window.clearTimeout(launchTimeoutRef.current)
    launchTimeoutRef.current = window.setTimeout(
      () => {
        phaseRef.current = "running"
        simRef.current.phase = "running"
        lastUiSyncRef.current = performance.now()
        setPhase("running")
      },
      shouldReduceMotion || sim.targetHourglassAlpha <= 0.25 ? 120 : 420
    )
  }, [liveTotalSeconds, onStart, shouldReduceMotion])

  const handleTogglePause = useCallback(() => {
    if (phase === "running") {
      phaseRef.current = "paused"
      simRef.current.phase = "paused"
      setPhase("paused")
      setStatusMessage("Timer paused.")
    } else if (phase === "paused") {
      phaseRef.current = "running"
      simRef.current.phase = "running"
      lastUiSyncRef.current = performance.now()
      setPhase("running")
      setStatusMessage("Timer resumed.")
    }
  }, [phase])

  const handleFastForward = useCallback(() => {
    if (phase !== "running" && phase !== "paused") return
    const targetSecs = totalRef.current >= 14400 ? 3.8 : 2.2
    const nextSpeed = Math.max(1, remainingRef.current / targetSecs)
    setSpeedMultiplier(nextSpeed)
    speedRef.current = nextSpeed
    if (phase === "paused") {
      phaseRef.current = "running"
      simRef.current.phase = "running"
      setPhase("running")
    }
    setStatusMessage("Fast-forwarding timer to finish.")
  }, [phase])

  const handleReset = useCallback(() => {
    if (launchTimeoutRef.current !== null) {
      window.clearTimeout(launchTimeoutRef.current)
      launchTimeoutRef.current = null
    }
    phaseRef.current = "idle"
    const sim = simRef.current
    sim.phase = "idle"
    sim.heroFlipActive = false
    sim.heroFlipRot = 0
    sim.heroShakeTime = 0
    sim.duneDisperse = 0
    sim.duneGust = 0
    disperseRef.current = 0
    gustRef.current = 0
    sim.grains = []
    sim.btnGrains = []
    sim.breezeCarry = 0
    sim.btnDrainCarry = 0
    sim.exitMorphActive = false
    sim.exitMorphProgress = 0
    sim.rings = []
    sim.speedMultiplier = 1
    const targetEpoch = getEpochPos(liveTotalSeconds)
    const w = getEpochWeights(targetEpoch, shouldReduceMotion)
    sim.totalSeconds = liveTotalSeconds
    sim.remainingSeconds = liveTotalSeconds
    sim.heroIdleElapsed = 0
    sim.targetDuneAmount = getTargetDuneAmount(liveTotalSeconds)
    sim.targetEpochPos = targetEpoch
    sim.targetSundialAlpha = w.sundial
    sim.targetHourglassAlpha = w.hourglass
    sim.targetArmillaryAlpha = w.armillary
    sim.targetCaravanAlpha = w.caravan
    sim.targetPyramidsAlpha = w.pyramids
    remainingRef.current = liveTotalSeconds
    setSpeedMultiplier(1)
    setRemainingSeconds(liveTotalSeconds)
    setPhase("idle")
    setStatusMessage("Timer reset.")
    onReset?.()
  }, [liveTotalSeconds, onReset, shouldReduceMotion])

  const handleInputKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.nativeEvent.isComposing) return
      if (e.key === "Enter") {
        e.preventDefault()
        handleStart()
        return
      }
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const delta = e.key === "ArrowUp" ? step : -step
        const nextVal = Math.max(0, Math.min(MAX_VALUE_BY_UNIT[unit], parsedValue + delta))
        setRawValue(String(nextVal))
        setInputError("")
      }
    },
    [handleStart, parsedValue, unit]
  )

  const handleCardKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "Escape" && phase !== "idle") {
        e.preventDefault()
        handleReset()
      }
    },
    [phase, handleReset]
  )

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const card = cardRef.current
    if (!card) return
    const rect = card.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    const sim = simRef.current
    if (sim.pointerInside) {
      sim.pointerVx = (x - sim.pointerX) * 28
      sim.pointerVy = (y - sim.pointerY) * 28
    }
    sim.pointerX = x
    sim.pointerY = y
    sim.pointerInside = true

    dunePointerRef.current.x = Math.max(0, Math.min(1, x / Math.max(1, rect.width)))
    dunePointerRef.current.y = Math.max(0, Math.min(1, 1 - y / Math.max(1, rect.height)))
    dunePointerRef.current.inside = true
  }, [])

  const handlePointerLeave = useCallback(() => {
    simRef.current.pointerInside = false
    dunePointerRef.current.inside = false
  }, [])

  const displayStr = isFocused ? rawValue : formatNumberDisplay(rawValue)
  const activeText =
    phase === "running" || phase === "paused" || phase === "complete"
      ? formatCountdown(remainingSeconds)
      : displayStr || "0"
  const digitLen = Math.max(1, activeText.length)
  const estimatedInputEm = useMemo(() => {
    const src = displayStr || "0"
    let widthEm = 0.08
    for (const ch of src) {
      if (ch === "," || ch === ".") widthEm += 0.26
      else widthEm += 0.56
    }
    return Math.max(0.68, widthEm)
  }, [displayStr])

  const fontSizeClass =
    digitLen >= 10
      ? "text-[34px] sm:text-[40px]"
      : digitLen >= 8
        ? "text-[40px] sm:text-[46px]"
        : digitLen >= 6
          ? "text-[46px] sm:text-[54px]"
          : "text-[54px] sm:text-[68px]"

  const progressFraction =
    totalSeconds > 0 ? Math.max(0, Math.min(1, 1 - remainingSeconds / totalSeconds)) : 0
  const remFraction = 1 - progressFraction

  const isRunningView = phase === "running" || phase === "paused"
  const idleVisualFill = liveTotalSeconds <= 0 ? 0 : sliderPos
  const activeEpochPos = getEpochPos(phase === "idle" ? liveTotalSeconds : totalSeconds)
  const isCaravanActive = activeEpochPos >= 2.5 && activeEpochPos <= 3.5
  const trackFill =
    phase === "idle"
      ? idleVisualFill
      : phase === "launching"
        ? idleVisualFill
        : isCaravanActive
          ? Math.max(idleVisualFill, Math.min(1, 0.38 + (1 - remFraction) * 0.72))
          : phase === "complete"
            ? idleVisualFill * 0.62
            : idleVisualFill * (0.62 + 0.38 * remFraction)

  sandFillRef.current = trackFill
  runningRef.current = phase === "running"

  // Subtle atmospheric climate warming as sand expands across epochs (15s studio -> 24h desert warmth)
  const warmMix = Math.max(0, Math.min(1, sliderPos))
  const lightSky =
    warmMix < 0.01
      ? "#FFFFFF"
      : `rgb(${Math.round(255 - warmMix * 4)}, ${Math.round(255 - warmMix * 13)}, ${Math.round(255 - warmMix * 31)})`
  const darkSky =
    warmMix < 0.01
      ? "#141210"
      : `rgb(${Math.round(20 + warmMix * 10)}, ${Math.round(18 + warmMix * 4)}, ${Math.round(16 - warmMix * 3)})`

  const cardSurfaceStyle: React.CSSProperties = isDark
    ? {
        backgroundColor: darkSky,
        border: "none",
        boxShadow:
          "0 0 0 1px rgba(255, 255, 255, 0.08), 0 12px 32px -8px rgba(0, 0, 0, 0.65), 0 32px 72px -16px rgba(0, 0, 0, 0.85)",
      }
    : {
        backgroundColor: lightSky,
        border: "none",
        boxShadow:
          "0 0 0 0.5px rgba(15, 23, 42, 0.06), 0 2px 6px -1px rgba(15, 23, 42, 0.05), 0 12px 28px -6px rgba(15, 23, 42, 0.10), 0 32px 64px -16px rgba(15, 23, 42, 0.14)",
      }

  const primaryBtnShadow = isDark
    ? "bg-gradient-to-b from-[#F0D39A] to-[#D6AE68] text-[#1A1006] shadow-[inset_0_1px_0_rgba(255,250,234,0.68),inset_0_-2px_2.5px_rgba(120,76,18,0.30),0_1px_2px_rgba(0,0,0,0.50),0_10px_24px_-6px_rgba(0,0,0,0.72),0_0_0_1px_rgba(255,235,190,0.16)] active:shadow-[inset_0_2px_4px_rgba(104,64,12,0.35),0_2px_6px_-2px_rgba(0,0,0,0.65)] focus-visible:ring-[#E6C486] [@media(hover:hover)_and_(pointer:fine)]:hover:from-[#F6DCAA] [@media(hover:hover)_and_(pointer:fine)]:hover:to-[#DFB974]"
    : "bg-gradient-to-b from-[#F0D39A] to-[#D6AE68] text-[#2F1D0A] shadow-[inset_0_1px_0_rgba(255,250,234,0.72),inset_0_-2px_2.5px_rgba(120,76,18,0.26),0_0_0_1px_rgba(124,82,22,0.18),0_1px_2px_rgba(92,58,12,0.16),0_6px_16px_-4px_rgba(102,68,16,0.26)] active:shadow-[inset_0_2px_4px_rgba(104,64,12,0.34),0_2px_6px_-2px_rgba(74,48,14,0.24)] focus-visible:ring-[#C99B49] [@media(hover:hover)_and_(pointer:fine)]:hover:from-[#F6DCAA] [@media(hover:hover)_and_(pointer:fine)]:hover:to-[#DFB974]"

  const secondaryBtnShadow = isDark
    ? "bg-[#2A2318]/92 text-[#F4E6C8] border border-[#F5E0B5]/20 shadow-[inset_0_1px_0_rgba(255,240,210,0.12),inset_0_-1px_1.5px_rgba(0,0,0,0.45),0_4px_12px_-4px_rgba(0,0,0,0.65)] focus-visible:ring-[#E6C486]/60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#3A3020]"
    : "bg-gradient-to-b from-white to-[#F7F1E5] text-[#221506] border border-[#5C3F16]/16 shadow-[inset_0_1px_0_rgba(255,255,255,0.95),inset_0_-1px_1.5px_rgba(92,63,22,0.08),0_4px_10px_-4px_rgba(42,28,10,0.18)] focus-visible:ring-[#9E6B24]/50 [@media(hover:hover)_and_(pointer:fine)]:hover:to-white"

  return (
    <div
      ref={wrapperRef}
      className={cn("relative w-full max-w-[620px] mx-auto", className)}
      style={{ isolation: "isolate" }}
    >
      {/* Floating monochrome theme toggle */}
      {!embedded && (
        <Button
          type="button"
          variant="unstyled"
          size="none"
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          className={cn(
            "fixed top-2.5 right-2.5 sm:top-3 sm:right-3 z-50 size-8 rounded-full hidden sm:flex items-center justify-center backdrop-blur-md transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2",
            isDark
              ? "bg-black/80 text-white border border-white/15 focus-visible:ring-white/60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/15"
              : "bg-white/85 text-zinc-900 border border-black/10 focus-visible:ring-zinc-900/50 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/5"
          )}
        >
          {isDark ? (
            <Sun className="size-4 text-white" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Moon className="size-4 text-zinc-900" strokeWidth={1.75} aria-hidden="true" />
          )}
        </Button>
      )}

      {/* Single Wide Unified Desert Card (bottom sand floor beneath the pyramids IS the slider!) */}
      <motion.div
        ref={cardRef}
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.975 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: shouldReduceMotion ? 0.16 : 0.45, ease: EASE_OUT }}
        onKeyDown={handleCardKeyDown}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={cardSurfaceStyle}
        className="relative w-full rounded-[28px] overflow-hidden select-none"
      >
        {/* Layer 1: Single Unified WebGL Desert Diorama + Interactive Bottom Sand Bed */}
        <CardDunesWebGL
          fragSrc={CARD_DUNES_FRAG_SRC}
          isDark={isDark}
          reducedMotion={shouldReduceMotion}
          amountRef={duneAmountRef}
          sandFillRef={sandFillRef}
          runningRef={runningRef}
          disperseRef={disperseRef}
          gustRef={gustRef}
          pyramidsRef={pyramidsRef}
          orbitProgRef={orbitProgRef}
          pointerRef={dunePointerRef}
        />

        {/* Layer 2: High-DPR 2D Overlay (Caravan, Orbital Arc, Wind Dispersion Grains, Rings) */}
        <canvas
          ref={overlayCanvasRef}
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ zIndex: 2 }}
        />

        {/* Layer 3: Minimal Bottom-Floor Dust Overlay (strictly beneath foreground UI & artifacts) */}
        <canvas
          ref={buttonDustCanvasRef}
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ zIndex: 3 }}
        />

        {/* Foreground Row (left PBR hero artifact + right editable readout & Start CTA above sand floor) */}
        <div
          className="relative flex flex-col sm:flex-row items-center gap-4 sm:gap-6 px-5 sm:px-8 pt-6 sm:pt-7 pb-[88px] sm:pb-[82px] min-h-[324px] sm:min-h-[344px]"
          style={{ zIndex: 10 }}
        >
          {/* Optical Anchor Slot housing the dedicated PBR Raymarched 15s Sundial, 5m Hourglass & 2h Armillary Sphere */}
          <div
            ref={slotRef}
            aria-hidden="true"
            className="shrink-0 w-[226px] h-[212px] sm:w-[272px] sm:h-[248px] -mb-[14px] sm:-mb-[28px] flex items-center justify-center pointer-events-none"
          >
            <HeroArtifactWebGL
              fragSrc={HERO_ARTIFACT_FRAG_SRC}
              isDark={isDark}
              reducedMotion={shouldReduceMotion}
              heroStateRef={heroStateRef}
            />
          </div>

          {/* Right Column: Fixed-width column keeps readout + buttons anchored with zero jump */}
          <div className="flex-1 min-w-0 w-full flex flex-col justify-center items-center sm:items-end px-1 sm:pr-2 sm:pt-2">
            <div className="flex flex-col items-stretch gap-2.5 sm:gap-3 w-full max-w-[232px] sm:w-[232px]">
              <div className="flex items-center justify-center w-full min-w-0 min-h-[66px] sm:min-h-[70px]">
                <AnimatePresence mode="wait" initial={false}>
                  {phase === "idle" ? (
                    <motion.div
                      key="edit-mode"
                      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.14, ease: EASE_OUT }}
                      className="flex items-baseline justify-center gap-1.5 min-w-0 max-w-full"
                    >
                      <label htmlFor={inputId} className="sr-only">
                        Timer duration in {unit}
                      </label>
                      <Input
                        ref={inputRef}
                        id={inputId}
                        variant="unstyled"
                        type="text"
                        inputMode="decimal"
                        enterKeyHint="go"
                        autoComplete="off"
                        spellCheck={false}
                        aria-invalid={Boolean(inputError)}
                        aria-describedby={inputError ? errorId : undefined}
                        placeholder="0"
                        value={displayStr}
                        onFocus={() => setIsFocused(true)}
                        onBlur={() => setIsFocused(false)}
                        onChange={handleInputChange}
                        onKeyDown={handleInputKeyDown}
                        style={{
                          width: `${estimatedInputEm}em`,
                          maxWidth: "100%",
                          fontVariantNumeric: "tabular-nums",
                        }}
                        className={cn(
                          fontSizeClass,
                          "font-semibold tracking-[-0.04em] leading-[0.96] p-0 m-0 h-auto rounded-md text-center select-text transition-[color,font-size] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-2",
                          isDark
                            ? "text-[#FAF1DC] placeholder:text-[#665C4E] caret-[#E6C486] focus-visible:ring-[#E6C486]/50"
                            : "text-[#6E4618] placeholder:text-[#ABA08E] caret-[#9E6B24] focus-visible:ring-[#9E6B24]/40"
                        )}
                      />

                      <Button
                        type="button"
                        variant="unstyled"
                        size="none"
                        onClick={handleUnitCycle}
                        aria-label={`Change time unit (current: ${unit})`}
                        className={cn(
                          "text-[21px] sm:text-[25px] font-medium tracking-[-0.015em] leading-[1.05] pb-[1px] sm:pb-[2px] shrink-0 rounded-md px-0.5 cursor-pointer transition-[color,background-color] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-2",
                          isDark
                            ? "text-[#CBBBA0] focus-visible:ring-[#E6C486]/50 [@media(hover:hover)_and_(pointer:fine)]:hover:text-[#FAF1DC]"
                            : "text-[#8A6030] focus-visible:ring-[#9E6B24]/40 [@media(hover:hover)_and_(pointer:fine)]:hover:text-[#523310]"
                        )}
                      >
                        {unit}
                      </Button>
                    </motion.div>
                  ) : (
                    <motion.div
                      ref={countdownTextRef}
                      key="countdown-mode"
                      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: EASE_OUT }}
                      style={{ fontVariantNumeric: "tabular-nums" }}
                      className={cn(
                        fontSizeClass,
                        "font-semibold tracking-[-0.04em] leading-[0.96] text-center whitespace-nowrap",
                        phase === "complete"
                          ? isDark
                            ? "text-[#E9C988]"
                            : "text-[#8D5B1F]"
                          : isDark
                            ? "text-[#FAF1DC]"
                            : "text-[#6E4618]"
                      )}
                    >
                      {phase === "launching"
                        ? formatCountdown(totalSeconds)
                        : formatCountdown(remainingSeconds)}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {inputError && (
                <p
                  id={errorId}
                  className={cn(
                    "text-[13px] leading-[1.4] text-center",
                    isDark ? "text-[#FF9E8A]" : "text-[#A8301B]"
                  )}
                >
                  {inputError}
                </p>
              )}

              {/* Persistent layout-morphed action row: Start smoothly slides/resizes into Pause/Resume while circular controls pop in */}
              <div className="relative flex items-center w-full h-[46px]">
                <motion.div
                  layout
                  style={{ borderRadius: 9999 }}
                  transition={
                    shouldReduceMotion
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 420, damping: 34, mass: 0.9 }
                  }
                  className="flex-1 min-w-0 h-[46px]"
                >
                  <Button
                    type="button"
                    variant="unstyled"
                    size="none"
                    disabled={phase === "idle" && liveTotalSeconds <= 0}
                    onClick={
                      phase === "idle"
                        ? handleStart
                        : phase === "complete"
                          ? handleReset
                          : isRunningView
                            ? handleTogglePause
                            : undefined
                    }
                    className={cn(
                      "h-[46px] w-full rounded-full inline-flex items-center justify-center text-[15px] font-semibold leading-none tracking-[-0.01em] whitespace-nowrap cursor-pointer disabled:cursor-not-allowed transition-[transform,background-color,color,box-shadow] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.975] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
                      isRunningView ? "px-4" : "px-6",
                      phase === "idle" && liveTotalSeconds <= 0
                        ? isDark
                          ? "bg-[#2A251D] text-[#8E816D] shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]"
                          : "bg-[#DED6C6] text-[#7D6D56] shadow-[inset_0_1px_2px_rgba(64,46,18,0.12)]"
                        : cn(
                            primaryBtnShadow,
                            phase === "launching" && "opacity-90 pointer-events-none",
                            isDark ? "focus-visible:ring-offset-[#141210]" : "focus-visible:ring-offset-white"
                          )
                    )}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={phase === "paused" ? "resume" : phase}
                        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 2 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -2 }}
                        transition={{ duration: shouldReduceMotion ? 0 : 0.11, ease: EASE_OUT }}
                        className="inline-flex items-center justify-center gap-2"
                      >
                        {phase === "idle" && (
                          <>
                            <Play className="size-3.5 fill-current shrink-0" aria-hidden="true" />
                            <span>Start</span>
                          </>
                        )}
                        {phase === "launching" && <span>Starting...</span>}
                        {phase === "running" && (
                          <>
                            <Pause className="size-3.5 fill-current shrink-0" aria-hidden="true" />
                            <span>Pause</span>
                          </>
                        )}
                        {phase === "paused" && (
                          <>
                            <Play className="size-3.5 fill-current shrink-0" aria-hidden="true" />
                            <span>Resume</span>
                          </>
                        )}
                        {phase === "complete" && (
                          <>
                            <RotateCcw className="size-3.5" strokeWidth={2.2} aria-hidden="true" />
                            <span>Reset timer</span>
                          </>
                        )}
                      </motion.span>
                    </AnimatePresence>
                  </Button>
                </motion.div>

                <AnimatePresence mode="popLayout" initial={false}>
                  {isRunningView && remainingSeconds > 3 && (
                    <motion.div
                      key="ff-action"
                      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.88, x: -6 }}
                      animate={{ opacity: 1, scale: 1, x: 0 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.88, x: -6 }}
                      transition={{
                        duration: shouldReduceMotion ? 0 : 0.18,
                        ease: EASE_OUT,
                        delay: shouldReduceMotion ? 0 : 0.04,
                      }}
                      className="size-[46px] shrink-0 ml-2"
                    >
                      <Button
                        ref={ffBtnRef}
                        type="button"
                        variant="unstyled"
                        size="none"
                        onClick={handleFastForward}
                        aria-label="Fast-forward timer to finish"
                        title="Fast-forward to end"
                        className={cn(
                          "size-[46px] rounded-full inline-flex items-center justify-center cursor-pointer transition-[transform,background-color,color,box-shadow] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95 focus-visible:outline-none focus-visible:ring-2",
                          secondaryBtnShadow
                        )}
                      >
                        <FastForward className="size-4" strokeWidth={2} aria-hidden="true" />
                      </Button>
                    </motion.div>
                  )}
                  {isRunningView && (
                    <motion.div
                      key="reset-action"
                      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.88, x: -6 }}
                      animate={{ opacity: 1, scale: 1, x: 0 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.88, x: -6 }}
                      transition={{
                        duration: shouldReduceMotion ? 0 : 0.2,
                        ease: EASE_OUT,
                        delay: shouldReduceMotion ? 0 : 0.07,
                      }}
                      className="size-[46px] shrink-0 ml-2"
                    >
                      <Button
                        ref={resetBtnRef}
                        type="button"
                        variant="unstyled"
                        size="none"
                        onClick={handleReset}
                        aria-label="Reset timer"
                        title="Reset timer"
                        className={cn(
                          "size-[46px] rounded-full inline-flex items-center justify-center cursor-pointer transition-[transform,background-color,color,box-shadow] duration-140 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95 focus-visible:outline-none focus-visible:ring-2",
                          secondaryBtnShadow
                        )}
                      >
                        <RotateCcw className="size-4" strokeWidth={2} aria-hidden="true" />
                      </Button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width Interactive Sand Floor Scrubber (zero borders or tick marks) */}
        <div
          ref={sliderTrackRef}
          role={phase === "idle" ? "slider" : undefined}
          tabIndex={phase === "idle" ? 0 : undefined}
          aria-label={phase === "idle" ? "Drag the sand left or right to set timer duration" : undefined}
          aria-valuemin={phase === "idle" ? 15 : undefined}
          aria-valuemax={phase === "idle" ? 86400 : undefined}
          aria-valuenow={phase === "idle" ? Math.min(86400, Math.max(15, liveTotalSeconds)) : undefined}
          aria-valuetext={phase === "idle" ? formatDurationLabel(liveTotalSeconds) : undefined}
          onKeyDown={handleSliderKeyDown}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onPointerCancel={handleTrackPointerUp}
          className={cn(
            "absolute inset-x-0 bottom-0 h-[88px] z-20 touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset rounded-b-[28px]",
            phase === "idle" ? (isDraggingSlider ? "cursor-grabbing" : "cursor-ew-resize") : "cursor-default",
            isDark ? "focus-visible:ring-[#E6C486]/70" : "focus-visible:ring-[#9E6B24]/60"
          )}
        />

        <span className="sr-only" aria-live="polite">
          {statusMessage}
        </span>
      </motion.div>
    </div>
  )
}

export default TimeInput
