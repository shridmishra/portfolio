"use client"

import * as React from "react"
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { motion, useReducedMotion } from "framer-motion"
import { Sun, Moon, RotateCcw, Battery, BatteryWarning, Zap, Music, Lightbulb, LightbulbOff, Smartphone, Minus, Plus, Loader2, AlertCircle } from "lucide-react"
import { Button } from "@/src/components/ui/button"

export interface ToyFlipPhoneProps {
  theme?: "light" | "dark"
  initialTheme?: "light" | "dark"
  onThemeChange?: (theme: "light" | "dark") => void
  embedded?: boolean
  className?: string
}

interface KeySoundSpec {
  id: string
  url: string
  label: string
}

const SOUND_LIBRARY: Record<string, KeySoundSpec> = {
  key1: { id: "key1", url: "/audio/toy-phone/01_key1_ring_trill_2x.mp3?v=2", label: "Ring Trill" },
  key2: { id: "key2", url: "/audio/toy-phone/02_key2_dhoom_machale.mp3?v=2", label: "Dhoom Machale" },
  key3: { id: "key3", url: "/audio/toy-phone/03_key3_paan_banaras.mp3?v=2", label: "Paan Banaras Wala" },
  key4: { id: "key4", url: "/audio/toy-phone/04_key4_may_i_help_you.mp3?v=2", label: "May I Help You?" },
  key5: { id: "key5", url: "/audio/toy-phone/05_key5_dog_bark.mp3?v=2", label: "Dog Bark" },
  key6: { id: "key6", url: "/audio/toy-phone/06_key6_where_are_you.mp3?v=2", label: "Where Are You?" },
  key7: { id: "key7", url: "/audio/toy-phone/07_key7_cat_meow.mp3?v=2", label: "Cat Meow" },
  key8: { id: "key8", url: "/audio/toy-phone/08_key8_baby_giggle.mp3?v=2", label: "Baby Giggle" },
  key9: { id: "key9", url: "/audio/toy-phone/09_key9_main_hoon_don.mp3?v=2", label: "Main Hoon Don" },
  keyStar: { id: "keyStar", url: "/audio/toy-phone/10_keystar_camera_shutter.mp3?v=2", label: "Camera Shutter" },
  key0: { id: "key0", url: "/audio/toy-phone/11_key0_space_laser.mp3?v=4", label: "Space Laser" },
  keyHash: { id: "keyHash", url: "/audio/toy-phone/12_keyhash_mini_siren.mp3?v=4", label: "Mini Siren" },
  keyMusic: { id: "keyMusic", url: "/audio/toy-phone/13_keymusic_uncha_lamba_kad.mp3?v=2", label: "Uncha Lamba Kad" },
  keyOK: { id: "keyOK", url: "/audio/toy-phone/14_keyok_ohohoho.mp3?v=3", label: "Ohohoho!" },
  keyMail: { id: "keyMail", url: "/audio/toy-phone/15_keymail_butterfly_1x.mp3?v=2", label: "Butterfly" },
}

const KEY_TO_SOUND: Record<string, string> = {
  Key_1: "key1",
  Key_2: "key2",
  Key_3: "key3",
  Key_4: "key4",
  Key_5: "key5",
  Key_6: "key6",
  Key_7: "key7",
  Key_8: "key8",
  Key_9: "key9",
  Key_Star: "keyStar",
  Key_0: "key0",
  Key_Hash: "keyHash",
  Key_Music: "keyMusic",
  Key_OK: "keyOK",
  Key_Mail: "keyMail",
}

// Preloaded HTMLAudio + Web Audio AnalyserNode fallback engine so every key plays reliably & immediately
function createToyAudioEngine() {
  let ctx: AudioContext | null = null
  let analyser: AnalyserNode | null = null
  let timeData: Uint8Array<ArrayBuffer> | null = null
  let activeAudio: HTMLAudioElement | null = null
  let activeSoundId: string | null = null
  let pulseUntil = 0
  const elements = new Map<string, HTMLAudioElement>()
  const sources = new Map<string, MediaElementAudioSourceNode>()
  let preloaded = false

  const ensureCtx = () => {
    if (typeof window === "undefined") return null
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return null
      ctx = new AC()
      analyser = ctx.createAnalyser()
      analyser.fftSize = 64
      analyser.smoothingTimeConstant = 0.55
      timeData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
      analyser.connect(ctx.destination)
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {})
    }
    return ctx
  }

  const getEl = (id: string): HTMLAudioElement | null => {
    if (typeof window === "undefined") return null
    const existing = elements.get(id)
    if (existing) return existing
    const spec = SOUND_LIBRARY[id]
    if (!spec) return null
    const el = new Audio()
    el.preload = "auto"
    el.src = spec.url
    el.volume = 0.92
    el.load()
    elements.set(id, el)
    return el
  }

  const attachAnalyser = (id: string, el: HTMLAudioElement) => {
    if (sources.has(id)) return
    const c = ensureCtx()
    if (!c || !analyser) return
    try {
      const src = c.createMediaElementSource(el)
      src.connect(analyser)
      sources.set(id, src)
    } catch {
      // If browser blocks media source graph, audio still plays natively without analyser
    }
  }

  const preloadAll = () => {
    if (preloaded || typeof window === "undefined") return
    preloaded = true
    Object.keys(SOUND_LIBRARY).forEach((id) => getEl(id))
  }

  const stop = () => {
    if (activeAudio) {
      activeAudio.pause()
      try {
        activeAudio.currentTime = 0
      } catch {
        // ignore seek before metadata
      }
      activeAudio.onended = null
      activeAudio = null
    }
    activeSoundId = null
    pulseUntil = 0
  }

  const synthClick = (freqStart: number, freqEnd: number, dur = 0.06, gainPeak = 0.045) => {
    const c = ensureCtx()
    if (!c) return
    const osc = c.createOscillator()
    const g = c.createGain()
    osc.type = "triangle"
    osc.frequency.setValueAtTime(freqStart, c.currentTime)
    osc.frequency.exponentialRampToValueAtTime(freqEnd, c.currentTime + dur)
    g.gain.setValueAtTime(0.0001, c.currentTime)
    g.gain.exponentialRampToValueAtTime(gainPeak, c.currentTime + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur + 0.015)
    osc.connect(g)
    g.connect(c.destination)
    osc.start(c.currentTime)
    osc.stop(c.currentTime + dur + 0.025)
  }

    const playNoiseBurst = (
      tOff: number,
      bpFreq: number,
      q: number,
      dur: number,
      vol: number,
      endFreq?: number,
      decay = 0.24
    ) => {
      const c = ensureCtx()
      if (!c) return
      const now = c.currentTime
      const len = Math.max(96, Math.floor(c.sampleRate * dur))
      const buf = c.createBuffer(1, len, c.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * decay))
      }
      const src = c.createBufferSource()
      src.buffer = buf
      const flt = c.createBiquadFilter()
      flt.type = "bandpass"
      flt.frequency.setValueAtTime(bpFreq, now + tOff)
      if (endFreq !== undefined) {
        flt.frequency.exponentialRampToValueAtTime(endFreq, now + tOff + dur)
      }
      flt.Q.setValueAtTime(q, now + tOff)
      const g = c.createGain()
      g.gain.setValueAtTime(0.0001, now + tOff)
      g.gain.exponentialRampToValueAtTime(vol, now + tOff + Math.min(0.003, dur * 0.2))
      g.gain.exponentialRampToValueAtTime(0.0001, now + tOff + dur)
      src.connect(flt)
      flt.connect(g)
      g.connect(c.destination)
      src.start(now + tOff)
      src.stop(now + tOff + dur + 0.01)
    }

    const playTone = (
      tOff: number,
      type: OscillatorType,
      freqStart: number,
      freqEnd: number,
      dur: number,
      gainPeak: number
    ) => {
      const c = ensureCtx()
      if (!c) return
      const now = c.currentTime
      const osc = c.createOscillator()
      const g = c.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freqStart, now + tOff)
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + tOff + dur)
      g.gain.setValueAtTime(0.0001, now + tOff)
      g.gain.exponentialRampToValueAtTime(gainPeak, now + tOff + 0.003)
      g.gain.exponentialRampToValueAtTime(0.0001, now + tOff + dur)
      osc.connect(g)
      g.connect(c.destination)
      osc.start(now + tOff)
      osc.stop(now + tOff + dur + 0.01)
    }

    return {
    preloadAll,
    playKey(keyName: string, onState?: (playingLabel: string | null) => void) {
      const id = KEY_TO_SOUND[keyName]
      if (!id) return
      // Re-clicking active clip stops it cleanly
      if (activeSoundId === id && activeAudio && !activeAudio.paused) {
        stop()
        onState?.(null)
        return
      }
      stop()
      const el = getEl(id)
      if (!el) return
      // Attach analyser node synchronously on user gesture & play immediately!
      attachAnalyser(id, el)
      ensureCtx()
      try {
        el.currentTime = 0
      } catch {
        // ignore
      }
      activeAudio = el
      activeSoundId = id
      const spec = SOUND_LIBRARY[id]
      onState?.(spec.label)
      pulseUntil = performance.now() + 900
      el.onended = () => {
        if (activeAudio === el) {
          activeAudio = null
          activeSoundId = null
          pulseUntil = 0
          onState?.(null)
        }
      }
      const p = el.play()
      if (p && typeof p.catch === "function") {
        p.catch(() => {
          // Retry with fresh unrouted native Audio element if MediaElementSource graph failed
          const fallback = new Audio(spec.url)
          fallback.volume = 0.92
          activeAudio = fallback
          fallback.onended = () => {
            if (activeAudio === fallback) {
              activeAudio = null
              activeSoundId = null
              onState?.(null)
            }
          }
          fallback.play().catch(() => {
            activeAudio = null
            activeSoundId = null
            onState?.(null)
          })
        })
      }
    },
    rubberKey(big = false) {
      // Minimal tactile silicone/rubber keypad press: soft dull thump + damped dome tick + subtle rebound
      const pm = (big ? 0.88 : 1.0) * (0.94 + Math.random() * 0.12)
      playTone(0.0, "sine", 168 * pm, 84 * pm, 0.032, 0.055)
      playNoiseBurst(0.0, 1180 * pm, 2.2, 0.018, 0.085, 760 * pm, 0.18)
      playNoiseBurst(0.032, 820 * pm, 1.8, 0.016, 0.026, 620 * pm, 0.22)
    },
    flipSnap(opening: boolean) {
      // Minimal hollow ABS clamshell hinge snap (reduced hiss, cleaner plastic body knock)
      if (opening) {
        playNoiseBurst(0.0, 1520, 2.7, 0.020, 0.085, 1100, 0.19)
        playNoiseBurst(0.022, 2280, 3.0, 0.026, 0.115, 1550, 0.20)
        playTone(0.018, "triangle", 390, 720, 0.034, 0.028)
      } else {
        playNoiseBurst(0.0, 1220, 2.4, 0.024, 0.145, 740, 0.20)
        playNoiseBurst(0.014, 2080, 2.8, 0.016, 0.078, 1380, 0.16)
        playTone(0.012, "triangle", 360, 145, 0.052, 0.058)
      }
    },
    plasticTap(pitchMul = 1.0) {
      // Short dry fingernail tap on hollow injection-molded ABS shell
      const pm = pitchMul * (0.93 + Math.random() * 0.14)
      playNoiseBurst(0.0, 2150 * pm, 3.6, 0.022, 0.085, 1520 * pm, 0.13)
      playTone(0.0, "triangle", 560 * pm, 310 * pm, 0.024, 0.028)
      playTone(0.0, "sine", 1320 * pm, 880 * pm, 0.014, 0.014)
    },
    doorSlide(opening: boolean) {
      // Minimal battery-cover molded tab flex + short ABS rail slide + subtle detent click
      if (opening) {
        playNoiseBurst(0.0, 1850, 3.2, 0.018, 0.075, 1200, 0.18)
        playNoiseBurst(0.018, 1350, 1.9, 0.055, 0.042, 860, 0.42)
        playTone(0.0, "triangle", 520, 310, 0.022, 0.024)
      } else {
        playNoiseBurst(0.0, 960, 2.0, 0.048, 0.038, 1480, 0.38)
        playNoiseBurst(0.044, 2180, 3.2, 0.016, 0.095, 1420, 0.16)
        playTone(0.042, "triangle", 430, 205, 0.030, 0.038)
      }
    },
    capPop(removing: boolean) {
      // Minimal translucent plastic friction slide + gentle unseat pop / snug seat knock
      if (removing) {
        playNoiseBurst(0.0, 1120, 2.1, 0.036, 0.052, 1680, 0.34)
        playNoiseBurst(0.028, 1820, 2.8, 0.022, 0.085, 1260, 0.18)
        playTone(0.024, "sine", 470, 820, 0.030, 0.034)
      } else {
        playNoiseBurst(0.0, 1520, 2.2, 0.030, 0.042, 1020, 0.32)
        playNoiseBurst(0.024, 1320, 2.9, 0.018, 0.078, 860, 0.18)
        playTone(0.022, "triangle", 720, 320, 0.028, 0.036)
      }
    },
    cellClick(inserting: boolean) {
      // Minimal LR44 nickel coin-cell tick against leaf spring + soft plastic bay seat
      const jitter = 0.94 + Math.random() * 0.12
      if (inserting) {
        playTone(0.0, "triangle", 520 * jitter, 250 * jitter, 0.024, 0.038)
        playNoiseBurst(0.0, 1750 * jitter, 2.8, 0.016, 0.058, 1150 * jitter, 0.18)
        playTone(0.008, "sine", 3350 * jitter, 3150 * jitter, 0.040, 0.022)
        playTone(0.008, "sine", 4950 * jitter, 4680 * jitter, 0.028, 0.012)
      } else {
        playTone(0.0, "sine", 2680 * jitter, 1950 * jitter, 0.024, 0.018)
        playNoiseBurst(0.006, 1520 * jitter, 2.6, 0.018, 0.052, 960 * jitter, 0.20)
        playTone(0.006, "triangle", 430 * jitter, 220 * jitter, 0.024, 0.032)
      }
    },
    coinClink(volume = 0.045) {
      const c = ensureCtx()
      if (!c) return
      const now = c.currentTime
      const f1 = 2900 + Math.random() * 550
      const f2 = 4350 + Math.random() * 750
      ;[f1, f2].forEach((freq, i) => {
        const osc = c.createOscillator()
        const g = c.createGain()
        osc.type = "sine"
        osc.frequency.setValueAtTime(freq, now)
        osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.09)
        g.gain.setValueAtTime(0.0001, now)
        g.gain.exponentialRampToValueAtTime(volume * (i === 0 ? 1 : 0.55), now + 0.004)
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.085 - i * 0.025)
        osc.connect(g)
        g.connect(c.destination)
        osc.start(now)
        osc.stop(now + 0.1)
      })
    },
    deadTap() {
      // Muted unpowered silicone rubber press (no harsh electronic buzz)
      const pm = 0.95 + Math.random() * 0.10
      playTone(0.0, "sine", 148 * pm, 76 * pm, 0.030, 0.042)
      playNoiseBurst(0.0, 980 * pm, 2.0, 0.018, 0.068, 640 * pm, 0.18)
    },
    stop,
    getLevel(): number {
      if (!activeAudio || activeAudio.paused) return 0
      if (analyser && timeData) {
        analyser.getByteTimeDomainData(timeData)
        let sum = 0
        for (let i = 0; i < timeData.length; i++) {
          const v = (timeData[i] - 128) / 128
          sum += v * v
        }
        const rms = Math.sqrt(sum / timeData.length)
        if (rms > 0.005) return Math.min(1, rms * 4.2)
      }
      // Smooth fallback pulse when playing through unrouted HTMLAudio
      const t = performance.now() * 0.001
      return performance.now() < pulseUntil || activeAudio ? 0.55 + 0.35 * Math.abs(Math.sin(t * 9.5)) : 0
    },
    dispose() {
      stop()
      elements.forEach((el) => {
        el.pause()
        el.src = ""
      })
      elements.clear()
      sources.clear()
      if (ctx) {
        ctx.close().catch(() => {})
        ctx = null
        analyser = null
        timeData = null
      }
    },
  }
}

// Balanced daylight studio softbox environment (matches warm light backdrop & sculpts curved plastic!)
function buildStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer)
  pmrem.compileEquirectangularShader()
  const envScene = new THREE.Scene()
  // Clean mid-neutral studio dome: keeps sculptural shadows while lifting dark grey cast off white ABS
  envScene.background = new THREE.Color(0x8c9096)

  const addPanel = (
    w: number,
    h: number,
    pos: [number, number, number],
    look: [number, number, number],
    color: number,
    intensity: number
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
    mesh.position.set(...pos)
    mesh.lookAt(...look)
    envScene.add(mesh)
  }

  // Sculpted neutral studio softboxes with luminous whites and clean falloff
  addPanel(6.0, 9.8, [-5.0, 3.9, 5.2], [0, 0, 0], 0xffffff, 2.24)
  addPanel(4.6, 8.8, [6.1, 1.35, 3.8], [0, 0, 0], 0xf7f9fc, 1.74)
  addPanel(7.6, 3.0, [0, 8.35, 1.7], [0, 0, 0], 0xffffff, 2.18)
  addPanel(9.2, 7.6, [0.45, 2.15, -6.95], [0, 0, 0], 0xffffff, 2.10)
  addPanel(7.0, 5.4, [0.0, -3.4, -5.4], [0, 0, 0], 0xf2f4f7, 1.36)
  addPanel(12.5, 12.5, [0, -6.2, 0], [0, 0, 0], 0xc0c4ca, 1.0)

  const rt = pmrem.fromScene(envScene, 0.032)
  envScene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
    }
  })
  pmrem.dispose()
  return rt.texture
}

function createMicroGrainNormalTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")
  if (ctx) {
    const img = ctx.createImageData(size, size)
    const h = new Float32Array(size * size)
    let seed = 1337
    const rand = () => {
      seed = (seed * 16807) % 2147483647
      return (seed - 1) / 2147483646
    }
    for (let i = 0; i < h.length; i++) h[i] = rand()
    const hb = new Float32Array(size * size)
    for (let y = 0; y < size; y++) {
      const ym = (y - 1 + size) % size
      const yp = (y + 1) % size
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size
        const xp = (x + 1) % size
        hb[y * size + x] =
          (h[y * size + x] * 2 + h[ym * size + x] + h[yp * size + x] + h[y * size + xm] + h[y * size + xp]) / 6
      }
    }
    for (let y = 0; y < size; y++) {
      const ym = (y - 1 + size) % size
      const yp = (y + 1) % size
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size
        const xp = (x + 1) % size
        const dx = (hb[y * size + xp] - hb[y * size + xm]) * 1.4
        const dy = (hb[yp * size + x] - hb[ym * size + x]) * 1.4
        const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1)
        const idx = (y * size + x) * 4
        img.data[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255)
        img.data[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255)
        img.data[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255)
        img.data[idx + 3] = 255
      }
    }
    ctx.putImageData(img, 0, 0)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(9, 9)
  return tex
}

interface LedUniformRef {
  value: number
}

// Sculpted ABS shader: crisp cavity AO + delicate rim Fresnel + tight collar glow strictly on top antenna bulb neck
function applyToyAbsShader(
  mat: THREE.MeshPhysicalMaterial,
  opts: {
    cacheKey: string
    tintHex: number
    sssStrength: number
    cavityMode?: "none" | "keycap" | "tray_floor" | "upper_inner"
    ledUniform?: LedUniformRef
    antennaCollarGlow?: number
  }
) {
  const tint = new THREE.Color(opts.tintHex)
  const cavityId =
    opts.cavityMode === "keycap"
      ? 1
      : opts.cavityMode === "tray_floor"
      ? 2
      : opts.cavityMode === "upper_inner"
      ? 3
      : 0

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSssTint = { value: tint }
    shader.uniforms.uSssStrength = { value: opts.sssStrength }
    shader.uniforms.uCavityMode = { value: cavityId }
    shader.uniforms.uLedGlow = opts.ledUniform ?? { value: 0 }
    shader.uniforms.uCollarGlow = { value: opts.antennaCollarGlow ?? 0 }
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vToyLocalPos;`
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vToyLocalPos = position;`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vToyLocalPos;
        uniform vec3 uSssTint;
        uniform float uSssStrength;
        uniform int uCavityMode;
        uniform float uLedGlow;
        uniform float uCollarGlow;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        if (uCavityMode == 1) {
          float skirtAO = smoothstep(-0.024, 0.008, vToyLocalPos.z);
          float ao = mix(0.86, 1.0, skirtAO);
          diffuseColor.rgb *= vec3(ao);
        } else if (uCavityMode == 2) {
          // Deeper sculpted recessed keypad tray groove (soft neutral AO + gentle top-down bevel bias)
          float frontFace = smoothstep(-0.015, 0.004, vToyLocalPos.z);
          float tz = (vToyLocalPos.y - (-0.49)) / 0.268;
          float rx = 0.188 + 0.010 * clamp(-tz, -1.0, 1.0);
          float sx = abs(vToyLocalPos.x) / rx;
          float sz = abs(tz);
          float d = pow(pow(sx, 2.6) + pow(sz, 2.6), 1.0 / 2.6);
          float dirBias = mix(0.80, 1.24, smoothstep(-0.75, 0.75, tz));
          float trayTint = (1.0 - smoothstep(0.82, 0.96, d)) * 0.068;
          float innerShadow = exp(-pow((d - 0.942) / 0.044, 2.0)) * 0.138 * dirBias;
          float outerLipHighlight = exp(-pow((d - 1.008) / 0.032, 2.0)) * 0.044;
          float shade = 1.0 - frontFace * (trayTint + innerShadow) + frontFace * outerLipHighlight;
          diffuseColor.rgb *= vec3(shade);
        } else if (uCavityMode == 3) {
          // Balanced inner screen bezel crease without muddying the bright white lid
          float innerSide = smoothstep(0.012, -0.002, vToyLocalPos.z);
          vec2 q = abs(vec2(vToyLocalPos.x / 0.175, (vToyLocalPos.y - (-0.335)) / 0.270));
          float boxD = pow(pow(q.x, 3.6) + pow(q.y, 3.6), 1.0 / 3.6);
          float lipCrease = exp(-pow((boxD - 1.015) / 0.046, 2.0)) * 0.070;
          float outerHighlight = exp(-pow((boxD - 1.075) / 0.038, 2.0)) * 0.028;
          float earD = length(vec2(vToyLocalPos.x / 0.125, (vToyLocalPos.y - (-0.695)) / 0.068));
          float earTint = (1.0 - smoothstep(0.68, 1.15, earD)) * 0.016;
          float shade = 1.0 - innerSide * (lipCrease + earTint) + innerSide * outerHighlight;
          diffuseColor.rgb *= vec3(shade);
        }`
      )
      .replace(
        "#include <dithering_fragment>",
        `vec3 sssN = normalize(vNormal);
        vec3 sssV = normalize(vViewPosition);
        float sssRim = pow(1.0 - clamp(abs(dot(sssN, sssV)), 0.0, 1.0), 3.0);
        gl_FragColor.rgb += uSssTint * sssRim * uSssStrength;
        // Localized red light ONLY right at the top antenna rim beneath the LED during active press/audio
        if (uLedGlow > 0.005 && uCollarGlow > 0.001) {
          vec3 bulbPos = vec3(0.240, -0.018, -0.048);
          float dBulb = length(vToyLocalPos - bulbPos);
          float spill = exp(-dBulb * dBulb * 560.0);
          gl_FragColor.rgb += vec3(1.0, 0.14, 0.22) * spill * uLedGlow * uCollarGlow;
        }
        #include <dithering_fragment>`
      )
  }
  mat.customProgramCacheKey = () => opts.cacheKey
}

const HINGE_AXIS_X = new THREE.Vector3(1, 0, 0)
const OPEN_LID_ANGLE = (-172 * Math.PI) / 180
const CLOSED_LID_ANGLE = (-2.4 * Math.PI) / 180

export function ToyFlipPhone({
  theme,
  initialTheme = "light",
  onThemeChange,
  embedded = false,
  className = "",
}: ToyFlipPhoneProps) {
  const shouldReduceMotion = useReducedMotion()
  const [internalTheme, setInternalTheme] = React.useState<"light" | "dark">(initialTheme)
  const resolvedTheme = theme ?? internalTheme
  const isDark = resolvedTheme === "dark"

  const [isOpen, setIsOpen] = React.useState(false)
  const [batteryOpen, setBatteryOpen] = React.useState(false)
  const [capOff, setCapOff] = React.useState(false)
  const [cellsInstalled, setCellsInstalled] = React.useState<boolean[]>([true, true, true])
  const [ready, setReady] = React.useState(false)
  const [loadProgress, setLoadProgress] = React.useState(0)
  const [loadFailed, setLoadFailed] = React.useState(false)
  const [retryKey, setRetryKey] = React.useState(0)
  const [statusPill, setStatusPill] = React.useState<string | null>(null)
  const [viewMode, setViewMode] = React.useState<"front" | "closed" | "back">("closed")

  const containerRef = React.useRef<HTMLDivElement>(null)
  const canvasHostRef = React.useRef<HTMLDivElement>(null)
  const isOpenRef = React.useRef(false)
  const batteryOpenRef = React.useRef(false)
  const capOffRef = React.useRef(false)
  const cellsRef = React.useRef<boolean[]>([true, true, true])
  const viewPresetRef = React.useRef<{ pos: THREE.Vector3; target: THREE.Vector3; active: boolean; resetOffset?: boolean }>({
    pos: new THREE.Vector3(-0.96, 0.08, 2.28),
    target: new THREE.Vector3(0, -0.37, 0),
    active: false,
  })
  const ledPulseRef = React.useRef(0)
  const tiltImpulseRef = React.useRef<{ vx: number; vz: number }>({ vx: 0, vz: 0 })
  const handleResetAllRef = React.useRef<() => void>(() => {})
  const audioRef = React.useRef<ReturnType<typeof createToyAudioEngine> | null>(null)
  const statusTimeoutRef = React.useRef<number | null>(null)

  const cellCount = cellsInstalled.filter(Boolean).length

  React.useEffect(() => {
    isOpenRef.current = isOpen
  }, [isOpen])

  React.useEffect(() => {
    batteryOpenRef.current = batteryOpen
  }, [batteryOpen])

  React.useEffect(() => {
    capOffRef.current = capOff
  }, [capOff])

  React.useEffect(() => {
    cellsRef.current = cellsInstalled
    if (cellsInstalled.filter(Boolean).length < 3) {
      audioRef.current?.stop()
    }
  }, [cellsInstalled])

  const flashStatus = React.useCallback((text: string | null, autoClearMs?: number) => {
    if (statusTimeoutRef.current) {
      window.clearTimeout(statusTimeoutRef.current)
      statusTimeoutRef.current = null
    }
    setStatusPill(text)
    if (text && autoClearMs) {
      statusTimeoutRef.current = window.setTimeout(() => setStatusPill(null), autoClearMs)
    }
  }, [])

  const handleToggleTheme = () => {
    const next = isDark ? "light" : "dark"
    if (theme === undefined) setInternalTheme(next)
    onThemeChange?.(next)
  }

  const triggerView = React.useCallback(
    (next: "front" | "closed" | "back", keepBatteryOpen = false) => {
      setViewMode(next)
      const opening = next === "front"
      if (isOpenRef.current !== opening) {
        setIsOpen(opening)
        isOpenRef.current = opening
        tiltImpulseRef.current.vx += opening ? -0.92 : 1.02
        if (!opening) {
          audioRef.current?.stop()
          flashStatus(null)
        }
        audioRef.current?.flipSnap(opening)
      }
      if (next !== "back" && !keepBatteryOpen) {
        setBatteryOpen(false)
        batteryOpenRef.current = false
      }
      if (next === "front") {
        viewPresetRef.current = {
          pos: new THREE.Vector3(-0.68, 0.08, 3.92),
          target: new THREE.Vector3(0, -0.06, 0),
          active: true,
          resetOffset: true,
        }
      } else if (next === "closed") {
        viewPresetRef.current = {
          pos: new THREE.Vector3(-0.96, 0.08, 2.28),
          target: new THREE.Vector3(0, -0.37, 0),
          active: true,
          resetOffset: true,
        }
      } else {
        viewPresetRef.current = {
          pos: new THREE.Vector3(0.44, 0.10, -2.22),
          target: new THREE.Vector3(0, -0.35, 0),
          active: true,
          resetOffset: true,
        }
      }
    },
    [flashStatus]
  )

  const toggleBatteryCase = React.useCallback(() => {
    const next = !batteryOpenRef.current
    setBatteryOpen(next)
    batteryOpenRef.current = next
    tiltImpulseRef.current.vx += next ? 0.42 : -0.32
    tiltImpulseRef.current.vz += next ? 0.18 : -0.14
    audioRef.current?.doorSlide(next)
    if (next) {
      triggerView("back", true)
    }
  }, [triggerView])

  const toggleAntennaCap = React.useCallback(() => {
    const next = !capOffRef.current
    setCapOff(next)
    capOffRef.current = next
    tiltImpulseRef.current.vx += next ? -0.32 : 0.34
    tiltImpulseRef.current.vz += next ? -0.26 : 0.24
    audioRef.current?.capPop(next)
    flashStatus(next ? "Antenna cap removed" : "Antenna cap closed", 1200)
  }, [flashStatus])

  const handleResetAll = React.useCallback(() => {
    const wasOpen = isOpenRef.current
    const wasBatteryOpen = batteryOpenRef.current
    const wasCapOff = capOffRef.current
    const missingCells = cellsRef.current.some((v) => !v)

    audioRef.current?.stop()
    flashStatus(null)

    setIsOpen(false)
    isOpenRef.current = false
    setBatteryOpen(false)
    batteryOpenRef.current = false
    setCapOff(false)
    capOffRef.current = false
    const allCells = [true, true, true]
    setCellsInstalled(allCells)
    cellsRef.current = allCells
    setViewMode("closed")

    viewPresetRef.current = {
      pos: new THREE.Vector3(-0.96, 0.08, 2.28),
      target: new THREE.Vector3(0, -0.37, 0),
      active: true,
      resetOffset: true,
    }

    if (wasOpen) {
      audioRef.current?.flipSnap(false)
      tiltImpulseRef.current.vx += 1.02
    }
    if (wasBatteryOpen) audioRef.current?.doorSlide(false)
    if (wasCapOff) audioRef.current?.capPop(false)
    if (missingCells && !wasBatteryOpen) audioRef.current?.cellClick(true)
  }, [flashStatus])

  React.useEffect(() => {
    handleResetAllRef.current = handleResetAll
  }, [handleResetAll])

  const adjustCells = React.useCallback(
    (delta: 1 | -1) => {
      setCellsInstalled((prev) => {
        const next = [...prev]
        if (delta === -1) {
          const idx = next.lastIndexOf(true)
          if (idx === -1) return prev
          next[idx] = false
        } else {
          const idx = next.indexOf(false)
          if (idx === -1) return prev
          next[idx] = true
        }
        cellsRef.current = next
        const cnt = next.filter(Boolean).length
        audioRef.current?.cellClick(delta === 1)
        if (cnt === 3) {
          ledPulseRef.current = 1.25
          flashStatus("3/3 cells — Powered on", 1400)
        } else {
          audioRef.current?.stop()
          flashStatus(`${cnt}/3 cells — Add cell to power on`, 1800)
        }
        return next
      })
    },
    [flashStatus]
  )

  const handleRetryLoad = React.useCallback(() => {
    setLoadFailed(false)
    setLoadProgress(0)
    setReady(false)
    setRetryKey((k) => k + 1)
  }, [])

  return (
    <ToyFlipPhoneStage
      embedded={embedded}
      isDark={isDark}
      shouldReduceMotion={Boolean(shouldReduceMotion)}
      isOpen={isOpen}
      setIsOpen={setIsOpen}
      isOpenRef={isOpenRef}
      batteryOpen={batteryOpen}
      setBatteryOpen={setBatteryOpen}
      batteryOpenRef={batteryOpenRef}
      capOff={capOff}
      setCapOff={setCapOff}
      capOffRef={capOffRef}
      toggleAntennaCap={toggleAntennaCap}
      cellsRef={cellsRef}
      setCellsInstalled={setCellsInstalled}
      cellCount={cellCount}
      ready={ready}
      setReady={setReady}
      loadProgress={loadProgress}
      setLoadProgress={setLoadProgress}
      loadFailed={loadFailed}
      setLoadFailed={setLoadFailed}
      retryKey={retryKey}
      handleRetryLoad={handleRetryLoad}
      statusPill={statusPill}
      flashStatus={flashStatus}
      viewMode={viewMode}
      setViewMode={setViewMode}
      triggerView={triggerView}
      toggleBatteryCase={toggleBatteryCase}
      handleResetAll={handleResetAll}
      adjustCells={adjustCells}
      handleToggleTheme={handleToggleTheme}
      containerRef={containerRef}
      canvasHostRef={canvasHostRef}
      viewPresetRef={viewPresetRef}
      ledPulseRef={ledPulseRef}
      tiltImpulseRef={tiltImpulseRef}
      handleResetAllRef={handleResetAllRef}
      audioRef={audioRef}
      statusTimeoutRef={statusTimeoutRef}
      className={className}
    />
  )
}

interface StageProps {
  embedded?: boolean
  isDark: boolean
  shouldReduceMotion: boolean
  isOpen: boolean
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>
  isOpenRef: React.MutableRefObject<boolean>
  batteryOpen: boolean
  setBatteryOpen: React.Dispatch<React.SetStateAction<boolean>>
  batteryOpenRef: React.MutableRefObject<boolean>
  capOff: boolean
  setCapOff: React.Dispatch<React.SetStateAction<boolean>>
  capOffRef: React.MutableRefObject<boolean>
  toggleAntennaCap: () => void
  cellsRef: React.MutableRefObject<boolean[]>
  setCellsInstalled: React.Dispatch<React.SetStateAction<boolean[]>>
  cellCount: number
  ready: boolean
  setReady: React.Dispatch<React.SetStateAction<boolean>>
  loadProgress: number
  setLoadProgress: React.Dispatch<React.SetStateAction<number>>
  loadFailed: boolean
  setLoadFailed: React.Dispatch<React.SetStateAction<boolean>>
  retryKey: number
  handleRetryLoad: () => void
  statusPill: string | null
  flashStatus: (text: string | null, autoClearMs?: number) => void
  viewMode: "front" | "closed" | "back"
  setViewMode: React.Dispatch<React.SetStateAction<"front" | "closed" | "back">>
  triggerView: (next: "front" | "closed" | "back", keepBatteryOpen?: boolean) => void
  toggleBatteryCase: () => void
  handleResetAll: () => void
  adjustCells: (delta: 1 | -1) => void
  handleToggleTheme: () => void
  containerRef: React.RefObject<HTMLDivElement | null>
  canvasHostRef: React.RefObject<HTMLDivElement | null>
  viewPresetRef: React.MutableRefObject<{ pos: THREE.Vector3; target: THREE.Vector3; active: boolean; resetOffset?: boolean }>
  ledPulseRef: React.MutableRefObject<number>
  tiltImpulseRef: React.MutableRefObject<{ vx: number; vz: number }>
  handleResetAllRef: React.MutableRefObject<() => void>
  audioRef: React.MutableRefObject<ReturnType<typeof createToyAudioEngine> | null>
  statusTimeoutRef: React.MutableRefObject<number | null>
  className: string
}

function ToyFlipPhoneStage({
  embedded = false,
  isDark,
  shouldReduceMotion,
  isOpen,
  setIsOpen,
  isOpenRef,
  batteryOpen,
  setBatteryOpen,
  batteryOpenRef,
  capOff,
  setCapOff,
  capOffRef,
  toggleAntennaCap,
  cellsRef,
  setCellsInstalled,
  cellCount,
  ready,
  setReady,
  loadProgress,
  setLoadProgress,
  loadFailed,
  setLoadFailed,
  retryKey,
  handleRetryLoad,
  statusPill,
  flashStatus,
  viewMode,
  setViewMode,
  triggerView,
  toggleBatteryCase,
  handleResetAll,
  adjustCells,
  handleToggleTheme,
  containerRef,
  canvasHostRef,
  viewPresetRef,
  ledPulseRef,
  tiltImpulseRef,
  handleResetAllRef,
  audioRef,
  statusTimeoutRef,
  className,
}: StageProps) {
  React.useEffect(() => {
    const host = canvasHostRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      })
    } catch {
      setLoadFailed(true)
      return
    }

    const audio = createToyAudioEngine()
    audio.preloadAll()
    audioRef.current = audio

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.NeutralToneMapping
    renderer.toneMappingExposure = 1.00
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap

    const width = Math.max(1, host.clientWidth)
    const height = Math.max(1, host.clientHeight)
    renderer.setSize(width, height)
    renderer.domElement.style.display = "block"
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const envTex = buildStudioEnvironment(renderer)
    const microNormalTex = createMicroGrainNormalTexture()
    scene.environment = envTex
    scene.environmentIntensity = 0.50

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 40)
    camera.position.set(-0.96, 0.08, 2.28)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.065
    controls.enablePan = true
    controls.enableZoom = false
    controls.screenSpacePanning = true
    controls.panSpeed = 1.0
    controls.minDistance = 0.85
    controls.maxDistance = 5.8
    // Natural drag/gesture ergonomics: 1-finger / left-drag pans up-down-left-right;
    // right-drag or 2-finger trackpad swipe rotates; pinch (or Ctrl/Cmd+wheel) zooms!
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.PAN,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    }
    controls.touches = {
      ONE: THREE.TOUCH.PAN,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    }
    controls.target.set(0, -0.37, 0)
    controls.update()

    const wheelOffset = new THREE.Vector3()
    const wheelSph = new THREE.Spherical()
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault()
      viewPresetRef.current.active = false
      viewPresetRef.current.resetOffset = false
      wheelOffset.copy(camera.position).sub(controls.target)
      wheelSph.setFromVector3(wheelOffset)
      if (ev.ctrlKey || ev.metaKey) {
        // Trackpad pinch-to-zoom or Ctrl/Cmd+scroll wheel
        const scale = Math.exp(ev.deltaY * 0.0085)
        wheelSph.radius = THREE.MathUtils.clamp(
          wheelSph.radius * scale,
          controls.minDistance,
          controls.maxDistance
        )
      } else {
        // Two-finger trackpad swipe -> smooth 360° orbit rotation
        wheelSph.theta += ev.deltaX * 0.0065
        wheelSph.phi = THREE.MathUtils.clamp(
          wheelSph.phi + ev.deltaY * 0.0055,
          0.14,
          Math.PI - 0.14
        )
      }
      wheelSph.makeSafe()
      wheelOffset.setFromSpherical(wheelSph)
      camera.position.copy(controls.target).add(wheelOffset)
      camera.lookAt(controls.target)
    }
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false })

    const onControlStart = () => {
      viewPresetRef.current.active = false
      viewPresetRef.current.resetOffset = false
    }
    controls.addEventListener("start", onControlStart)

    // Clean indirect fill preserving bright white shells while deepening shadow pockets slightly
    const hemiLight = new THREE.HemisphereLight(0xf8f9fc, 0x7a7f88, 0.19)
    scene.add(hemiLight)

    // Tighter shadow frustum & 2048 rear map for crisper contact shadows without dulling colors
    const keyLight = new THREE.DirectionalLight(0xfffefd, 2.20)
    keyLight.position.set(-2.06, 2.92, 2.52)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.camera.near = 1.2
    keyLight.shadow.camera.far = 6.8
    keyLight.shadow.camera.left = -0.86
    keyLight.shadow.camera.right = 0.86
    keyLight.shadow.camera.top = 0.94
    keyLight.shadow.camera.bottom = -0.94
    keyLight.shadow.normalBias = 0.0028
    keyLight.shadow.bias = -0.00014
    keyLight.shadow.radius = 2.5
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(0xf7f9fc, 0.44)
    fillLight.position.set(2.75, 0.62, 2.05)
    scene.add(fillLight)

    const rimLight = new THREE.DirectionalLight(0xffffff, 1.36)
    rimLight.position.set(1.28, 2.28, -2.88)
    rimLight.castShadow = true
    rimLight.shadow.mapSize.set(2048, 2048)
    rimLight.shadow.camera.near = 1.2
    rimLight.shadow.camera.far = 6.8
    rimLight.shadow.camera.left = -0.86
    rimLight.shadow.camera.right = 0.86
    rimLight.shadow.camera.top = 0.94
    rimLight.shadow.camera.bottom = -0.94
    rimLight.shadow.normalBias = 0.0028
    rimLight.shadow.bias = -0.00014
    rimLight.shadow.radius = 2.7
    scene.add(rimLight)

    // Grounded soft studio contact shadow visible beneath BOTH open & closed phone views
    const shadowCanvas = document.createElement("canvas")
    shadowCanvas.width = 256
    shadowCanvas.height = 256
    const sctx = shadowCanvas.getContext("2d")
    if (sctx) {
      const grad = sctx.createRadialGradient(128, 128, 10, 128, 128, 120)
      grad.addColorStop(0, "rgba(14,16,22,0.44)")
      grad.addColorStop(0.45, "rgba(14,16,22,0.19)")
      grad.addColorStop(1, "rgba(14,16,22,0)")
      sctx.fillStyle = grad
      sctx.fillRect(0, 0, 256, 256)
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas)
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 1.05),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.95 })
    )
    shadowPlane.renderOrder = -1
    shadowPlane.rotation.x = -Math.PI / 2
    shadowPlane.position.set(0, -1.05, 0)
    scene.add(shadowPlane)

    // Exact PointLight parented directly inside the top 5mm red LED die (Antenna_InternalLED)
    const ledPoint = new THREE.PointLight(0xff2620, 0.0, 0.24, 2)
    const ledUniform: LedUniformRef = { value: 0 }

    let rootObj: THREE.Object3D | null = null
    let basePhoneY = -0.02
    let phoneRestX = 0
    let phoneRestZ = 0
    let upperPivot: THREE.Object3D | null = null
    let ropeMesh: THREE.Mesh | null = null
    let ropeGeom: THREE.BufferGeometry | null = null
    let ropePosAttr: THREE.BufferAttribute | null = null
    let ropeInitialized = false
    const ROPE_N = 26
    const ROPE_SEG_LEN = 0.044
    const ROPE_TUBE_R = 0.0165
    const ROPE_COLL_R = 0.022
    const ROPE_TUBE_SEGS = 84
    const ROPE_RAD_SEGS = 12
    const EYELET_LOCAL = new THREE.Vector3(-0.194, -0.148, -0.043)
    // Softly drooping, Z-separated exit curve hugging the real rounded rim (never a flat 90° elbow!)
    const EXIT_A_LOCAL = new THREE.Vector3(-0.224, -0.168, -0.032)
    const EXIT_B_LOCAL = new THREE.Vector3(-0.224, -0.168, -0.054)
    const ropePos: THREE.Vector3[] = Array.from({ length: ROPE_N }, () => new THREE.Vector3())
    const ropePrev: THREE.Vector3[] = Array.from({ length: ROPE_N }, () => new THREE.Vector3())
    const ropeCurvePts: THREE.Vector3[] = Array.from({ length: ROPE_N }, () => new THREE.Vector3())
    const ropeSmoothTmp: THREE.Vector3[] = Array.from({ length: ROPE_N }, () => new THREE.Vector3())
    const ropeCurve = new THREE.CatmullRomCurve3(ropeCurvePts, true, "centripetal", 0.5)
    const ropeCenters: THREE.Vector3[] = Array.from({ length: ROPE_TUBE_SEGS }, () => new THREE.Vector3())
    const ropeCentersTmp: THREE.Vector3[] = Array.from({ length: ROPE_TUBE_SEGS }, () => new THREE.Vector3())
    const ropeTangents: THREE.Vector3[] = Array.from({ length: ROPE_TUBE_SEGS }, () => new THREE.Vector3())
    const rTmp = new THREE.Vector3()
    const rTmp2 = new THREE.Vector3()
    const rNormal = new THREE.Vector3(0, 0, 1)
    const rBinorm = new THREE.Vector3()
    const rInvRoot = new THREE.Matrix4()
    const rInvUpper = new THREE.Matrix4()
    const rEyeW = new THREE.Vector3()
    const rExitAW = new THREE.Vector3()
    const rExitBW = new THREE.Vector3()
    const rExitMidW = new THREE.Vector3()

    const pushOutBox = (
      p: THREE.Vector3,
      minX: number,
      maxX: number,
      minY: number,
      maxY: number,
      minZ: number,
      maxZ: number
    ) => {
      if (p.x > minX && p.x < maxX && p.y > minY && p.y < maxY && p.z > minZ && p.z < maxZ) {
        const dL = p.x - minX
        const dR = maxX - p.x
        const dB = p.y - minY
        const dT = maxY - p.y
        const dBack = p.z - minZ
        const dFront = maxZ - p.z
        const m = Math.min(dL, dR, dB, dT, dBack, dFront)
        if (m === dL) p.x = minX
        else if (m === dR) p.x = maxX
        else if (m === dB) p.y = minY
        else if (m === dT) p.y = maxY
        else if (m === dBack) p.z = minZ
        else p.z = maxZ
      }
    }

    // Tapered hull matching build_phone.py lower_hw / upper_hw so the cord wraps the real curved rim with zero boxy air gap or sharp elbow
    const phoneHalfWidthAtY = (y: number, zTop: number, zBot: number, wBase: number, wAmp: number) => {
      const zc = 0.5 * (zTop + zBot)
      const hz = Math.max(0.01, 0.5 * (zTop - zBot))
      const sy = THREE.MathUtils.clamp((y - zc) / hz, -1, 1)
      const tTop = 0.5 + 0.5 * Math.tanh(sy * 3.0)
      const exp = 2.38 + tTop * 2.15
      const sx = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(sy), exp)), 1 / exp)
      const t = THREE.MathUtils.clamp((-y - 0.02) / 0.80, 0, 1)
      return (wBase + wAmp * Math.sin(Math.min(1, t / 0.72) * Math.PI * 0.5)) * sx
    }

    // Single shared collision clamp so neither Verlet nodes (even the grabbed node!) nor smoothed tube chords ever enter the body or closed cover
    const collidePointWithPhone = (p: THREE.Vector3) => {
      if (!rootObj) return
      const r = ROPE_COLL_R
      rTmp2.copy(p).applyMatrix4(rInvRoot)
      if (rTmp2.y > -0.854 - r && rTmp2.y < -0.012 + r) {
        const hw = phoneHalfWidthAtY(rTmp2.y, -0.018, -0.842, 0.196, 0.041)
        pushOutBox(rTmp2, -hw - r, hw + r, -0.854 - r, -0.012 + r, -0.128 - r, 0.032 + r)
      }
      pushOutBox(rTmp2, -0.208 - r, 0.208 + r, -0.048 - r, 0.048 + r, -0.056 - r, 0.046 + r)
      pushOutBox(rTmp2, 0.188 - r, 0.296 + r, -0.545 - r, 0.108 + r, -0.104 - r, 0.012 + r)
      p.copy(rTmp2).applyMatrix4(rootObj.matrixWorld)
      if (upperPivot) {
        rTmp2.copy(p).applyMatrix4(rInvUpper)
        if (rTmp2.y > -0.848 - r && rTmp2.y < 0.034 + r) {
          const hwU = phoneHalfWidthAtY(rTmp2.y, -0.018, -0.838, 0.193, 0.0385)
          pushOutBox(rTmp2, -hwU - r, hwU + r, -0.848 - r, 0.034 + r, -0.016 - r, 0.082 + r)
        }
        p.copy(rTmp2).applyMatrix4(upperPivot.matrixWorld)
      }
      const minRopeY = shadowPlane.position.y + 0.02
      if (p.y < minRopeY) p.y = minRopeY
    }

    const updateRopeMesh = () => {
      if (!ropeGeom || !ropePosAttr) return
      for (let i = 0; i < ROPE_N; i++) ropeCurvePts[i].copy(ropePos[i])
      // 3-pass Laplacian smoothing on render-only curve points -> buttery soft nylon fabric, zero sharp kinks!
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < ROPE_N; i++) {
          if (i === 0) {
            ropeSmoothTmp[i].copy(ropeCurvePts[i])
          } else {
            const pL = ropeCurvePts[(i - 1 + ROPE_N) % ROPE_N]
            const pC = ropeCurvePts[i]
            const pR = ropeCurvePts[(i + 1) % ROPE_N]
            const w = i === 1 || i === ROPE_N - 1 ? 0.36 : 0.28
            ropeSmoothTmp[i].set(
              pC.x * (1 - w * 2) + (pL.x + pR.x) * w,
              pC.y * (1 - w * 2) + (pL.y + pR.y) * w,
              pC.z * (1 - w * 2) + (pL.z + pR.z) * w
            )
          }
        }
        for (let i = 0; i < ROPE_N; i++) ropeCurvePts[i].copy(ropeSmoothTmp[i])
      }
      for (let s = 0; s < ROPE_TUBE_SEGS; s++) {
        const u = s / ROPE_TUBE_SEGS
        ropeCurve.getPoint(u, ropeCenters[s])
        // Post-smoothing safety clamp against tapered hull outside the eyelet slot
        if (rootObj && s > 3 && s < ROPE_TUBE_SEGS - 3) {
          collidePointWithPhone(ropeCenters[s])
        }
      }
      // Final 2-pass curve polish after hull clamp so no shoulder corner can ever create a sharp fabric crease!
      for (let pass = 0; pass < 2; pass++) {
        for (let s = 0; s < ROPE_TUBE_SEGS; s++) {
          if (s === 0) {
            ropeCentersTmp[s].copy(ropeCenters[s])
          } else {
            const cL = ropeCenters[(s - 1 + ROPE_TUBE_SEGS) % ROPE_TUBE_SEGS]
            const cC = ropeCenters[s]
            const cR = ropeCenters[(s + 1) % ROPE_TUBE_SEGS]
            ropeCentersTmp[s].set(
              cC.x * 0.44 + (cL.x + cR.x) * 0.28,
              cC.y * 0.44 + (cL.y + cR.y) * 0.28,
              cC.z * 0.44 + (cL.z + cR.z) * 0.28
            )
          }
        }
        for (let s = 0; s < ROPE_TUBE_SEGS; s++) ropeCenters[s].copy(ropeCentersTmp[s])
      }
      for (let s = 0; s < ROPE_TUBE_SEGS; s++) {
        const prevC = ropeCenters[(s - 1 + ROPE_TUBE_SEGS) % ROPE_TUBE_SEGS]
        const nextC = ropeCenters[(s + 1) % ROPE_TUBE_SEGS]
        ropeTangents[s].subVectors(nextC, prevC)
        if (ropeTangents[s].lengthSq() > 1e-10) ropeTangents[s].normalize()
        else ropeTangents[s].set(0, -1, 0)
      }
      // Parallel-transport (Bishop) frame so the braided cord never twists flat vertically
      rNormal.set(0, 0, 1)
      if (Math.abs(rNormal.dot(ropeTangents[0])) > 0.9) rNormal.set(1, 0, 0)
      rNormal.addScaledVector(ropeTangents[0], -rNormal.dot(ropeTangents[0])).normalize()

      const arr = ropePosAttr.array as Float32Array
      let ptr = 0
      for (let s = 0; s <= ROPE_TUBE_SEGS; s++) {
        const idx = s % ROPE_TUBE_SEGS
        const c = ropeCenters[idx]
        const tan = ropeTangents[idx]
        if (s > 0) {
          rNormal.addScaledVector(tan, -rNormal.dot(tan))
          if (rNormal.lengthSq() > 1e-8) rNormal.normalize()
          else rNormal.set(0, 0, 1)
        }
        rBinorm.crossVectors(tan, rNormal).normalize()
        // Slight taper right inside the eyelet slot so root sits flush
        const nearPin = Math.min(idx, ROPE_TUBE_SEGS - idx)
        const rad = nearPin <= 1 ? ROPE_TUBE_R * 0.86 : ROPE_TUBE_R
        for (let r = 0; r <= ROPE_RAD_SEGS; r++) {
          const ang = (r / ROPE_RAD_SEGS) * Math.PI * 2
          const ca = Math.cos(ang) * rad
          const sa = Math.sin(ang) * rad
          arr[ptr++] = c.x + rNormal.x * ca + rBinorm.x * sa
          arr[ptr++] = c.y + rNormal.y * ca + rBinorm.y * sa
          arr[ptr++] = c.z + rNormal.z * ca + rBinorm.z * sa
        }
      }
      ropePosAttr.needsUpdate = true
      ropeGeom.computeVertexNormals()
      ropeGeom.computeBoundingSphere()
    }

    const createDynamicRope = (origMap: THREE.Texture | null, origNormal: THREE.Texture | null) => {
      if (origMap) {
        origMap.wrapS = THREE.RepeatWrapping
        origMap.wrapT = THREE.RepeatWrapping
      }
      if (origNormal) {
        origNormal.wrapS = THREE.RepeatWrapping
        origNormal.wrapT = THREE.RepeatWrapping
      }
      const vertCount = (ROPE_TUBE_SEGS + 1) * (ROPE_RAD_SEGS + 1)
      const positions = new Float32Array(vertCount * 3)
      const uvs = new Float32Array(vertCount * 2)
      let up = 0
      for (let s = 0; s <= ROPE_TUBE_SEGS; s++) {
        const u = (s / ROPE_TUBE_SEGS) * 7.5
        for (let r = 0; r <= ROPE_RAD_SEGS; r++) {
          uvs[up++] = (r / ROPE_RAD_SEGS) * 1.4
          uvs[up++] = u
        }
      }
      const indices: number[] = []
      const stride = ROPE_RAD_SEGS + 1
      for (let s = 0; s < ROPE_TUBE_SEGS; s++) {
        for (let r = 0; r < ROPE_RAD_SEGS; r++) {
          const a = s * stride + r
          const b = (s + 1) * stride + r
          const c = (s + 1) * stride + (r + 1)
          const d = s * stride + (r + 1)
          indices.push(a, d, b, b, d, c)
        }
      }
      ropeGeom = new THREE.BufferGeometry()
      ropePosAttr = new THREE.BufferAttribute(positions, 3)
      ropeGeom.setAttribute("position", ropePosAttr)
      ropeGeom.setAttribute("uv", new THREE.BufferAttribute(uvs, 2))
      ropeGeom.setIndex(indices)

      const ropeMat = new THREE.MeshPhysicalMaterial({
        map: origMap,
        color: new THREE.Color(0xffffff),
        normalMap: origNormal,
        normalScale: new THREE.Vector2(2.15, 2.15),
        roughness: 0.68,
        metalness: 0.0,
        sheen: 0.72,
        sheenRoughness: 0.44,
        sheenColor: new THREE.Color(0xffb4da),
      })
      ropeMat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          // Rich saturated bubblegum-pink braid (keeps crisp weave grooves without fading or turning maroon)
          vec3 baseB = max(diffuseColor.rgb, vec3(0.0001));
          vec3 richPink = pow(baseB, vec3(0.90)) * vec3(1.24, 0.96, 1.12);
          diffuseColor.rgb = clamp(mix(baseB, richPink, 0.85), 0.0, 1.0);`
        )
      }
      ropeMat.customProgramCacheKey = () => "lanyard-bubblegum-pink-v3"
      ropeMesh = new THREE.Mesh(ropeGeom, ropeMat)
      ropeMesh.name = "Live_Verlet_Lanyard"
      ropeMesh.castShadow = true
      ropeMesh.receiveShadow = true
      ropeMesh.frustumCulled = false
      scene.add(ropeMesh)
    }

    const seedRopeLoop = () => {
      if (!rootObj) return
      rootObj.updateMatrixWorld(true)
      rEyeW.copy(EYELET_LOCAL).applyMatrix4(rootObj.matrixWorld)
      for (let i = 0; i < ROPE_N; i++) {
        const s = i / ROPE_N // 0 -> 1 around closed loop
        const theta = s * Math.PI * 2
        // Natural hanging teardrop loop extending straight outside the left rim (-X)
        const lx = -0.194 - Math.sin(theta * 0.5) * 0.145 + Math.sin(theta) * 0.032
        const ly = -0.148 - Math.pow(Math.sin(theta * 0.5), 1.15) * 0.50
        const lz = -0.043 + Math.sin(theta) * 0.018
        ropePos[i].set(lx, ly, lz).applyMatrix4(rootObj.matrixWorld)
        ropePrev[i].copy(ropePos[i])
      }
      ropePos[0].copy(rEyeW)
      ropePrev[0].copy(rEyeW)
      ropeInitialized = true
      updateRopeMesh()
    }
    let ledMat: THREE.MeshPhysicalMaterial | null = null
    let ledDieMat: THREE.MeshStandardMaterial | null = null
    let domeMat: THREE.MeshPhysicalMaterial | null = null
    let domeMesh: THREE.Object3D | null = null
    let domeBasePos = new THREE.Vector3()
    let capOffProg = 0
    let capVel = 0
    const internalTubeParts: THREE.Object3D[] = []
    let batteryDoor: THREE.Object3D | null = null
    let doorBasePos = new THREE.Vector3()
    let doorOpenProg = 0
    let doorVel = 0

    const cellMeshes: Array<{
      obj: THREE.Object3D
      idx: number
      basePos: THREE.Vector3
      baseQuat: THREE.Quaternion
      pos: THREE.Vector3
      hangPos: THREE.Vector3
      hoverPhase: number
    }> = []
    const cellHitLookup = new Map<THREE.Object3D, number>()

    let currentLidAngle = CLOSED_LID_ANGLE
    let lidVel = 0

    const interactiveKeys: Array<{
      obj: THREE.Object3D
      keyName: string
      baseZ: number
      press: number
      vel: number
    }> = []
    const keyLookup = new Map<THREE.Object3D, number>()
    const lidHitMeshes: THREE.Object3D[] = []
    const doorHitMeshes: THREE.Object3D[] = []
    const capHitMeshes: THREE.Object3D[] = []

    const loader = new GLTFLoader()
    let disposed = false

    loader.load(
      "/models/toy-flip-phone.glb?v=32",
      (gltf) => {
        if (disposed) return
        const phone = gltf.scene
        rootObj = phone

        const box = new THREE.Box3().setFromObject(phone)
        const center = box.getCenter(new THREE.Vector3())
        phoneRestX = -center.x
        basePhoneY = -center.y - 0.02
        phoneRestZ = -center.z
        phone.position.set(phoneRestX, basePhoneY, phoneRestZ)
        scene.add(phone)

        phone.traverse((child) => {
          if (child.name === "UpperLid_Pivot") {
            upperPivot = child
            currentLidAngle = CLOSED_LID_ANGLE
            child.quaternion.setFromAxisAngle(HINGE_AXIS_X, CLOSED_LID_ANGLE)
          }
          if (child.name === "Lower_BatteryDoor") {
            batteryDoor = child
            doorBasePos.copy(child.position)
            doorHitMeshes.push(child)
            child.traverse((sub) => doorHitMeshes.push(sub))
          }
          if (
            child.name === "Lower_BatLatchRim" ||
            child.name === "Lower_BatteryLatchFloor" ||
            child.name === "Lower_LatchScrewBoss" ||
            child.name === "Lower_BatBezelMain" ||
            child.name.startsWith("Lower_PocketUBridgeGuide_")
          ) {
            doorHitMeshes.push(child)
            child.traverse((sub) => doorHitMeshes.push(sub))
          }
          if (child.name === "Cell_1" || child.name === "Cell_2" || child.name === "Cell_3") {
            const idx = Number(child.name.split("_")[1]) - 1
            cellMeshes.push({
              obj: child,
              idx,
              basePos: child.position.clone(),
              baseQuat: child.quaternion.clone(),
              pos: child.position.clone(),
              // Neatly hover removed cells in a horizontal row just above the open battery cap so they are always visible & clickable
              hangPos: new THREE.Vector3((idx - 1) * 0.112, 0.088, -0.265),
              hoverPhase: idx * 0.9,
            })
            cellHitLookup.set(child, idx)
            child.traverse((sub) => cellHitLookup.set(sub, idx))
          }
          if (child.name.startsWith("Key_") && (child as THREE.Mesh).isMesh) {
            const idx = interactiveKeys.length
            interactiveKeys.push({
              obj: child,
              keyName: child.name,
              baseZ: child.position.z,
              press: 0,
              vel: 0,
            })
            keyLookup.set(child, idx)
            child.traverse((sub) => keyLookup.set(sub, idx))
          }
          if (
            child.name.startsWith("Upper_") ||
            child.name === "Screen_InnerDecal" ||
            child.name === "Cover_OuterDecal"
          ) {
            lidHitMeshes.push(child)
          }

          if (!(child as THREE.Mesh).isMesh) return
          const mesh = child as THREE.Mesh
          const orig = mesh.material as THREE.MeshStandardMaterial
          if (!orig) return
          const mname = orig.name || ""

          const isClearAntenna =
            mname === "MAT_ClearAntenna" || mesh.name === "Antenna_ClearRibbedDome"
          const isLedBulb = mname === "MAT_AntennaLED" || mesh.name === "Antenna_InternalLED"
          mesh.castShadow = !isClearAntenna && !isLedBulb
          mesh.receiveShadow = !isClearAntenna && !isLedBulb

          if (mesh.name === "Lanyard_Cord") {
            // Hide rigid exported cord & replace with live flexible Verlet braid reusing its exact nylon textures
            mesh.visible = false
            createDynamicRope(orig.map || null, orig.normalMap || null)
          } else if (isClearAntenna) {
            // Frosted translucent milky-white ribbed polycarbonate with chunky double-walled refraction rims:
            // bright inner wall thickness band on every horizontal rib at rest; glows cherry-red on press/audio.
            domeMesh = mesh
            domeBasePos.copy(mesh.position)
            mesh.renderOrder = 2
            capHitMeshes.push(mesh)
            domeMat = new THREE.MeshPhysicalMaterial({
              color: new THREE.Color(0xf6f8fb),
              emissive: new THREE.Color(0xff1a2b),
              emissiveIntensity: 0.0,
              transparent: true,
              opacity: 0.72,
              depthWrite: false,
              roughness: 0.12,
              metalness: 0.0,
              ior: 1.56,
              clearcoat: 1.0,
              clearcoatRoughness: 0.018,
              envMapIntensity: 1.52,
            })
            domeMat.onBeforeCompile = (shader) => {
              shader.vertexShader = shader.vertexShader
                .replace(
                  "#include <common>",
                  `#include <common>
                  varying vec3 vDomePos;`
                )
                .replace(
                  "#include <begin_vertex>",
                  `#include <begin_vertex>
                  vDomePos = position;`
                )
              shader.fragmentShader = shader.fragmentShader
                .replace(
                  "#include <common>",
                  `#include <common>
                  varying vec3 vDomePos;`
                )
                .replace(
                  "#include <color_fragment>",
                  `#include <color_fragment>
                  vec3 dNrm = normalize(vNormal);
                  vec3 dView = normalize(vViewPosition);
                  float dEdge = 1.0 - clamp(abs(dot(dNrm, dView)), 0.0, 1.0);
                  // Thick molded polycarbonate outer/inner refraction rim (makes ridges look chunky, not thin film!)
                  float thickWallRim = smoothstep(0.42, 0.88, dEdge);
                  float innerWallBand = exp(-pow((dEdge - 0.62) / 0.11, 2.0));
                  float ribMask = 1.0 - smoothstep(0.018, 0.042, vDomePos.y);
                  float ribStripe = 0.5 + 0.5 * cos((vDomePos.y + 0.047) * 349.0);
                  float ribCrest = smoothstep(0.62, 0.98, ribStripe);
                  float grooveShade = mix(0.76, 1.04, ribStripe);
                  diffuseColor.rgb *= mix(1.0, grooveShade, ribMask * 0.85);
                  // Crisp icy double-wall light band across each rib crest + outer dome edge
                  vec3 wallHighlight = vec3(0.99, 0.995, 1.0);
                  diffuseColor.rgb = mix(diffuseColor.rgb, wallHighlight, clamp(innerWallBand * 0.42 + ribCrest * ribMask * 0.34, 0.0, 0.65));
                  diffuseColor.a = clamp(mix(0.60, 0.92, thickWallRim * 0.85 + ribCrest * ribMask * 0.28), 0.56, 0.94);`
                )
                .replace(
                  "#include <emissivemap_fragment>",
                  `#include <emissivemap_fragment>
                  vec3 dn = normalize(vNormal);
                  vec3 dv = normalize(vViewPosition);
                  vec3 capLedCenter = vec3(0.240, 0.036, -0.048);
                  float dTip = length(vDomePos - capLedCenter);
                  float hotspot = exp(-dTip * dTip * 520.0);
                  float coreFactor = pow(clamp(abs(dot(dn, dv)), 0.0, 1.0), 1.6);
                  totalEmissiveRadiance *= hotspot * mix(0.35, 1.35, coreFactor);`
                )
            }
            domeMat.customProgramCacheKey = () => "antenna-frosted-cap-glow-v5"
            mesh.material = domeMat
          } else if (isLedBulb) {
            // Realistic satin-diffused translucent coral-red 5mm LED diode (lets internal silver anvil cup & gold bond wire show!)
            ledMat = new THREE.MeshPhysicalMaterial({
              color: new THREE.Color(0xe05558),
              emissive: new THREE.Color(0xff1e16),
              emissiveIntensity: 0.0,
              transparent: true,
              opacity: 0.50,
              depthWrite: false,
              roughness: 0.24,
              metalness: 0.0,
              clearcoat: 0.62,
              clearcoatRoughness: 0.12,
            })
            ledMat.onBeforeCompile = (shader) => {
              shader.vertexShader = shader.vertexShader
                .replace(
                  "#include <common>",
                  `#include <common>
                  varying vec3 vLedLocPos;`
                )
                .replace(
                  "#include <begin_vertex>",
                  `#include <begin_vertex>
                  vLedLocPos = position;`
                )
              shader.fragmentShader = shader.fragmentShader
                .replace(
                  "#include <common>",
                  `#include <common>
                  varying vec3 vLedLocPos;`
                )
                .replace(
                  "#include <color_fragment>",
                  `#include <color_fragment>
                  vec3 ln = normalize(vNormal);
                  vec3 lv = normalize(vViewPosition);
                  float lFacing = clamp(abs(dot(ln, lv)), 0.0, 1.0);
                  vec3 rimTint = vec3(0.96, 0.72, 0.72);
                  diffuseColor.rgb = mix(rimTint, diffuseColor.rgb, pow(lFacing, 0.65));
                  diffuseColor.a = mix(0.34, 0.58, pow(lFacing, 0.85));`
                )
                .replace(
                  "#include <emissivemap_fragment>",
                  `#include <emissivemap_fragment>
                  // Real 5mm LED optics: bright incandescent die core & focused upper dome lens!
                  vec3 lnE = normalize(vNormal);
                  vec3 lvE = normalize(vViewPosition);
                  float facingE = pow(clamp(abs(dot(lnE, lvE)), 0.0, 1.0), 1.25);
                  float tipLens = smoothstep(-0.005, 0.048, vLedLocPos.y);
                  vec3 hotCore = vec3(1.0, 0.36, 0.18);
                  totalEmissiveRadiance = mix(totalEmissiveRadiance * 0.45, totalEmissiveRadiance * 1.45 + hotCore * (totalEmissiveRadiance.r * 0.28), clamp(facingE * 0.72 + tipLens * 0.48, 0.0, 1.0));`
                )
            }
            ledMat.customProgramCacheKey = () => "led-5mm-translucent-v3"
            mesh.material = ledMat
            mesh.visible = true
            mesh.renderOrder = 1
            internalTubeParts.push(mesh)
            capHitMeshes.push(mesh)
            mesh.geometry.computeBoundingBox()
            const bulbCenter = new THREE.Vector3()
            if (mesh.geometry.boundingBox) {
              mesh.geometry.boundingBox.getCenter(bulbCenter)
            } else {
              bulbCenter.set(0.240, 0.026, -0.048)
            }
            mesh.add(ledPoint)
            ledPoint.position.copy(bulbCenter)
          } else if (
            mesh.name === "Antenna_ReflectorRing" ||
            mesh.name.startsWith("Antenna_LEDWire_") ||
            mesh.name === "Antenna_LED_CathodeFlag" ||
            mesh.name === "Antenna_LED_ReflectorCup" ||
            mesh.name === "Antenna_LED_AnodePost"
          ) {
            mesh.material = new THREE.MeshStandardMaterial({
              color: new THREE.Color(0xf2f4f8),
              metalness: 0.96,
              roughness: 0.14,
              envMapIntensity: 1.65,
            })
            mesh.visible = true
            mesh.renderOrder = 0
            internalTubeParts.push(mesh)
          } else if (mesh.name === "Antenna_LED_BondWire") {
            mesh.material = new THREE.MeshStandardMaterial({
              color: new THREE.Color(0xf7c948),
              metalness: 0.98,
              roughness: 0.14,
              envMapIntensity: 1.75,
            })
            mesh.visible = true
            mesh.renderOrder = 0
            internalTubeParts.push(mesh)
          } else if (mesh.name === "Antenna_LED_Die") {
            ledDieMat = new THREE.MeshStandardMaterial({
              color: new THREE.Color(0xc92228),
              emissive: new THREE.Color(0xff2b1c),
              emissiveIntensity: 0.0,
              roughness: 0.22,
              metalness: 0.2,
            })
            mesh.material = ledDieMat
            mesh.visible = true
            mesh.renderOrder = 0
            internalTubeParts.push(mesh)
          } else if (
            mname === "MAT_BackRegulatory" ||
            mesh.name === "Lower_BackRegulatoryDecal" ||
            mname === "MAT_BatteryDiagram" ||
            mesh.name === "Lower_BatteryFloorDiagram"
          ) {
            if (orig.map) {
              orig.map.colorSpace = THREE.SRGBColorSpace
              orig.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
            }
            if (orig.normalMap) {
              orig.normalMap.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
            }
            const isReg = mname === "MAT_BackRegulatory" || mesh.name === "Lower_BackRegulatoryDecal"
            mesh.material = new THREE.MeshPhysicalMaterial({
              map: orig.map || null,
              normalMap: orig.normalMap || null,
              normalScale: new THREE.Vector2(isReg ? 0.58 : 0.62, isReg ? 0.58 : 0.62),
              color: new THREE.Color(0xffffff),
              transparent: true,
              alphaTest: 0.015,
              depthWrite: false,
              roughness: isReg ? 0.34 : 0.44,
              metalness: 0.0,
              clearcoat: isReg ? 0.38 : 0.08,
              clearcoatRoughness: 0.14,
              polygonOffset: true,
              polygonOffsetFactor: -2,
              polygonOffsetUnits: -3,
            })
            mesh.castShadow = false
            mesh.receiveShadow = true
            mesh.renderOrder = 1
          } else if (mname === "MAT_SpeakerMesh" || mesh.name === "Lower_SpeakerMeshDisc") {
            if (orig.map) {
              orig.map.colorSpace = THREE.SRGBColorSpace
              orig.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
            }
            if (orig.normalMap) {
              orig.normalMap.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
            }
            mesh.material = new THREE.MeshStandardMaterial({
              map: orig.map || null,
              normalMap: orig.normalMap || null,
              normalScale: new THREE.Vector2(0.92, 0.92),
              color: new THREE.Color(0xffffff),
              roughness: 0.38,
              metalness: 0.36,
              envMapIntensity: 1.48,
            })
            mesh.castShadow = false
            mesh.receiveShadow = false
          } else if (mesh.name === "Upper_OuterStickerBed" || mesh.name === "Upper_InnerStickerBed") {
            mesh.material = new THREE.MeshStandardMaterial({
              color: new THREE.Color(0xe6e7eb),
              roughness: 0.62,
              metalness: 0.0,
            })
            mesh.castShadow = false
            mesh.receiveShadow = true
            mesh.visible = true
          } else if (mname === "MAT_LR44Cell" || mesh.name.startsWith("Cell_")) {
            if (orig.map) {
              orig.map.colorSpace = THREE.SRGBColorSpace
              orig.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
            }
            if (orig.normalMap) {
              orig.normalMap.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
            }
            mesh.material = new THREE.MeshPhysicalMaterial({
              map: orig.map || null,
              normalMap: orig.normalMap || null,
              normalScale: new THREE.Vector2(0.36, 0.36),
              color: new THREE.Color(0xffffff),
              metalness: 0.94,
              roughness: 0.14,
              clearcoat: 0.44,
              clearcoatRoughness: 0.08,
              envMapIntensity: 1.56,
            })
          } else if (mname === "MAT_ChromeMetal") {
            mesh.material = new THREE.MeshStandardMaterial({
              color: new THREE.Color(0xf7f9fc),
              metalness: 0.94,
              roughness: 0.13,
              envMapIntensity: 1.56,
            })
          } else if (
            mname === "MAT_InnerSticker" ||
            mname === "MAT_OuterSticker" ||
            mesh.name === "Screen_InnerDecal" ||
            mesh.name === "Cover_OuterDecal"
          ) {
            if (orig.map) {
              orig.map.colorSpace = THREE.SRGBColorSpace
              orig.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
            }
            const isInnerSticker =
              mname === "MAT_InnerSticker" || mesh.name === "Screen_InnerDecal"
            const foilMaskTex = !isInnerSticker ? orig.metalnessMap || null : null
            if (foilMaskTex) {
              foilMaskTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
            }
            const sm = new THREE.MeshPhysicalMaterial({
              map: orig.map || null,
              color: new THREE.Color(0xfcfafb),
              roughness: isInnerSticker ? 0.28 : 0.46,
              metalness: 0.0,
              clearcoat: isInnerSticker ? 0.20 : 1.0,
              clearcoatRoughness: isInnerSticker ? 0.22 : 0.045,
              iridescence: isInnerSticker ? 0.0 : 0.78,
              iridescenceIOR: 1.48,
              iridescenceThicknessRange: [260, 440],
              envMapIntensity: isInnerSticker ? 0.56 : 1.25,
            })
            if (isInnerSticker) {
              // Subtle pillow-lens edge bevel only — matte-satin print with gentle natural shine
              sm.onBeforeCompile = (shader) => {
                shader.vertexShader = shader.vertexShader
                  .replace(
                    "#include <common>",
                    `#include <common>
                    varying vec2 vStkUv;`
                  )
                  .replace(
                    "#include <begin_vertex>",
                    `#include <begin_vertex>
                    vStkUv = uv;`
                  )
                shader.fragmentShader = shader.fragmentShader
                  .replace(
                    "#include <common>",
                    `#include <common>
                    varying vec2 vStkUv;`
                  )
                  .replace(
                    "#include <color_fragment>",
                    `#include <color_fragment>
                    vec2 sq = abs((vStkUv - vec2(0.5)) * 2.0);
                    float sd = pow(pow(sq.x, 3.6) + pow(sq.y, 3.6), 1.0 / 3.6);
                    float edgeBevel = smoothstep(0.76, 1.02, sd) * 0.125;
                    diffuseColor.rgb *= vec3(1.0 - edgeBevel);`
                  )
              }
              sm.customProgramCacheKey = () => "screen-inner-pillow-v4"
            } else if (foilMaskTex) {
              // Realistic raised puffy glitter-foil sticker (strict BLUE-channel mask, ZERO fake emissive light!):
              // - Base vinyl print stays calm matte-satin (clearcoat=0, iridescence=0, low indirect specular).
              // - Masked layer ("Cute Girl", dress/straps, choker, lips, earrings) sits visibly raised
              //   with a crisp die-cut shadow + rounded epoxy bevel, fine round metallic glitter-ink specks
              //   embedded in its surface pigment, and high-gloss iridescent coating catching the studio
              //   environment & directional lights from EVERY normal viewing angle.
              sm.onBeforeCompile = (shader) => {
                shader.uniforms.uFoilMask = { value: foilMaskTex }
                shader.vertexShader = shader.vertexShader
                  .replace(
                    "#include <common>",
                    `#include <common>
                    varying vec2 vFoilUv;`
                  )
                  .replace(
                    "#include <begin_vertex>",
                    `#include <begin_vertex>
                    vFoilUv = uv;`
                  )
                shader.fragmentShader = shader.fragmentShader
                  .replace(
                    "#include <common>",
                    `#include <common>
                    uniform sampler2D uFoilMask;
                    varying vec2 vFoilUv;
                    float foilMaskSample(vec2 uvCoord) {
                      return smoothstep(0.22, 0.70, texture2D(uFoilMask, uvCoord).b);
                    }
                    float glitterHash(vec2 p) {
                      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
                    }
                    // Anti-aliased round micro-glitter flake pattern (zero square blocks!)
                    vec3 glitterLayer(vec2 uvCoord, vec2 grid, float threshold, float seedShift) {
                      vec2 gUv = uvCoord * grid;
                      vec2 gCell = floor(gUv);
                      vec2 jitter = vec2(glitterHash(gCell + seedShift + 2.1), glitterHash(gCell + seedShift + 9.4)) - 0.5;
                      vec2 gLocal = fract(gUv) - vec2(0.5) - jitter * 0.36;
                      float keep = step(threshold, glitterHash(gCell + seedShift + 17.3));
                      float rnd = glitterHash(gCell + seedShift + 4.7);
                      float rSize = mix(0.18, 0.31, rnd);
                      float dotMask = (1.0 - smoothstep(rSize * 0.48, rSize, length(gLocal))) * keep;
                      return vec3(dotMask, rnd, glitterHash(gCell + seedShift + 29.1));
                    }
                    vec3 glitterFlake(vec2 uvCoord) {
                      return glitterLayer(uvCoord, vec2(205.0, 274.0), 0.60, 0.0);
                    }
                    float microGlintPeak(vec3 refl, vec3 lDir, float expPow) {
                      return pow(max(dot(refl, lDir), 0.0), expPow);
                    }`
                  )
                  .replace(
                    "#include <color_fragment>",
                    `#include <color_fragment>
                    float fBase = foilMaskSample(vFoilUv);
                    // Crisp die-cut raised-sticker drop shadow + top-left inner bevel rim
                    float fSh = foilMaskSample(vFoilUv + vec2(-0.0028, 0.0036));
                    float layerShadow = clamp(fSh - fBase, 0.0, 1.0) * 0.42;
                    float fHi = foilMaskSample(vFoilUv + vec2(0.0022, -0.0026));
                    float rimHi = clamp(fBase - fHi, 0.0, 1.0) * 0.24;
                    diffuseColor.rgb *= (1.0 - layerShadow);
                    // Physical glitter-ink pigment (lit by scene lights — NOT glowing emissive!)
                    vec3 gF = glitterFlake(vFoilUv);
                    vec3 flakeTint = mix(vec3(1.0, 0.90, 0.96), vec3(0.95, 0.97, 1.0), gF.y);
                    vec3 liftedBase = diffuseColor.rgb * 1.14 + vec3(0.045, 0.032, 0.052) + rimHi;
                    liftedBase = mix(liftedBase, mix(liftedBase, flakeTint, 0.72), gF.x * 0.78);
                    diffuseColor.rgb = mix(diffuseColor.rgb, liftedBase, fBase);`
                  )
                  .replace(
                    "#include <normal_fragment_maps>",
                    `#include <normal_fragment_maps>
                    {
                      float fmN = foilMaskSample(vFoilUv);
                      vec2 texStep = vec2(0.0018, 0.0013);
                      float gx = foilMaskSample(vFoilUv + vec2(texStep.x, 0.0)) - foilMaskSample(vFoilUv - vec2(texStep.x, 0.0));
                      float gy = foilMaskSample(vFoilUv + vec2(0.0, texStep.y)) - foilMaskSample(vFoilUv - vec2(0.0, texStep.y));
                      vec3 dp1 = dFdx(-vViewPosition);
                      vec3 dp2 = dFdy(-vViewPosition);
                      vec2 duv1 = dFdx(vFoilUv);
                      vec2 duv2 = dFdy(vFoilUv);
                      vec3 dp2perp = cross(dp2, normal);
                      vec3 dp1perp = cross(normal, dp1);
                      vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
                      vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
                      float invmax = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-8));
                      T *= invmax;
                      B *= invmax;
                      // Smooth raised rounded-edge epoxy bevel
                      vec3 foilN = normalize(normal - (T * gx + B * gy) * 2.35);
                      if (fmN > 0.15) {
                        vec3 gN = glitterFlake(vFoilUv);
                        if (gN.x > 0.05) {
                          float ang = gN.y * 6.2831;
                          float tilt = (0.18 + 0.28 * gN.z) * gN.x * fmN;
                          foilN = normalize(foilN + (T * cos(ang) + B * sin(ang)) * tilt);
                        }
                      }
                      normal = foilN;
                    }`
                  )
                  .replace(
                    "#include <roughnessmap_fragment>",
                    `#include <roughnessmap_fragment>
                    float fMaskR = foilMaskSample(vFoilUv);
                    float gDotR = glitterFlake(vFoilUv).x;
                    float foilRough = mix(0.11, 0.048, gDotR);
                    roughnessFactor = mix(roughnessFactor, foilRough, fMaskR);`
                  )
                  .replace(
                    "#include <metalnessmap_fragment>",
                    `#include <metalnessmap_fragment>
                    float fMaskM = foilMaskSample(vFoilUv);
                    float gDotM = glitterFlake(vFoilUv).x;
                    metalnessFactor = mix(metalnessFactor, mix(0.18, 0.44, gDotM), fMaskM);`
                  )
                  .replace(
                    "#include <lights_physical_fragment>",
                    `#include <lights_physical_fragment>
                    float fMaskPhys = foilMaskSample(vFoilUv);
                    #ifdef USE_CLEARCOAT
                      material.clearcoat = mix(0.0, 1.0, fMaskPhys);
                      material.clearcoatRoughness = mix(0.32, 0.045, fMaskPhys);
                    #endif
                    #ifdef USE_IRIDESCENCE
                      material.iridescence = mix(0.0, 0.80, fMaskPhys);
                    #endif`
                  )
                  .replace(
                    "vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;",
                    `float fMaskSpec = foilMaskSample(vFoilUv);
                    reflectedLight.indirectSpecular *= mix(0.24, 1.65, fMaskSpec);
                    #ifdef USE_CLEARCOAT
                      clearcoatSpecularIndirect *= mix(0.0, 1.75, fMaskSpec);
                    #endif
                    vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
                    // Real-world multi-angle glitter micro-mirror reflection (scaled strictly by scene lighting!):
                    // Hundreds of randomly tilted round flakes catch surrounding studio directions so even a
                    // tiny 1-2 deg phone tilt flips fresh silver/blush-pearl glints on and off naturally.
                    if (fMaskSpec > 0.02) {
                      vec3 fvG = normalize(vViewPosition);
                      vec3 refUp = abs(normal.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                      vec3 gT = normalize(cross(refUp, normal));
                      vec3 gB = cross(normal, gT);
                      float litScale = clamp(dot(totalDiffuse, vec3(0.333)) * 2.4, 0.22, 1.15);
                      vec3 L1 = normalize(vec3(-0.46, 0.56, 0.69));
                      vec3 L2 = normalize(vec3( 0.56, 0.30, 0.77));
                      vec3 L3 = normalize(vec3( 0.00, 0.70, 0.71));
                      vec3 L4 = normalize(vec3(-0.28, -0.42, 0.86));
                      // Subtle broad angle-sensitive pearl foil sheen across the masked layer itself
                      vec3 rBase = reflect(-fvG, normal);
                      float foilSheen = (microGlintPeak(rBase, L1, 5.0) * 0.45 + microGlintPeak(rBase, L2, 5.0) * 0.35 + microGlintPeak(rBase, L3, 4.5) * 0.40) * 0.16;
                      vec3 pearlBaseCol = mix(vec3(1.0, 0.86, 0.94), vec3(0.95, 0.98, 1.0), 0.5 + 0.5 * rBase.x);
                      totalSpecular += pearlBaseCol * foilSheen * litScale * fMaskSpec;
                      // Dual round micro-glitter flake layers (sensitive to minimal 1-2 deg motion!)
                      vec3 g1 = glitterLayer(vFoilUv, vec2(205.0, 274.0), 0.58, 0.0);
                      vec3 g2 = glitterLayer(vFoilUv, vec2(320.0, 428.0), 0.52, 43.7);
                      float glintSum = 0.0;
                      float glintHue = 0.5;
                      if (g1.x > 0.04) {
                        float a1 = g1.y * 6.2831;
                        float t1 = 0.24 + 0.48 * g1.z;
                        vec3 fn1 = normalize(normal + (gT * cos(a1) + gB * sin(a1)) * t1);
                        vec3 r1 = reflect(-fvG, fn1);
                        float s1 = max(max(microGlintPeak(r1, L1, 32.0), microGlintPeak(r1, L2, 32.0)), max(microGlintPeak(r1, L3, 30.0), microGlintPeak(r1, L4, 30.0)));
                        glintSum += g1.x * (0.10 + s1 * 1.15);
                        glintHue = g1.y;
                      }
                      if (g2.x > 0.04) {
                        float a2 = g2.y * 6.2831;
                        float t2 = 0.20 + 0.55 * g2.z;
                        vec3 fn2 = normalize(normal + (gT * cos(a2) + gB * sin(a2)) * t2);
                        vec3 r2 = reflect(-fvG, fn2);
                        float s2 = max(max(microGlintPeak(r2, L1, 38.0), microGlintPeak(r2, L2, 38.0)), max(microGlintPeak(r2, L3, 36.0), microGlintPeak(r2, L4, 36.0)));
                        glintSum += g2.x * (0.08 + s2 * 1.35);
                        glintHue = mix(glintHue, g2.z, 0.5);
                      }
                      vec3 glintCol = mix(vec3(1.0, 0.88, 0.95), vec3(0.96, 0.99, 1.0), glintHue);
                      totalSpecular += glintCol * glintSum * litScale * fMaskSpec;
                    }`
                  )
              }
              sm.customProgramCacheKey = () => "outer-sticker-puffy-glitter-v7"
            }
            mesh.material = sm
          } else if (mname === "MAT_ToyHotPinkABS") {
            const pm = new THREE.MeshPhysicalMaterial({
              color: new THREE.Color(0xf2479c),
              normalMap: microNormalTex,
              normalScale: new THREE.Vector2(0.038, 0.038),
              roughness: 0.122,
              metalness: 0.0,
              clearcoat: 0.98,
              clearcoatRoughness: 0.04,
              ior: 1.52,
              envMapIntensity: 0.96,
            })
            applyToyAbsShader(pm, {
              cacheKey: "toy-pink-abs-v9",
              tintHex: 0xff80c2,
              sssStrength: 0.068,
            })
            mesh.material = pm
          } else if (mname === "MAT_BatteryTrayWhite") {
            mesh.material = new THREE.MeshStandardMaterial({
              color: new THREE.Color(0xe7e9ed),
              roughness: 0.42,
              metalness: 0.0,
            })
          } else if (mname === "MAT_ToyWhiteABS") {
            const isLowerInner = mesh.name === "Lower_WhiteInnerShell"
            const isUpperInner = mesh.name === "Upper_WhiteInnerShell"
            const isFairing = mesh.name === "Lower_AntennaFairing"
            const wm = new THREE.MeshPhysicalMaterial({
              color: new THREE.Color(0xf8f9fb),
              normalMap: microNormalTex,
              normalScale: new THREE.Vector2(0.030, 0.030),
              roughness: 0.165,
              metalness: 0.0,
              clearcoat: 0.88,
              clearcoatRoughness: 0.06,
              ior: 1.52,
              envMapIntensity: 0.98,
            })
            const cMode = isLowerInner ? "tray_floor" : isUpperInner ? "upper_inner" : "none"
            applyToyAbsShader(wm, {
              cacheKey: `toy-white-v14-${cMode}-${isFairing ? "f" : "s"}`,
              tintHex: 0xffffff,
              sssStrength: 0.012,
              cavityMode: cMode,
              ledUniform,
              antennaCollarGlow: isFairing ? 0.06 : 0.0,
            })
            mesh.material = wm
          } else if (mname === "MAT_SoftShadowRecess") {
            mesh.material = new THREE.MeshStandardMaterial({
              color: new THREE.Color(0x989ba2),
              roughness: 0.46,
              metalness: 0.0,
            })
          } else if (mname.startsWith("MAT_key_") || mname === "MAT_KeyWhiteEmbossed") {
            if (orig.map) {
              orig.map.colorSpace = THREE.SRGBColorSpace
              orig.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
            }
            const isEmbossed = mname === "MAT_KeyWhiteEmbossed"
            const km = new THREE.MeshPhysicalMaterial({
              map: orig.map || null,
              color: new THREE.Color(isEmbossed ? 0xfafbfc : 0xf9fafc),
              normalMap: microNormalTex,
              normalScale: new THREE.Vector2(0.018, 0.018),
              roughness: 0.145,
              metalness: 0.0,
              clearcoat: isEmbossed ? 0.82 : 0.94,
              clearcoatRoughness: isEmbossed ? 0.055 : 0.04,
              ior: 1.52,
              envMapIntensity: 0.96,
            })
            applyToyAbsShader(km, {
              cacheKey: `toy-keycap-v10-${isEmbossed ? "emb" : "prt"}`,
              tintHex: 0xffffff,
              sssStrength: 0.012,
              cavityMode: isEmbossed ? "none" : "keycap",
            })
            mesh.material = km
          }
        })

        seedRopeLoop()
        setLoadProgress(100)
        setReady(true)
      },
      (evt) => {
        if (disposed) return
        if (evt.lengthComputable && evt.total > 0) {
          setLoadProgress(Math.min(95, Math.round((evt.loaded / evt.total) * 95)))
        }
      },
      () => {
        if (!disposed) setLoadFailed(true)
      }
    )

    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    let downX = 0
    let downY = 0
    let downTime = 0
    let draggingRope = false
    let grabNodeIdx = -1
    const dragPlane = new THREE.Plane()
    const dragCamDir = new THREE.Vector3()
    const dragCursorWorld = new THREE.Vector3()
    const dragTargetOffset = new THREE.Vector3()
    const phoneOffset = new THREE.Vector3()
    const phoneVel = new THREE.Vector3()
    const dragScratchVec = new THREE.Vector3()
    let phoneRopeRotY = 0
    let phoneTiltX = 0
    let phoneTiltZ = 0
    let phoneTiltVelX = 0
    let phoneTiltVelZ = 0

    // Single closest-hit occlusion raycast so back clicks never hit front buttons & front clicks never hit the back door!
    const pickFirstVisibleHit = (clientX: number, clientY: number) => {
      if (!rootObj) return null
      const rect = renderer.domElement.getBoundingClientRect()
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(ndc, camera)
      const targets: THREE.Object3D[] = ropeMesh ? [rootObj, ropeMesh] : [rootObj]
      const hits = raycaster.intersectObjects(targets, true)
      for (const h of hits) {
        if (h.object.visible) return h
      }
      return null
    }

    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX
      downY = ev.clientY
      downTime = performance.now()

      if (ropeMesh && rootObj && ropeInitialized) {
        const hit = pickFirstVisibleHit(ev.clientX, ev.clientY)
        if (hit && hit.object === ropeMesh) {
          const hitPt = hit.point
          let bestIdx = 2
          let bestD2 = Infinity
          for (let i = 2; i < ROPE_N - 1; i++) {
            const d2 = ropePos[i].distanceToSquared(hitPt)
            if (d2 < bestD2) {
              bestD2 = d2
              bestIdx = i
            }
          }
          grabNodeIdx = bestIdx
          draggingRope = true
          camera.getWorldDirection(dragCamDir)
          dragPlane.setFromNormalAndCoplanarPoint(dragCamDir, hitPt)
          dragCursorWorld.copy(hitPt)
          controls.enabled = false
          viewPresetRef.current.active = false
          renderer.domElement.style.cursor = "grabbing"
          try {
            renderer.domElement.setPointerCapture(ev.pointerId)
          } catch {
            // ignore
          }
        }
      }
    }

    const onPointerUp = (ev: PointerEvent) => {
      if (draggingRope) {
        draggingRope = false
        grabNodeIdx = -1
        controls.enabled = true
        renderer.domElement.style.cursor = "grab"
        try {
          renderer.domElement.releasePointerCapture(ev.pointerId)
        } catch {
          // ignore
        }
        return
      }
      if (!rootObj) return
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY)
      if (moved > 9 || performance.now() - downTime > 600) return

      const hit = pickFirstVisibleHit(ev.clientX, ev.clientY)
      if (!hit) return
      const hitObj = hit.object

      // 0. Antenna cap / exposed 5mm LED (strictly closest visible mesh)
      if (capHitMeshes.includes(hitObj)) {
        const nextCap = !capOffRef.current
        setCapOff(nextCap)
        capOffRef.current = nextCap
        audio.capPop(nextCap)
        flashStatus(nextCap ? "Antenna cap removed" : "Antenna cap closed", 1200)
        return
      }

      // 1. LR44 cell click (only when physically visible & unoccluded by the door!)
      const cellIdx = cellHitLookup.get(hitObj)
      if (cellIdx !== undefined) {
        const isInstalled = cellsRef.current[cellIdx]
        if (isInstalled && batteryOpenRef.current) {
          setCellsInstalled((prev) => {
            const next = [...prev]
            next[cellIdx] = false
            cellsRef.current = next
            const cnt = next.filter(Boolean).length
            audio.cellClick(false)
            audio.stop()
            flashStatus(`${cnt}/3 cells — Click floating cell to re-insert`, 2000)
            return next
          })
          return
        } else if (!isInstalled) {
          setCellsInstalled((prev) => {
            const next = [...prev]
            next[cellIdx] = true
            cellsRef.current = next
            const cnt = next.filter(Boolean).length
            audio.cellClick(true)
            if (cnt === 3) {
              ledPulseRef.current = 1.25
              flashStatus("3/3 cells — Powered on", 1400)
            } else {
              flashStatus(`${cnt}/3 cells installed`, 1400)
            }
            return next
          })
          return
        } else {
          // Clicking an installed cell visible through the door's punched slot opens the battery case!
          setBatteryOpen(true)
          batteryOpenRef.current = true
          audio.doorSlide(true)
          return
        }
      }

      // 2. Rear battery cover / semicircular latch tab toggle (works whether lid is open or closed!)
      if (doorHitMeshes.includes(hitObj)) {
        const nextOpen = !batteryOpenRef.current
        setBatteryOpen(nextOpen)
        batteryOpenRef.current = nextOpen
        audio.doorSlide(nextOpen)
        return
      }

      // 3. Keypad press (strictly only when hitting the actual front keycap!)
      const keyIdx = keyLookup.get(hitObj)
      if (keyIdx !== undefined) {
        if (isOpenRef.current) {
          const k = interactiveKeys[keyIdx]
          k.press = 1.0
          k.vel = 0
          phoneTiltVelX += 0.42
          phoneTiltVelZ += (k.obj.position.x || 0) * -1.8
          const isBigKey = k.keyName === "Key_OK" || k.keyName === "Key_Music" || k.keyName === "Key_Mail"
          const hasPower = cellsRef.current.filter(Boolean).length === 3
          if (!hasPower) {
            audio.deadTap()
            flashStatus(`${cellsRef.current.filter(Boolean).length}/3 cells — Add cell to power on`, 1800)
            return
          }
          ledPulseRef.current = 1.5
          audio.rubberKey(isBigKey)
          audio.playKey(k.keyName, (label) => flashStatus(label))
        }
        return
      }

      // 4. Flip lid open/close click (strictly when hitting the lid!)
      if (lidHitMeshes.includes(hitObj)) {
        const nextOpen = !isOpenRef.current
        setIsOpen(nextOpen)
        isOpenRef.current = nextOpen
        setViewMode(nextOpen ? "front" : "closed")
        phoneTiltVelX += nextOpen ? -0.92 : 1.02
        if (!nextOpen) {
          audio.stop()
          flashStatus(null)
        } else {
          setBatteryOpen(false)
          batteryOpenRef.current = false
        }
        viewPresetRef.current = nextOpen
          ? { pos: new THREE.Vector3(-0.68, 0.08, 3.92), target: new THREE.Vector3(0, -0.06, 0), active: true, resetOffset: true }
          : { pos: new THREE.Vector3(-0.96, 0.08, 2.28), target: new THREE.Vector3(0, -0.37, 0), active: true, resetOffset: true }
        audio.flipSnap(nextOpen)
        return
      }

      // 5. Clicking any non-button part of the plastic phone shell plays a realistic hollow ABS tap!
      if (hitObj !== ropeMesh) {
        const nm = hitObj.name || ""
        const pitch = nm.includes("AntennaFairing")
          ? 1.18
          : nm.includes("Hinge")
          ? 1.28
          : nm.includes("Pink")
          ? 1.08
          : 0.96
        audio.plasticTap(pitch)
        phoneTiltVelX += 0.24
      }
    }

    const onPointerMove = (ev: PointerEvent) => {
      if (draggingRope) {
        const rect = renderer.domElement.getBoundingClientRect()
        ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1
        ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1
        raycaster.setFromCamera(ndc, camera)
        // Track cursor 1:1 on camera-facing world plane so the grabbed point on the rope stays under the hand!
        camera.getWorldDirection(dragCamDir)
        dragPlane.setFromNormalAndCoplanarPoint(dragCamDir, dragCursorWorld)
        const hitPt = raycaster.ray.intersectPlane(dragPlane, dragScratchVec)
        if (hitPt) {
          dragCursorWorld.copy(hitPt)
        }
        return
      }
      const hit = pickFirstVisibleHit(ev.clientX, ev.clientY)
      if (!hit) {
        renderer.domElement.style.cursor = "grab"
        return
      }
      const o = hit.object
      const isInteractive =
        o === ropeMesh ||
        capHitMeshes.includes(o) ||
        cellHitLookup.has(o) ||
        doorHitMeshes.includes(o) ||
        (isOpenRef.current && keyLookup.has(o)) ||
        lidHitMeshes.includes(o)
      renderer.domElement.style.cursor = isInteractive ? "pointer" : "grab"
    }

    renderer.domElement.addEventListener("pointerdown", onPointerDown)
    renderer.domElement.addEventListener("pointerup", onPointerUp)
    renderer.domElement.addEventListener("pointercancel", onPointerUp)
    renderer.domElement.addEventListener("pointermove", onPointerMove)

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey) return
      const target = ev.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return
      }
      if (ev.code === "Space") {
        ev.preventDefault()
        const nextOpen = !isOpenRef.current
        setIsOpen(nextOpen)
        isOpenRef.current = nextOpen
        setViewMode(nextOpen ? "front" : "closed")
        phoneTiltVelX += nextOpen ? -0.92 : 1.02
        if (!nextOpen) {
          audio.stop()
          flashStatus(null)
        } else {
          setBatteryOpen(false)
          batteryOpenRef.current = false
        }
        viewPresetRef.current = nextOpen
          ? { pos: new THREE.Vector3(-0.68, 0.08, 3.92), target: new THREE.Vector3(0, -0.06, 0), active: true, resetOffset: true }
          : { pos: new THREE.Vector3(-0.96, 0.08, 2.28), target: new THREE.Vector3(0, -0.37, 0), active: true, resetOffset: true }
        audio.flipSnap(nextOpen)
        return
      }
      if (ev.key === "r" || ev.key === "R") {
        ev.preventDefault()
        handleResetAllRef.current()
        return
      }
      const keyName =
        ev.key >= "0" && ev.key <= "9"
          ? `Key_${ev.key}`
          : ev.key === "*"
          ? "Key_Star"
          : ev.key === "#"
          ? "Key_Hash"
          : null
      if (!keyName) return
      if (!isOpenRef.current) {
        flashStatus("Press Space to open phone", 1400)
        return
      }
      const k = interactiveKeys.find((item) => item.keyName === keyName)
      if (!k) return
      k.press = 1.0
      k.vel = 0
      phoneTiltVelX += 0.42
      phoneTiltVelZ += (k.obj.position.x || 0) * -1.8
      const hasPower = cellsRef.current.filter(Boolean).length === 3
      if (!hasPower) {
        audio.deadTap()
        flashStatus(`${cellsRef.current.filter(Boolean).length}/3 cells — Add cell to power on`, 1800)
        return
      }
      ledPulseRef.current = 1.5
      audio.rubberKey(false)
      audio.playKey(k.keyName, (label) => flashStatus(label))
    }
    window.addEventListener("keydown", onKeyDown)

    const ro = new ResizeObserver(() => {
      if (!host) return
      const w = Math.max(1, host.clientWidth)
      const h = Math.max(1, host.clientHeight)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    })
    ro.observe(host)

    let rafId = 0
    let prev = performance.now()
    let prevCamAzimuth = Math.atan2(camera.position.x, camera.position.z)

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate)
      const dt = Math.min(0.05, Math.max(0.001, (now - prev) * 0.001))
      prev = now
      const t = now * 0.001

      if (viewPresetRef.current.active) {
        const k = shouldReduceMotion ? 1.0 : 1.0 - Math.exp(-6.5 * dt)
        camera.position.lerp(viewPresetRef.current.pos, k)
        controls.target.lerp(viewPresetRef.current.target, k)
        if (viewPresetRef.current.resetOffset) {
          phoneOffset.multiplyScalar(1 - k)
          phoneVel.set(0, 0, 0)
        }
        if (
          camera.position.distanceTo(viewPresetRef.current.pos) < 0.006 &&
          controls.target.distanceTo(viewPresetRef.current.target) < 0.006 &&
          (!viewPresetRef.current.resetOffset || phoneOffset.length() < 0.006)
        ) {
          viewPresetRef.current.active = false
          viewPresetRef.current.resetOffset = false
        }
      }

      controls.update()

      // Exact forward clamshell hinge swing (-2.4° closed <-> -172° open)
      if (upperPivot) {
        const targetAngle = isOpenRef.current ? OPEN_LID_ANGLE : CLOSED_LID_ANGLE
        if (shouldReduceMotion) {
          currentLidAngle = targetAngle
          lidVel = 0
        } else {
          const force = (targetAngle - currentLidAngle) * 145
          lidVel = (lidVel + force * dt) * Math.exp(-12.5 * dt)
          currentLidAngle = THREE.MathUtils.clamp(
            currentLidAngle + lidVel * dt,
            OPEN_LID_ANGLE - 0.04,
            CLOSED_LID_ANGLE
          )
        }
        upperPivot.quaternion.setFromAxisAngle(HINGE_AXIS_X, currentLidAngle)
      }

      // Slide & tilt removable rear battery door (glTF rear is -Z!)
      if (batteryDoor) {
        const targetDoor = batteryOpenRef.current ? 1 : 0
        if (shouldReduceMotion) {
          doorOpenProg = targetDoor
          doorVel = 0
        } else {
          const f = (targetDoor - doorOpenProg) * 120
          doorVel = (doorVel + f * dt) * Math.exp(-11 * dt)
          doorOpenProg = THREE.MathUtils.clamp(doorOpenProg + doorVel * dt, 0, 1.08)
        }
        batteryDoor.position.set(
          doorBasePos.x,
          doorBasePos.y + doorOpenProg * 0.24,
          doorBasePos.z - doorOpenProg * 0.14
        )
        batteryDoor.rotation.x = doorOpenProg * 0.40
      }

      // Neatly hover removed LR44 coin cells right above the open battery cap so they are always easy to see & re-insert
      const cellLerp = shouldReduceMotion ? 1 : 1 - Math.exp(-12 * dt)
      const hangQuat = new THREE.Quaternion()
      const hangEuler = new THREE.Euler()
      for (const c of cellMeshes) {
        const installed = cellsRef.current[c.idx]
        c.obj.visible = true
        if (installed) {
          c.pos.lerp(c.basePos, cellLerp)
          c.obj.position.copy(c.pos)
          c.obj.quaternion.slerp(c.baseQuat, cellLerp)
        } else {
          const bob = shouldReduceMotion ? 0 : Math.sin(t * 2.1 + c.hoverPhase) * 0.008
          const targetHang = c.hangPos.clone()
          targetHang.y += bob
          c.pos.lerp(targetHang, cellLerp)
          c.obj.position.copy(c.pos)
          // Show off stamped (+) LR44/AG13 markings, raised (-) cap + dark nylon gasket, and stepped crimp side!
          const baseYaw = c.idx === 0 ? 1.38 : c.idx === 1 ? -1.38 : 0.72
          const sway = shouldReduceMotion ? 0 : Math.sin(t * 1.1 + c.hoverPhase) * 0.16
          hangEuler.set(0.12, baseYaw + sway, 0.0)
          hangQuat.setFromEuler(hangEuler)
          c.obj.quaternion.slerp(hangQuat, cellLerp)
        }
      }

      // Physical key travel springs
      for (const k of interactiveKeys) {
        if (k.press > 0.001 || Math.abs(k.vel) > 0.001) {
          if (shouldReduceMotion) {
            k.press = 0
            k.vel = 0
          } else {
            const f = -k.press * 320
            k.vel = (k.vel + f * dt) * Math.exp(-14 * dt)
            k.press = Math.max(0, k.press + k.vel * dt)
          }
          k.obj.position.z = k.baseZ - k.press * 0.018
        }
      }

      // Removable antenna cap spring — slides smoothly off & reveals hidden tube light strictly when removed!
      if (domeMesh) {
        const targetCap = capOffRef.current ? 1 : 0
        if (shouldReduceMotion) {
          capOffProg = targetCap
          capVel = 0
        } else {
          const fc = (targetCap - capOffProg) * 135
          capVel = (capVel + fc * dt) * Math.exp(-11.5 * dt)
          capOffProg = THREE.MathUtils.clamp(capOffProg + capVel * dt, 0, 1.08)
        }
        domeMesh.position.set(
          domeBasePos.x + capOffProg * 0.16,
          domeBasePos.y + capOffProg * 0.24,
          domeBasePos.z
        )
        domeMesh.rotation.z = -capOffProg * 0.42
        // Keep internal 5mm LED & hardware softly visible through the frosted translucent cap at all times!
        for (const p of internalTubeParts) p.visible = true
      }

      // Top antenna cap & exposed 5mm LED stay strictly OFF (pure white/clear cap) at idle;
      // glow vivid red ONLY while a button is pressed or audio is actively playing!
      const hasPower = cellsRef.current.filter(Boolean).length === 3
      const audioLevel = hasPower ? audio.getLevel() : 0
      ledPulseRef.current = hasPower ? Math.max(0, ledPulseRef.current - dt * 2.2) : 0
      const activeGlow = hasPower ? Math.max(audioLevel * 1.65, ledPulseRef.current * 0.9) : 0
      ledUniform.value += (activeGlow - ledUniform.value) * (1 - Math.exp(-20 * dt))
      if (ledUniform.value < 0.002) ledUniform.value = 0

      if (ledMat) ledMat.emissiveIntensity = ledUniform.value * 6.8
      if (ledDieMat) ledDieMat.emissiveIntensity = ledUniform.value * 26.0
      if (domeMat) {
        const capGlowScale = 1 - Math.min(1, capOffProg * 1.25)
        domeMat.emissiveIntensity = ledUniform.value * 0.48 * capGlowScale
      }
      ledPoint.intensity = ledUniform.value * 1.65

      if (rootObj && !shouldReduceMotion) {
        // Consume any queued spring-tilt impulses from UI dock buttons, lid clicks, or keyboard shortcuts
        if (tiltImpulseRef.current.vx !== 0 || tiltImpulseRef.current.vz !== 0) {
          phoneTiltVelX += tiltImpulseRef.current.vx
          phoneTiltVelZ += tiltImpulseRef.current.vz
          tiltImpulseRef.current.vx = 0
          tiltImpulseRef.current.vz = 0
        }
        // Compute current anchor positions at the phone's left eyelet hole
        rootObj.updateMatrixWorld(true)
        rEyeW.copy(EYELET_LOCAL).applyMatrix4(rootObj.matrixWorld)
        rExitAW.copy(EXIT_A_LOCAL).applyMatrix4(rootObj.matrixWorld)
        rExitBW.copy(EXIT_B_LOCAL).applyMatrix4(rootObj.matrixWorld)
        rExitMidW.copy(rExitAW).add(rExitBW).multiplyScalar(0.5)

        if (draggingRope && grabNodeIdx >= 2) {
          // Pull the loose dangling phone whenever the grabbed strap pulls taut (360° free lift/swing/dangle!)
          rTmp.subVectors(dragCursorWorld, rExitMidW)
          const dist = rTmp.length()
          const maxReach = Math.min(grabNodeIdx - 1, ROPE_N - 1 - grabNodeIdx) * ROPE_SEG_LEN * 0.94
          const excess = Math.max(0, dist - maxReach)
          if (excess > 0 && dist > 1e-4) {
            dragTargetOffset.copy(phoneOffset).addScaledVector(rTmp, excess / dist)
          } else {
            dragTargetOffset.copy(phoneOffset)
          }
          dragTargetOffset.x = THREE.MathUtils.clamp(dragTargetOffset.x, -1.45, 1.45)
          dragTargetOffset.y = THREE.MathUtils.clamp(dragTargetOffset.y, -0.92, 1.25)
          dragTargetOffset.z = THREE.MathUtils.clamp(dragTargetOffset.z, -0.95, 0.95)

          const pullF = dragTargetOffset.sub(phoneOffset).multiplyScalar(110.0)
          phoneVel.addScaledVector(pullF, dt)
          phoneVel.multiplyScalar(Math.exp(-8.2 * dt))
          phoneOffset.addScaledVector(phoneVel, dt)

          // Gravity pendulum tilt while dangling from the taut strap
          const tautness = excess > 0.002 ? Math.min(1, excess * 8 + 0.5) : 0
          const desiredTiltZ = THREE.MathUtils.clamp((-phoneVel.x * 0.22 - 0.14) * (0.3 + 0.7 * tautness), -0.68, 0.58)
          const desiredTiltX = THREE.MathUtils.clamp((-phoneVel.y * 0.14 + 0.04) * (0.3 + 0.7 * tautness), -0.42, 0.42)
          phoneTiltVelZ += (desiredTiltZ - phoneTiltZ) * 40.0 * dt
          phoneTiltVelZ *= Math.exp(-6.2 * dt)
          phoneTiltZ += phoneTiltVelZ * dt
          phoneTiltVelX += (desiredTiltX - phoneTiltX) * 40.0 * dt
          phoneTiltVelX *= Math.exp(-6.2 * dt)
          phoneTiltX += phoneTiltVelX * dt
          phoneRopeRotY += THREE.MathUtils.clamp(phoneVel.x * 0.42, -1.6, 1.6) * dt

          rootObj.position.set(
            phoneRestX + phoneOffset.x,
            basePhoneY + phoneOffset.y,
            phoneRestZ + phoneOffset.z
          )
          rootObj.rotation.set(phoneTiltX, phoneRopeRotY, phoneTiltZ)
        } else {
          // Stay right where you dropped/moved the phone (no spring snapping back to center!);
          // only damp residual velocity smoothly and settle tilt gently upright.
          phoneVel.multiplyScalar(Math.exp(-6.5 * dt))
          phoneOffset.addScaledVector(phoneVel, dt)
          phoneOffset.x = THREE.MathUtils.clamp(phoneOffset.x, -1.45, 1.45)
          phoneOffset.y = THREE.MathUtils.clamp(phoneOffset.y, -0.92, 1.25)
          phoneOffset.z = THREE.MathUtils.clamp(phoneOffset.z, -0.95, 0.95)

          phoneTiltVelZ += -phoneTiltZ * 24.0 * dt
          phoneTiltVelZ *= Math.exp(-5.6 * dt)
          phoneTiltZ += phoneTiltVelZ * dt
          phoneTiltVelX += -phoneTiltX * 24.0 * dt
          phoneTiltVelX *= Math.exp(-5.6 * dt)
          phoneTiltX += phoneTiltVelX * dt

          const floatY = Math.sin(t * 1.35) * 0.015
          rootObj.position.set(
            phoneRestX + phoneOffset.x,
            basePhoneY + phoneOffset.y + floatY,
            phoneRestZ + phoneOffset.z
          )
          rootObj.rotation.y += (phoneRopeRotY - rootObj.rotation.y) * (1 - Math.exp(-10 * dt))
          rootObj.rotation.x = phoneTiltX
          rootObj.rotation.z = phoneTiltZ
        }

        // Solve live flexible Verlet braided rope with HARD phone-body SDF collision (ZERO overlap ever!)
        if (ropeInitialized && ropeMesh) {
          rootObj.updateMatrixWorld(true)
          rEyeW.copy(EYELET_LOCAL).applyMatrix4(rootObj.matrixWorld)
          rExitAW.copy(EXIT_A_LOCAL).applyMatrix4(rootObj.matrixWorld)
          rExitBW.copy(EXIT_B_LOCAL).applyMatrix4(rootObj.matrixWorld)
          rInvRoot.copy(rootObj.matrixWorld).invert()
          if (upperPivot) {
            upperPivot.updateMatrixWorld(true)
            rInvUpper.copy(upperPivot.matrixWorld).invert()
          }

          const gStep = -3.8 * dt * dt
          for (let i = 2; i < ROPE_N - 1; i++) {
            if (draggingRope && i === grabNodeIdx) continue
            const p = ropePos[i]
            const prev = ropePrev[i]
            const vx = (p.x - prev.x) * 0.935
            const vy = (p.y - prev.y) * 0.935
            const vz = (p.z - prev.z) * 0.935
            prev.copy(p)
            p.x += vx
            p.y += vy + gStep
            p.z += vz
          }

          // Pin eyelet root & slot-exit nodes so cord always emerges straight from the black hole!
          const pinRoots = () => {
            ropePos[0].copy(rEyeW)
            ropePrev[0].copy(rEyeW)
            ropePos[1].copy(rExitAW)
            ropePrev[1].copy(rExitAW)
            ropePos[ROPE_N - 1].copy(rExitBW)
            ropePrev[ROPE_N - 1].copy(rExitBW)
            if (draggingRope && grabNodeIdx >= 2) {
              ropePos[grabNodeIdx].copy(dragCursorWorld)
              ropePrev[grabNodeIdx].copy(dragCursorWorld)
            }
          }

          pinRoots()
          for (let iter = 0; iter < 6; iter++) {
            // Distance relaxation along closed loop
            for (let i = 0; i < ROPE_N; i++) {
              const j = (i + 1) % ROPE_N
              const pA = ropePos[i]
              const pB = ropePos[j]
              rTmp.subVectors(pB, pA)
              const d = rTmp.length()
              if (d < 1e-6) continue
              const diff = (d - ROPE_SEG_LEN) / d
              const pinA = i <= 1 || i === ROPE_N - 1 || (draggingRope && i === grabNodeIdx)
              const pinB = j <= 1 || j === ROPE_N - 1 || (draggingRope && j === grabNodeIdx)
              if (pinA && pinB) continue
              if (pinA) pB.addScaledVector(rTmp, -diff)
              else if (pinB) pA.addScaledVector(rTmp, diff)
              else {
                pA.addScaledVector(rTmp, diff * 0.5)
                pB.addScaledVector(rTmp, -diff * 0.5)
              }
            }

            // Soft 2-hop bending stiffness so the nylon braid never forms sharp polygonal elbows/kinks
            const minChord = ROPE_SEG_LEN * 1.84
            for (let i = 0; i < ROPE_N; i++) {
              const j = (i + 2) % ROPE_N
              const pA = ropePos[i]
              const pB = ropePos[j]
              rTmp.subVectors(pB, pA)
              const d = rTmp.length()
              if (d < 1e-5 || d >= minChord) continue
              const push = ((minChord - d) / d) * 0.16
              const pinA = i <= 1 || i === ROPE_N - 1 || (draggingRope && i === grabNodeIdx)
              const pinB = j <= 1 || j === ROPE_N - 1 || (draggingRope && j === grabNodeIdx)
              if (pinA && pinB) continue
              if (pinA) pB.addScaledVector(rTmp, push)
              else if (pinB) pA.addScaledVector(rTmp, -push)
              else {
                pA.addScaledVector(rTmp, -push * 0.5)
                pB.addScaledVector(rTmp, push * 0.5)
              }
            }

            // Gentle inter-strand separation so the two overlapping loops stay distinct like real braided cord
            const minStrandGap = ROPE_TUBE_R * 2.15
            for (let a = 2; a <= 11; a++) {
              if (draggingRope && a === grabNodeIdx) continue
              for (let b = 15; b < ROPE_N - 1; b++) {
                if (draggingRope && b === grabNodeIdx) continue
                rTmp.subVectors(ropePos[b], ropePos[a])
                const d = rTmp.length()
                if (d < 1e-5 || d >= minStrandGap) continue
                const sep = ((minStrandGap - d) / d) * 0.35
                ropePos[a].addScaledVector(rTmp, -sep)
                ropePos[b].addScaledVector(rTmp, sep)
              }
            }

            // Hard analytical collision push-out against lower body, hinge barrel, antenna, AND upper flip lid
            // Runs on EVERY free node (including grabNodeIdx!) so dragging never pokes the rope inside the phone!
            for (let i = 2; i < ROPE_N - 1; i++) {
              collidePointWithPhone(ropePos[i])
            }
            // Pin eyelet root & slot-exit nodes only (keep grabNodeIdx clamped cleanly outside the shell!)
            ropePos[0].copy(rEyeW)
            ropePrev[0].copy(rEyeW)
            ropePos[1].copy(rExitAW)
            ropePrev[1].copy(rExitAW)
            ropePos[ROPE_N - 1].copy(rExitBW)
            ropePrev[ROPE_N - 1].copy(rExitBW)
            if (draggingRope && grabNodeIdx >= 2) {
              ropePrev[grabNodeIdx].copy(ropePos[grabNodeIdx])
            }
          }

          updateRopeMesh()
        }

        // Keep floor contact shadow strictly below the phone's lowest world point so it NEVER slices the chin like water!
        rTmp.set(0, -0.848, -0.04).applyMatrix4(rootObj.matrixWorld)
        let minPhoneY = rTmp.y
        if (upperPivot) {
          rTmp2.set(0, -0.842, 0.03).applyMatrix4(upperPivot.matrixWorld)
          if (rTmp2.y < minPhoneY) minPhoneY = rTmp2.y
        }
        const closedShadowFactor = isOpenRef.current ? 1.0 : 0.88
        shadowPlane.position.x = phoneOffset.x * 0.88
        shadowPlane.position.y = Math.min(-1.05, minPhoneY - 0.14)
        shadowPlane.position.z = phoneOffset.z * 0.88
        const heightScale = THREE.MathUtils.clamp((1.0 - phoneOffset.y * 0.24) * closedShadowFactor, 0.58, 1.25)
        shadowPlane.scale.set(heightScale, heightScale, 1)
        ;(shadowPlane.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(
          (isOpenRef.current ? 0.92 : 1.0) - Math.max(0, phoneOffset.y) * 0.42,
          0.25,
          1.0
        )
      }

      renderer.render(scene, camera)
    }
    rafId = requestAnimationFrame(animate)

    return () => {
      disposed = true
      cancelAnimationFrame(rafId)
      ro.disconnect()
      controls.removeEventListener("start", onControlStart)
      renderer.domElement.removeEventListener("wheel", onWheel)
      controls.dispose()
      renderer.domElement.removeEventListener("pointerdown", onPointerDown)
      renderer.domElement.removeEventListener("pointerup", onPointerUp)
      renderer.domElement.removeEventListener("pointercancel", onPointerUp)
      renderer.domElement.removeEventListener("pointermove", onPointerMove)
      window.removeEventListener("keydown", onKeyDown)
      if (statusTimeoutRef.current) window.clearTimeout(statusTimeoutRef.current)
      audio.dispose()
      shadowTex.dispose()
      shadowPlane.geometry.dispose()
      ;(shadowPlane.material as THREE.Material).dispose()
      envTex.dispose()
      microNormalTex.dispose()
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh
          m.geometry.dispose()
          const mats = Array.isArray(m.material) ? m.material : [m.material]
          mats.forEach((mat) => mat?.dispose())
        }
      })
      renderer.dispose()
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement)
      }
    }
  }, [
    shouldReduceMotion,
    setReady,
    setLoadProgress,
    setLoadFailed,
    retryKey,
    setIsOpen,
    setBatteryOpen,
    setCellsInstalled,
    flashStatus,
    setViewMode,
    canvasHostRef,
    isOpenRef,
    batteryOpenRef,
    cellsRef,
    viewPresetRef,
    ledPulseRef,
    tiltImpulseRef,
    handleResetAllRef,
    audioRef,
    statusTimeoutRef,
  ])

  return (
    <div
      ref={containerRef}
      className={`relative ${embedded ? "h-full" : "h-dvh"} w-full overflow-hidden select-none ${
        isDark ? "bg-black text-zinc-100" : "bg-[#EFF0F3] text-zinc-900"
      } ${className}`}
    >
      {/* Pure neutral daylight cyclorama backdrop (zero pink tint!) or deep studio dark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isDark
            ? "radial-gradient(ellipse 60% 58% at 50% 48%, rgba(255,255,255,0.06) 0%, rgba(18,18,22,0.5) 48%, #000000 100%)"
            : "radial-gradient(ellipse 75% 70% at 50% 42%, #FCFCFD 0%, #F1F2F5 54%, #E1E3E8 100%)",
        }}
      />

      {!embedded && (
      <div className="hidden sm:flex fixed top-3 right-3 z-50">
        <Button
          variant="ghost"
          size="none"
          aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
          onClick={handleToggleTheme}
          className={`size-8 rounded-full flex items-center justify-center backdrop-blur-md transition-transform duration-150 active:scale-95 cursor-pointer border ${
            isDark
              ? "bg-black/70 border-white/15 text-zinc-100 hover:bg-black/90"
              : "bg-white/80 border-black/10 text-zinc-900 hover:bg-white"
          }`}
        >
          {isDark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
        </Button>
      </div>
      )}

      {(!ready || loadFailed) && (
        <div
          className={`pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-5 px-4 pb-20 transition-opacity duration-300 ${
            ready && !loadFailed ? "opacity-0" : "opacity-100"
          }`}
        >
          <div className="relative flex items-center justify-center w-[72%] max-w-[420px]">
            <motion.img
              src="/models/toy-flip-phone-preview.webp"
              alt="Cute Girl toy flip phone preview"
              draggable={false}
              animate={
                !loadFailed && !shouldReduceMotion
                  ? { opacity: [0.76, 0.94, 0.76] }
                  : { opacity: loadFailed ? 0.68 : 0.86 }
              }
              transition={
                !loadFailed && !shouldReduceMotion
                  ? { duration: 2.2, repeat: Infinity, ease: "easeInOut" }
                  : { duration: 0.25 }
              }
              className="h-auto w-full select-none object-contain drop-shadow-[0_26px_42px_rgba(45,24,38,0.2)]"
            />
            {!loadFailed && !shouldReduceMotion && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden"
                style={{
                  WebkitMaskImage: "url(/models/toy-flip-phone-preview.webp)",
                  maskImage: "url(/models/toy-flip-phone-preview.webp)",
                  WebkitMaskSize: "contain",
                  maskSize: "contain",
                  WebkitMaskPosition: "center",
                  maskPosition: "center",
                  WebkitMaskRepeat: "no-repeat",
                  maskRepeat: "no-repeat",
                }}
              >
                <motion.div
                  initial={{ x: "-120%" }}
                  animate={{ x: "120%" }}
                  transition={{ duration: 1.9, repeat: Infinity, ease: "linear", repeatDelay: 0.35 }}
                  className="h-full w-1/2"
                  style={{
                    background: isDark
                      ? "linear-gradient(105deg, transparent 0%, rgba(255,255,255,0.18) 50%, transparent 100%)"
                      : "linear-gradient(105deg, transparent 0%, rgba(255,255,255,0.52) 50%, transparent 100%)",
                  }}
                />
              </div>
            )}
          </div>

          {loadFailed ? (
            <div
              role="alert"
              className={`pointer-events-auto inline-flex items-center gap-2.5 rounded-full py-1.5 pl-3.5 pr-1.5 text-[12px] font-semibold tracking-[-0.01em] border backdrop-blur-xl ${
                isDark
                  ? "bg-[#18171C]/95 border-white/12 text-[#F7EAF1]"
                  : "bg-[#FBF9FA]/96 border-[#E4D8DF] text-[#8F1C4C]"
              }`}
              style={{
                boxShadow: isDark
                  ? "0 10px 24px -6px rgba(0,0,0,0.68), inset 0 1px 0 rgba(255,255,255,0.12)"
                  : "0 10px 24px -8px rgba(48,18,34,0.18), 0 1px 3px rgba(0,0,0,0.05), inset 0 1px 0 #FFFFFF",
              }}
            >
              <AlertCircle className="size-3.5 shrink-0" />
              <span className="leading-normal">Could not load 3D model</span>
              <Button
                variant="unstyled"
                size="none"
                onClick={handleRetryLoad}
                className="inline-flex h-[26px] items-center justify-center rounded-full px-3 text-[11.5px] font-semibold text-white cursor-pointer transition-transform duration-150 active:scale-[0.96]"
                style={{
                  background: "linear-gradient(180deg, #EE4495 0%, #CC146A 100%)",
                  boxShadow:
                    "0 3px 10px -2px rgba(204,20,106,0.45), inset 0 1px 0 rgba(255,255,255,0.4)",
                }}
              >
                Retry
              </Button>
            </div>
          ) : (
            <div
              role="status"
              aria-live="polite"
              className={`inline-flex flex-col gap-2 rounded-2xl px-4 py-2.5 border backdrop-blur-xl ${
                isDark
                  ? "bg-[#18171C]/94 border-white/12 text-[#F7EAF1]"
                  : "bg-[#F8F6F8]/96 border-[#E4D8DF] text-[#6B2344]"
              }`}
              style={{
                boxShadow: isDark
                  ? "0 12px 28px -8px rgba(0,0,0,0.72), inset 0 1px 0 rgba(255,255,255,0.12)"
                  : "0 12px 28px -10px rgba(48,18,34,0.18), 0 2px 6px rgba(24,14,20,0.06), inset 0 1px 0 #FFFFFF",
              }}
            >
              <div className="flex w-[184px] items-center justify-between gap-2 text-[12px] font-semibold tracking-[-0.01em]">
                <span className="inline-flex items-center gap-1.5 leading-normal">
                  <Loader2
                    className={`size-3.5 shrink-0 ${
                      shouldReduceMotion ? "" : "animate-spin"
                    } ${isDark ? "text-[#FF7EC0]" : "text-[#CC146A]"}`}
                  />
                  <span>{loadProgress >= 95 ? "Preparing scene" : "Loading 3D model"}</span>
                </span>
                {loadProgress > 0 && (
                  <span
                    className={`tabular-nums leading-normal ${
                      isDark ? "text-zinc-300" : "text-[#8F1C4C]"
                    }`}
                  >
                    {loadProgress}%
                  </span>
                )}
              </div>
              <div
                className={`relative h-[3px] w-[184px] overflow-hidden rounded-full ${
                  isDark ? "bg-white/10" : "bg-[#E6DCE2]"
                }`}
              >
                {loadProgress > 0 ? (
                  <div
                    className="h-full w-full origin-left rounded-full transition-transform duration-150 ease-out"
                    style={{
                      transform: `scaleX(${Math.min(1, loadProgress / 100)})`,
                      background: "linear-gradient(90deg, #EE4495 0%, #CC146A 100%)",
                    }}
                  />
                ) : shouldReduceMotion ? (
                  <div
                    className="h-full w-1/2 rounded-full"
                    style={{
                      background: "linear-gradient(90deg, #EE4495 0%, #CC146A 100%)",
                    }}
                  />
                ) : (
                  <motion.div
                    initial={{ x: "-100%" }}
                    animate={{ x: "220%" }}
                    transition={{ duration: 1.25, repeat: Infinity, ease: "easeInOut" }}
                    className="h-full w-[45%] rounded-full"
                    style={{
                      background: "linear-gradient(90deg, transparent 0%, #EE4495 45%, #CC146A 100%)",
                    }}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div
        ref={canvasHostRef}
        className={`relative z-20 ${embedded ? "h-full" : "h-dvh"} w-full touch-none transition-opacity duration-500 ${
          ready && !loadFailed ? "opacity-100" : "opacity-0"
        }`}
      />

      {statusPill && (
        <motion.div
          key={statusPill}
          initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
          className={`${embedded ? "absolute" : "fixed"} top-5 left-1/2 z-40 -translate-x-1/2`}
        >
          <Button
            variant="unstyled"
            size="none"
            onClick={() => {
              audioRef.current?.stop()
              flashStatus(null)
            }}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold tracking-[-0.01em] border cursor-pointer transition-transform duration-150 active:scale-[0.97] ${
              isDark
                ? "bg-[#18171C]/95 border-white/12 text-[#F7EAF1]"
                : "bg-[#FBF9FA]/96 border-[#E4D8DF] text-[#8F1C4C]"
            }`}
            style={{
              boxShadow: isDark
                ? "0 8px 22px -6px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.12)"
                : "0 8px 20px -6px rgba(48,18,34,0.16), 0 1px 3px rgba(0,0,0,0.05), inset 0 1px 0 #FFFFFF",
            }}
          >
            {statusPill.includes("Powered on") ? (
              <Zap className="size-3.5 shrink-0" />
            ) : statusPill.includes("installed") ? (
              <Battery className="size-3.5 shrink-0" />
            ) : statusPill.includes("cell") ? (
              <BatteryWarning className="size-3.5 shrink-0" />
            ) : statusPill.includes("cap removed") ? (
              <Lightbulb className="size-3.5 shrink-0" />
            ) : statusPill.includes("cap closed") ? (
              <LightbulbOff className="size-3.5 shrink-0" />
            ) : statusPill.includes("open phone") ? (
              <Smartphone className="size-3.5 shrink-0" />
            ) : (
              <Music className="size-3.5 shrink-0" />
            )}
            <span className="leading-normal">{statusPill}</span>
          </Button>
        </motion.div>
      )}

      <motion.div
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: [0.23, 1, 0.32, 1] }}
        className={`${embedded ? "absolute" : "fixed"} bottom-5 left-1/2 z-40 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto rounded-full p-1.5 border backdrop-blur-xl ${
          isDark
            ? "bg-[#17161B]/94 border-white/12 text-zinc-200"
            : "bg-[#F8F6F8]/96 border-[#E4D8DF] text-[#5B4952]"
        }`}
        style={{
          boxShadow: isDark
            ? "0 14px 34px -8px rgba(0,0,0,0.72), inset 0 1px 0 rgba(255,255,255,0.12), inset 0 -1px 0 rgba(255,255,255,0.03)"
            : "0 14px 32px -10px rgba(48,18,34,0.20), 0 3px 10px -2px rgba(24,14,20,0.07), inset 0 1.5px 0 #FFFFFF, inset 0 -1px 0 rgba(162,34,86,0.07)",
        }}
      >
        {/* Recessed pearl groove housing Open / Closed / Back (zero layoutId flicker or white-on-white bleed!) */}
        <div
          className={`flex items-center gap-0.5 rounded-full p-[3px] ${
            isDark ? "bg-white/[0.06]" : "bg-[#EBE6EC]"
          }`}
          style={{
            boxShadow: isDark
              ? "inset 0 1px 2px rgba(0,0,0,0.45)"
              : "inset 0 1.5px 2.5px rgba(58,24,42,0.09), inset 0 -0.5px 0 rgba(255,255,255,0.8)",
          }}
        >
          {(
            [
              { id: "front", label: "Open" },
              { id: "closed", label: "Closed" },
              { id: "back", label: "Back" },
            ] as const
          ).map((tab) => {
            const active = viewMode === tab.id && !batteryOpen
            return (
              <Button
                key={tab.id}
                variant="unstyled"
                size="none"
                onClick={() => triggerView(tab.id)}
                className={`inline-flex h-[30px] items-center justify-center rounded-full px-3.5 text-[12px] font-semibold tracking-[-0.01em] whitespace-nowrap leading-normal transition-transform duration-150 active:scale-[0.97] cursor-pointer ${
                  active
                    ? isDark
                      ? "text-[#FFE6F2]"
                      : "text-[#9B1D52]"
                    : isDark
                    ? "text-zinc-400 hover:text-zinc-100"
                    : "text-[#6D5D66] hover:text-[#3A2731]"
                }`}
                style={
                  active
                    ? {
                        background: isDark
                          ? "linear-gradient(180deg, #34303B 0%, #26232C 100%)"
                          : "linear-gradient(180deg, #FFFFFF 0%, #F4EEF3 100%)",
                        boxShadow: isDark
                          ? "0 2px 6px rgba(0,0,0,0.48), inset 0 1px 0 rgba(255,255,255,0.16)"
                          : "0 2px 5px rgba(48,18,34,0.12), 0 0.5px 1px rgba(48,18,34,0.08), inset 0 1px 0 #FFFFFF",
                      }
                    : undefined
                }
              >
                {tab.label}
              </Button>
            )
          })}
        </div>

        <Button
          variant="unstyled"
          size="none"
          aria-label={capOff ? "Close antenna cap" : "Remove antenna cap"}
          onClick={toggleAntennaCap}
          className={`inline-flex h-[34px] items-center justify-center rounded-full px-3.5 text-[12px] font-semibold tracking-[-0.01em] whitespace-nowrap leading-normal border transition-transform duration-150 active:translate-y-[0.5px] active:scale-[0.97] cursor-pointer ${
            capOff
              ? "border-transparent text-white"
              : isDark
              ? "border-white/10 text-zinc-200 hover:border-white/20 hover:text-white"
              : "border-[#E6DCE2] text-[#55424C] hover:border-[#D7C3CE] hover:text-[#8F1C4C]"
          }`}
          style={
            capOff
              ? {
                  background: "linear-gradient(180deg, #EE4495 0%, #CC146A 100%)",
                  boxShadow:
                    "0 4px 12px -2px rgba(204,20,106,0.45), inset 0 1px 0 rgba(255,255,255,0.42)",
                }
              : {
                  background: isDark
                    ? "linear-gradient(180deg, #27252E 0%, #1F1D24 100%)"
                    : "linear-gradient(180deg, #FFFFFF 0%, #F3EEF2 100%)",
                  boxShadow: isDark
                    ? "0 2px 6px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.12)"
                    : "0 2px 5px rgba(48,18,34,0.08), inset 0 1px 0 #FFFFFF",
                }
          }
        >
          {capOff ? "Fit Cap" : "Cap"}
        </Button>

        <Button
          variant="unstyled"
          size="none"
          aria-label={batteryOpen ? "Close cell case" : "Open cell case"}
          onClick={toggleBatteryCase}
          className={`inline-flex h-[34px] items-center justify-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold tracking-[-0.01em] whitespace-nowrap leading-normal border transition-transform duration-150 active:translate-y-[0.5px] active:scale-[0.97] cursor-pointer ${
            batteryOpen
              ? "border-transparent text-white"
              : isDark
              ? "border-white/10 text-zinc-200 hover:border-white/20 hover:text-white"
              : "border-[#E6DCE2] text-[#55424C] hover:border-[#D7C3CE] hover:text-[#8F1C4C]"
          }`}
          style={
            batteryOpen
              ? {
                  background: "linear-gradient(180deg, #EE4495 0%, #CC146A 100%)",
                  boxShadow:
                    "0 4px 12px -2px rgba(204,20,106,0.45), inset 0 1px 0 rgba(255,255,255,0.42)",
                }
              : {
                  background: isDark
                    ? "linear-gradient(180deg, #27252E 0%, #1F1D24 100%)"
                    : "linear-gradient(180deg, #FFFFFF 0%, #F3EEF2 100%)",
                  boxShadow: isDark
                    ? "0 2px 6px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.12)"
                    : "0 2px 5px rgba(48,18,34,0.08), inset 0 1px 0 #FFFFFF",
                }
          }
        >
          <Battery className="size-3.5 shrink-0" />
          <span>{batteryOpen ? "Close Case" : "Cells"}</span>
        </Button>

        {batteryOpen && (
          <div
            className={`flex items-center gap-0.5 rounded-full p-[3px] ${
              isDark ? "bg-white/[0.06]" : "bg-[#EBE6EC]"
            }`}
            style={{
              boxShadow: isDark
                ? "inset 0 1px 2px rgba(0,0,0,0.45)"
                : "inset 0 1.5px 2.5px rgba(58,24,42,0.09)",
            }}
          >
            <Button
              variant="unstyled"
              size="none"
              aria-label="Remove cell"
              disabled={cellCount <= 0}
              onClick={() => adjustCells(-1)}
              className={`inline-flex size-[26px] items-center justify-center rounded-full cursor-pointer disabled:opacity-35 transition-transform duration-150 active:scale-[0.92] ${
                isDark
                  ? "bg-white/10 text-zinc-100 hover:bg-white/20"
                  : "bg-white text-[#6C324C] shadow-[0_1px_2px_rgba(48,18,34,0.12)]"
              }`}
            >
              <Minus className="size-3" />
            </Button>
            <span
              className={`min-w-[28px] text-center text-[11px] font-semibold tabular-nums leading-normal ${
                isDark ? "text-[#FFE1EF]" : "text-[#9B1D52]"
              }`}
            >
              {cellCount}/3
            </span>
            <Button
              variant="unstyled"
              size="none"
              aria-label="Add cell"
              disabled={cellCount >= 3}
              onClick={() => adjustCells(1)}
              className={`inline-flex size-[26px] items-center justify-center rounded-full cursor-pointer disabled:opacity-35 transition-transform duration-150 active:scale-[0.92] ${
                isDark
                  ? "bg-white/10 text-zinc-100 hover:bg-white/20"
                  : "bg-white text-[#6C324C] shadow-[0_1px_2px_rgba(48,18,34,0.12)]"
              }`}
            >
              <Plus className="size-3" />
            </Button>
          </div>
        )}

        <div
          className={`mx-0.5 h-5 w-px shrink-0 ${
            isDark ? "bg-white/12" : "bg-[#E2D5DC]"
          }`}
        />

        <Button
          variant="unstyled"
          size="none"
          aria-label="Reset phone"
          onClick={handleResetAll}
          className={`inline-flex size-[34px] shrink-0 items-center justify-center rounded-full border transition-transform duration-150 active:translate-y-[0.5px] active:scale-[0.95] cursor-pointer ${
            isDark
              ? "border-white/10 text-zinc-200 hover:border-white/20 hover:text-white"
              : "border-[#E6DCE2] text-[#5B4952] hover:border-[#D7C3CE] hover:text-[#8F1C4C]"
          }`}
          style={{
            background: isDark
              ? "linear-gradient(180deg, #27252E 0%, #1F1D24 100%)"
              : "linear-gradient(180deg, #FFFFFF 0%, #F3EEF2 100%)",
            boxShadow: isDark
              ? "0 2px 6px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,255,255,0.12)"
              : "0 2px 5px rgba(48,18,34,0.08), inset 0 1px 0 #FFFFFF",
          }}
        >
          <RotateCcw className="size-3.5" />
        </Button>
      </motion.div>
    </div>
  )
}

export default ToyFlipPhone
