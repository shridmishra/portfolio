"use client"

import * as React from "react"
import * as THREE from "three"
import { cn } from "@/src/lib/utils"
import { Button } from "@/src/components/ui/button"

const LD_PAD_X = 28
const LD_PAD_Y = 28

const LD_FULL_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}
`

const LD_SIM_BODY = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uPrevState;
uniform vec2 uTexel;
uniform float uAspect;
uniform float uHalfInner;
uniform float uPillRad;
uniform float uDamping;
uniform float uTension;
uniform float uVortex;
uniform float uFlowSign;
uniform int uImpulseCount;
uniform vec4 uImpulses[8];
uniform vec2 uImpulseDirs[8];

const float SIM_ENV = 0.40;

float safeTanh(float x) {
  float cx = clamp(x, -10.0, 10.0);
  float e = exp(-2.0 * abs(cx));
  return sign(cx) * (1.0 - e) / (1.0 + e);
}

float sdPill(vec2 pc, vec2 halfInner, float rad) {
  vec2 q = abs(pc) - halfInner;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}

float evalPillField(vec2 uv) {
  vec2 pc = vec2((uv.x - 0.5) * uAspect, uv.y - 0.5);
  float d = sdPill(pc, vec2(uHalfInner, 0.0), uPillRad);
  return 0.5 - 0.5 * safeTanh(d * 11.0);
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

// Reflective Neumann boundary sealed inside the pill cavity
float sampleSealedNeighbor(vec2 uv, float hCenter) {
  vec2 cuv = clamp(uv, uTexel * 0.5, 1.0 - uTexel * 0.5);
  if (evalPillField(cuv) < SIM_ENV) {
    return hCenter;
  }
  return readState(cuv).x;
}

void main() {
  if (evalPillField(vUv) < SIM_ENV) {
    gl_FragColor = writeState(0.0, 0.0);
    return;
  }

  vec2 c = readState(vUv);
  float h = c.x;
  float hPrev = c.y;

  // Semi-Lagrangian Rankine vortex advection curves real ripples inward into "drain"
  if (abs(uVortex) > 0.01) {
    vec2 pc = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);
    float hx = max(0.001, uHalfInner + uPillRad);
    float hy = max(0.001, uPillRad);
    vec2 sp = vec2(pc.x / hx, pc.y / hy);
    float r = length(sp);
    if (r > 0.025) {
      float rc = 0.24;
      float vTang = (r / (r * r + rc * rc)) * 0.0038 * uVortex * uFlowSign;
      float vRad = -(0.0018 / (r + 0.26)) * uVortex * uFlowSign;
      vec2 tang = vec2(sp.y / r * hx, -sp.x / r * hy);
      vec2 radDir = vec2(sp.x / r * hx, sp.y / r * hy);
      vec2 velUv = (tang * vTang + radDir * vRad) / vec2(uAspect, 1.0);
      vec2 backUv = clamp(vUv - velUv, uTexel * 0.5, 1.0 - uTexel * 0.5);
      if (evalPillField(backUv) >= SIM_ENV) {
        vec2 adv = readState(backUv);
        h = mix(h, adv.x, 0.72);
        hPrev = mix(hPrev, adv.y, 0.72);
      }
    }
  }

  float hL  = sampleSealedNeighbor(vUv + vec2(-uTexel.x,  0.0),      h);
  float hR  = sampleSealedNeighbor(vUv + vec2( uTexel.x,  0.0),      h);
  float hU  = sampleSealedNeighbor(vUv + vec2( 0.0,       uTexel.y), h);
  float hD  = sampleSealedNeighbor(vUv + vec2( 0.0,      -uTexel.y), h);

  float hUL = sampleSealedNeighbor(vUv + vec2(-uTexel.x,  uTexel.y), h);
  float hUR = sampleSealedNeighbor(vUv + vec2( uTexel.x,  uTexel.y), h);
  float hDL = sampleSealedNeighbor(vUv + vec2(-uTexel.x, -uTexel.y), h);
  float hDR = sampleSealedNeighbor(vUv + vec2( uTexel.x, -uTexel.y), h);

  float avg = (hL + hR + hU + hD) * 0.20 + (hUL + hUR + hDL + hDR) * 0.05;
  float lap = avg - h;
  float next = h + (h - hPrev) * uDamping + lap * uTension;

  for (int i = 0; i < 8; i++) {
    if (i >= uImpulseCount) break;
    vec4 imp = uImpulses[i];
    vec2 diff = (vUv - imp.xy) * vec2(uAspect, 1.0);
    float dist = length(diff);
    float r = max(imp.z, 0.01);
    float q = dist / r;
    if (q < 3.2) {
      float ang = atan(diff.y, diff.x);
      float organic = 1.0 + 0.14 * sin(ang * 2.0 + imp.x * 31.0 + imp.y * 19.0);
      // Elongated silky directional wake (NO harsh bull's-eye circular ring crest!)
      float core = exp(-q * q * 0.62);
      float qC = q - 1.25;
      float crest = exp(-(qC * qC) * 1.8) * 0.06;
      vec2 dirUnit = diff / (dist + 0.0005);
      float dipole = dot(dirUnit, uImpulseDirs[i]) * 0.68 * exp(-q * q * 0.58);
      next += imp.w * organic * (core - crest + dipole);
    }
  }

  next = safeTanh(next * 1.15) * 0.90;
  gl_FragColor = writeState(next, h);
}
`

const LD_WATER_RENDER_BODY = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uWave;
uniform sampler2D uTextMap;    // high-DPI 4x crisp "drain" alpha mask (flipY=true)
uniform sampler2D uGlyphField; // r: mask, g: dist outside letters, b: depth inside letters
uniform vec2 uPadScale;
uniform vec2 uSimSize;
uniform vec2 uSimTexel;
uniform float uAspect;
uniform float uHalfInner;
uniform float uPillRad;
uniform float uTime;
uniform float uThemeMix;
uniform float uMotionScale;
uniform float uPxUv;
uniform float uVortex;
uniform float uSwirlPhase;
uniform float uDrainFront;     // 1.12 (full scoop) -> -0.05 (drained completely inside "drain")
uniform float uDrainActive;    // 0 (resting full pill) -> 1 (draining / refilling / empty)
uniform float uWetness;        // 1 (wet ceramic) -> 0.25 (settled empty sink)
uniform vec2 uHoverShift;      // subtle cursor tilt/parallax sheen
uniform vec2 uDuckPos;         // duck position in pill-centered pc coords
uniform float uDuckAngle;      // heading in radians (CCW from +x)
uniform float uDuckZ;          // 0 (resting on dry scoop) -> 1 (floating high on full water)
uniform float uDuckFloat;      // 0 (dry/grounded) -> 1 (buoyant in water)
uniform vec2 uDuckTilt;        // subtle 3D roll/pitch from waves & curved scoop floor

const float SIM_ENV = 0.40;

float safeTanh(float x) {
  float cx = clamp(x, -10.0, 10.0);
  float e = exp(-2.0 * abs(cx));
  return sign(cx) * (1.0 - e) / (1.0 + e);
}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

// Smooth C1 value noise for organic turbulent fluid sheets (zero grid or sine stripes!)
float fluidNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fluidFbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * fluidNoise(p);
    p = rot * p * 2.04 + vec2(1.7, 9.2);
    a *= 0.48;
  }
  return v;
}

// Physical Rankine vortex + sink velocity field in pill-normalized elliptic coordinates
vec2 rankineFlow(vec2 spP) {
  float r = length(spP);
  if (r < 0.001) return vec2(0.0);
  vec2 radial = spP / r;
  vec2 tang = vec2(radial.y, -radial.x); // clockwise rotation in screen coords
  float rc = 0.24;
  float vTang = 1.65 * r / (r * r + rc * rc); // forced core -> 1/r shearing free vortex
  float vIn = -0.34 / (r + 0.20);             // radial sink suction toward "drain"
  return tang * vTang + radial * vIn;
}

vec2 rot2(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

// Seamless Cartesian swirl-warped dual-phase FBM (ZERO atan seam, ZERO sine pinwheel stripes!)
// Differential 1/r rotation naturally stretches random organic water ripples into long,
// asymmetric, sweeping liquid arcs spiraling gracefully down into the "drain" holes!
float evalVortexSurface(vec2 pc, float dGlyph, float hx, float hy, float t) {
  if (uVortex < 0.002) return 0.0;
  vec2 spP = vec2(pc.x / max(0.001, hx), pc.y / max(0.001, hy));
  float rE = length(spP);

  // Smooth concave funnel depression sloping down toward the black "drain" cutouts
  float funnel = -0.21 * exp(-dGlyph * 4.4) * uVortex;

  // Differential Rankine twist: inner water rotates faster than outer water, creating real spiral arcs!
  float clock = uSwirlPhase * 0.16;
  float p0 = fract(clock);
  float p1 = fract(clock + 0.5);
  float blend = abs(p0 - 0.5) * 2.0;

  // Twist angle grows smoothly inward (log profile = realistic bathtub/sink logarithmic shear)
  float radialTwist = -1.65 * log(rE + 0.22);
  // Radial inward suction pull (shrinks coordinates outward slightly over each phase -> flows IN!)
  float pull0 = 1.0 + p0 * 0.52;
  float pull1 = 1.0 + p1 * 0.52;
  float ang0 = radialTwist + p0 * 1.45 * uVortex;
  float ang1 = radialTwist + p1 * 1.45 * uVortex;

  vec2 uv0 = rot2(spP * vec2(1.18, 0.96), ang0) * pull0;
  vec2 uv1 = rot2(spP * vec2(1.18, 0.96), ang1) * pull1;

  // Anisotropic stretch along curved streamlines so folds read as silky sweeping water sheets
  vec2 dom0 = vec2(uv0.x * 2.6, uv0.y * 1.05) + vec2(0.4, -t * 0.08);
  vec2 dom1 = vec2(uv1.x * 2.6, uv1.y * 1.05) + vec2(3.1, t * 0.08);

  // Subtle organic domain warp keeps every swirl arc non-uniform and photographic
  vec2 w0 = vec2(fluidNoise(dom0 * 0.85) - 0.5, fluidNoise(dom0 * 0.85 + vec2(5.2, 1.3)) - 0.5) * 0.65;
  vec2 w1 = vec2(fluidNoise(dom1 * 0.85) - 0.5, fluidNoise(dom1 * 0.85 + vec2(5.2, 1.3)) - 0.5) * 0.65;

  float n0 = fluidFbm(dom0 + w0);
  float n1 = fluidFbm(dom1 + w1);
  float sheet = mix(n0, n1, blend) - 0.5;

  // Secondary finer silk fold following a slightly tighter inner twist
  float aF0 = -2.25 * log(rE + 0.18) + p0 * 1.85;
  float aF1 = -2.25 * log(rE + 0.18) + p1 * 1.85;
  vec2 f0 = rot2(spP * vec2(1.3, 1.0), aF0) * (1.0 + p0 * 0.68) * vec2(3.8, 1.8);
  vec2 f1 = rot2(spP * vec2(1.3, 1.0), aF1) * (1.0 + p1 * 0.68) * vec2(3.8, 1.8);
  float silk = (mix(fluidNoise(f0), fluidNoise(f1), blend) - 0.5) * (0.45 + 0.55 * exp(-rE * 1.1));

  // Taper amplitude gently at very center so "drain" stays legible and un-garbled
  float mask = smoothstep(0.03, 0.22, rE) * smoothstep(0.0, 0.14, dGlyph) * uVortex;
  return funnel + (sheet * 0.135 + silk * 0.032) * mask;
}

// Organic swirling liquid coastline (ZERO geometric ellipse!):
// Asymmetric curved spiral arms + smooth surface-tension bays pulling clockwise into "drain"!
float evalDrainField(vec2 pc, float dGlyph, float hx, float hy) {
  vec2 spP = vec2(pc.x / max(0.001, hx), pc.y / max(0.001, hy));
  float rE = length(spP);
  float ex = abs(spP.x);
  float ey = abs(spP.y);
  float basePool = pow(pow(max(ex, 0.0001), 2.35) + pow(max(ey, 0.0001), 2.0), 0.45);

  // Rotate coordinates by a clockwise logarithmic swirl so the PUDDLE SHAPE ITSELF spirals!
  float swirlAng = -1.75 * log(rE + 0.22) + uSwirlPhase * 0.30;
  vec2 swP = rot2(spP, swirlAng);

  // Broad domain-warped organic lobes (low-frequency = viscous rounded liquid, zero jagged teeth!)
  vec2 lobeDomain = swP * vec2(1.48, 1.28) + vec2(1.4, -0.8);
  vec2 w = vec2(
    fluidNoise(lobeDomain * 0.85 + vec2(0.2, 3.1)) - 0.5,
    fluidNoise(lobeDomain * 0.85 + vec2(4.7, 1.6)) - 0.5
  ) * 0.78;
  float lobe = (fluidNoise(lobeDomain + w) - 0.5) * 2.0;

  // Asymmetric swirling trailing arms (Cartesian, zero atan seam!)
  // Breaks the ellipse into sweeping curved liquid tongues draining clockwise!
  vec2 dirSw = swP / max(0.001, rE);
  float armBias = (dirSw.x * dirSw.x - dirSw.y * dirSw.y) * 0.46 + dirSw.x * 0.20;

  // Secondary gentle scalloped bay modulation along the receding ceramic contact line
  float bay = (fluidNoise(swP * 2.65 + vec2(2.3, 5.1) + w * 0.5) - 0.5) * 0.62;

  // Clean capsule edge when full -> peels off unevenly into swirling organic shape mid-drain
  float activeAmt = smoothstep(0.02, 0.20, uDrainActive) * (0.42 + 0.58 * uVortex);
  float edgeGrow = smoothstep(1.20, 0.80, uDrainFront);
  float swirlAmp = (lobe * 0.175 + armBias * 0.125 + bay * 0.058) * activeAmt * edgeGrow;

  // Slightly irregular break-up right around d-r-a-i-n before sliding into the letter holes
  float glyphWrap = dGlyph * 1.48 + (lobe * 0.048 + bay * 0.024) * activeAmt;
  float glyphBlend = smoothstep(0.22, 0.76, basePool);
  return mix(glyphWrap, basePool + swirlAmp, glyphBlend);
}

// Photographic studio reflection dome (soft overhead ceiling, dark negative-fill side bands, window glint)
// Makes colorless clear water unmistakably glassy and physical instead of pastel cyan paint!
vec3 envStudio(vec3 R, float lightMix) {
  vec3 dir = normalize(R);
  // Base clean studio environment: crisp alabaster-grey dome (light) vs deep obsidian room (dark)
  float up = clamp(dir.z * 0.5 + 0.5, 0.0, 1.0);
  vec3 lEnv = mix(vec3(0.90, 0.92, 0.94), vec3(0.995, 0.998, 1.0), smoothstep(0.24, 0.88, up));
  vec3 dEnv = mix(vec3(0.08, 0.095, 0.11), vec3(0.42, 0.48, 0.54), smoothstep(0.26, 0.88, up));

  // Primary overhead rectangular softbox diffuser
  float box1 = smoothstep(0.58, 0.92, dot(dir, normalize(vec3(-0.34, 0.46, 0.82))));
  // Secondary narrow rim strip on lower-right curve for macro water sheen
  float box2 = smoothstep(0.76, 0.95, dot(dir, normalize(vec3(0.58, -0.44, 0.68))));
  // Crisp studio negative-fill contrast ribbons so live hover waves read unmistakably!
  float baffle = smoothstep(0.58, 0.92, dot(dir, normalize(vec3(-0.18, -0.78, 0.56))));
  float sideDark = smoothstep(0.64, 0.94, dot(dir, normalize(vec3(0.84, 0.16, 0.50))));

  lEnv = mix(lEnv, vec3(0.36, 0.41, 0.46), baffle * 0.66);
  lEnv = mix(lEnv, vec3(0.50, 0.56, 0.61), sideDark * 0.42);
  lEnv = mix(lEnv, vec3(1.0), box1 * 0.96 + box2 * 0.80);

  dEnv = mix(dEnv, vec3(0.010, 0.015, 0.022), baffle * 0.62);
  dEnv = mix(dEnv, vec3(0.92, 0.95, 0.98), box1 * 0.86);
  dEnv = mix(dEnv, vec3(0.74, 0.82, 0.88), box2 * 0.64);

  return mix(dEnv, lEnv, lightMix);
}

// ── Mini 3D Rubber Duck SDF (Standing low 3/4 side-profile sculpture!) ──
float duckSmin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float duckEllip(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 0.0001);
}

// Returns vec2(signedDist, matId): 0 = sunny rubber yellow, 1 = warm orange bill, 2 = glossy dark eye
vec2 mapDuck(vec3 q) {
  // Plump upright body resting cleanly on water/porcelain
  float dBody = duckEllip(q - vec3(-0.08, 0.0, 0.28), vec3(0.76, 0.50, 0.40));
  // Softly flatten belly bottom so dry duck rests squarely on the sink floor
  dBody = -duckSmin(-dBody, q.z + 0.02 - 0.14 * uDuckFloat, 0.09);

  // Cute sculpted upturned tail tip (graceful low sweep, never bulky!)
  vec3 tp = q - vec3(-0.74, 0.0, 0.48);
  float tc = cos(-0.62), ts = sin(-0.62);
  vec3 tpRot = vec3(tp.x * tc - tp.z * ts, tp.y, tp.x * ts + tp.z * tc);
  float dTail = duckEllip(tpRot, vec3(0.38, 0.21, 0.135));
  float dYellow = duckSmin(dBody, dTail, 0.20);

  // Sculpted tucked side wings hugging both flanks (clearly visible in side view!)
  vec3 wp = vec3(q.x + 0.12, abs(q.y) - 0.46, q.z - 0.36);
  float wc = cos(-0.22), ws = sin(-0.22);
  vec3 wpRot = vec3(wp.x * wc - wp.z * ws, wp.y, wp.x * ws + wp.z * wc);
  float dWing = duckEllip(wpRot, vec3(0.48, 0.14, 0.22));
  dYellow = duckSmin(dYellow, dWing, 0.08);

  // Curving chest/neck rising proudly into plump round head
  float dNeck = duckEllip(q - vec3(0.32, 0.0, 0.58), vec3(0.34, 0.33, 0.35));
  dYellow = duckSmin(dYellow, dNeck, 0.20);
  float dHead = length(q - vec3(0.36, 0.0, 1.00)) - 0.43;
  dYellow = duckSmin(dYellow, dHead, 0.13);

  // Iconic rounded tangerine-orange duck bill jutting forward (+x) in profile!
  vec3 bp = q - vec3(0.84, 0.0, 0.90);
  float bc = cos(0.10), bs = sin(0.10);
  vec3 bpRot = vec3(bp.x * bc - bp.z * bs, bp.y, bp.x * bs + bp.z * bc);
  float dBillTop = duckEllip(bpRot, vec3(0.30, 0.21, 0.092));
  float dBillBot = duckEllip(q - vec3(0.77, 0.0, 0.81), vec3(0.22, 0.185, 0.075));
  float dBill = duckSmin(dBillTop, dBillBot, 0.055);

  // Two glossy dark bead eyes peeking cleanly on the sides of the head
  vec3 ep = vec3(q.x - 0.56, abs(q.y) - 0.33, q.z - 1.08);
  float dEye = length(ep) - 0.078;

  vec2 res = vec2(dYellow, 0.0);
  if (dBill < res.x) res = vec2(dBill, 1.0);
  if (dEye < res.x) res = vec2(dEye, 2.0);
  return res;
}

vec3 calcDuckNormal(vec3 p) {
  float e = 0.0045;
  vec2 k = vec2(1.0, -1.0);
  return normalize(
    k.xyy * mapDuck(p + k.xyy * e).x +
    k.yyx * mapDuck(p + k.yyx * e).x +
    k.yxy * mapDuck(p + k.yxy * e).x +
    k.xxx * mapDuck(p + k.xxx * e).x
  );
}

// Soft 4-tap SDF crevice ambient occlusion (neck fold, under bill, wing tuck, tail dip!)
float calcDuckAO(vec3 p, vec3 n) {
  float occ = 0.0;
  float sca = 1.0;
  for (int i = 1; i <= 4; i++) {
    float h = 0.045 * float(i);
    float d = mapDuck(p + h * n).x;
    occ += max(0.0, h - d) * sca;
    sca *= 0.68;
  }
  return clamp(1.0 - 1.95 * occ, 0.42, 1.0);
}

// Rotates a point between worldXY and duck-local frame (Z yaw + gentle pitch/roll tilt)
vec3 toDuckLocal(vec3 p) {
  float ca = cos(-uDuckAngle), sa = sin(-uDuckAngle);
  vec3 r = vec3(p.x * ca - p.y * sa, p.x * sa + p.y * ca, p.z);
  float rx = uDuckTilt.x, ry = uDuckTilt.y;
  float cx = cos(rx), sx = sin(rx);
  float cy = cos(ry), sy = sin(ry);
  vec3 r1 = vec3(r.x, r.y * cx - r.z * sx, r.y * sx + r.z * cx);
  return vec3(r1.x * cy + r1.z * sy, r1.y, -r1.x * sy + r1.z * cy);
}

vec3 toDuckWorldDir(vec3 d) {
  float rx = -uDuckTilt.x, ry = -uDuckTilt.y;
  float cy = cos(ry), sy = sin(ry);
  float cx = cos(rx), sx = sin(rx);
  vec3 r1 = vec3(d.x * cy + d.z * sy, d.y, -d.x * sy + d.z * cy);
  vec3 r2 = vec3(r1.x, r1.y * cx - r1.z * sx, r1.y * sx + r1.z * cx);
  float ca = cos(uDuckAngle), sa = sin(uDuckAngle);
  return normalize(vec3(r2.x * ca - r2.y * sa, r2.x * sa + r2.y * ca, r2.z));
}

float sdPill(vec2 pc, vec2 halfInner, float rad) {
  vec2 q = abs(pc) - halfInner;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
}

float evalPillField(vec2 uv) {
  vec2 pc = vec2((uv.x - 0.5) * uAspect, uv.y - 0.5);
  float d = sdPill(pc, vec2(uHalfInner, 0.0), uPillRad);
  return 0.5 - 0.5 * safeTanh(d * 11.0);
}

// True C-infinity parabolic "ice-cream scoop" cavity matching EXACT capsule perimeter:
// t^2 = y^2 / R^2 cancels |y| completely (ZERO centerline crease!), curving deeply & continuously
// inward from ALL sides (top, bottom, left cap, right cap) with zero flat floor shelf!
float evalScoopDepth(vec2 pc) {
  float d = sdPill(pc, vec2(uHalfInner, 0.0), uPillRad);
  float q = clamp(-d / max(0.001, uPillRad), 0.0, 1.0);
  float t = 1.0 - q;
  float zArc = 1.0 - t * t;
  float hx = max(0.001, uHalfInner + uPillRad);
  float hy = max(0.001, uPillRad);
  vec2 ep = pc / vec2(hx, hy);
  float zDish = clamp(1.0 - dot(ep, ep), 0.0, 1.0);
  return zArc * (0.68 + 0.32 * zDish);
}

vec3 sampleGlyph(vec2 btnUv) {
  return texture2D(uGlyphField, clamp(btnUv, 0.0, 1.0)).rgb;
}

#ifdef PACKED_16
float unpackSigned(vec2 p) {
  return (p.x + p.y / 255.0) * 2.0 - 1.0;
}
float readWaveRaw(vec2 uv) {
  vec4 s = texture2D(uWave, clamp(uv, uSimTexel * 0.5, 1.0 - uSimTexel * 0.5));
  return unpackSigned(s.rg);
}
float sampleWave(vec2 uv) {
  vec2 st = uv * uSimSize - 0.5;
  vec2 i = floor(st);
  vec2 f = fract(st);
  vec2 base = (i + 0.5) * uSimTexel;
  float a = readWaveRaw(base);
  float b = readWaveRaw(base + vec2(uSimTexel.x, 0.0));
  float c = readWaveRaw(base + vec2(0.0, uSimTexel.y));
  float d = readWaveRaw(base + uSimTexel);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
#else
float sampleWave(vec2 uv) {
  vec2 minUv = 0.5 / uSimSize;
  vec2 maxUv = 1.0 - minUv;
  vec2 px = uv * uSimSize - 0.5;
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
  vec2 uv0 = (i - 0.5 + w1 / g0) / uSimSize;
  vec2 uv1 = (i + 1.5 + w3 / g1) / uSimSize;

  float s00 = texture2D(uWave, clamp(vec2(uv0.x, uv0.y), minUv, maxUv)).r;
  float s10 = texture2D(uWave, clamp(vec2(uv1.x, uv0.y), minUv, maxUv)).r;
  float s01 = texture2D(uWave, clamp(vec2(uv0.x, uv1.y), minUv, maxUv)).r;
  float s11 = texture2D(uWave, clamp(vec2(uv1.x, uv1.y), minUv, maxUv)).r;

  return mix(mix(s11, s01, g0.x), mix(s10, s00, g0.x), g0.y);
}
#endif

float sampleWaveMasked(vec2 uv, float hCenter) {
  vec2 cuv = clamp(uv, uSimTexel * 0.5, 1.0 - uSimTexel * 0.5);
  if (evalPillField(cuv) < SIM_ENV) {
    return hCenter;
  }
  return sampleWave(cuv);
}

float ambientSwell(vec2 p, float t) {
  float w = 0.0;
  w += sin(dot(p, vec2( 2.6,  1.2)) + t * 0.78) * 0.36;
  w += sin(dot(p, vec2(-2.0,  2.8)) - t * 0.62) * 0.30;
  w += sin(dot(p, vec2( 4.6, -3.1)) + t * 1.02) * 0.16;
  w += cos(dot(p, vec2(-4.1, -2.2)) + t * 0.85) * 0.12;
  return w;
}

float causticWeb(vec2 p, float t) {
  vec2 v = p;
  float acc = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i + 1);
    float ph = t * (0.42 + fi * 0.09);
    v = vec2(
      v.x + sin(v.y * 1.25 + ph) * 0.58,
      v.y + cos(v.x * 1.18 - ph * 0.82) * 0.58
    );
    float c = abs(sin(v.x) * sin(v.y));
    acc += 1.0 / (1.0 + c * 7.5);
  }
  return pow(clamp(acc * 0.35, 0.0, 1.0), 2.35);
}

void main() {
  float t = uTime * uMotionScale;
  vec2 pc = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);
  vec2 p = vec2(vUv.x * uAspect, vUv.y) * 1.45;
  vec2 btnUv = (vUv - 0.5) * uPadScale + 0.5;
  float dPill = sdPill(pc, vec2(uHalfInner, 0.0), uPillRad);
  float aa = max(uPxUv * 1.5, 0.0034);

  // Solid, razor-clean machined capsule vessel (ZERO melted/bumpy rim distortion!)
  float outerMask = 1.0 - smoothstep(-aa, aa, dPill);

  // Key studio lighting matching concave ice-cream-scoop optics (top-left light -> shadow top-left inside)
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L1 = normalize(vec3(-0.46, 0.62, 0.64));
  vec3 H1 = normalize(L1 + V);
  vec3 L2 = normalize(vec3(0.55, -0.58, 0.60));
  vec3 H2 = normalize(L2 + V);

  // ── 1. Premium 3-Tier Gaussian Studio Shadow (Contact + Key + Atmospheric Penumbra) ──
  // Decays exponentially strictly inside canvas padding (zero cloudy halo, zero clipping edge!)
  float dSh0 = max(0.0, sdPill(pc - vec2(0.0, -0.007), vec2(uHalfInner, 0.0), uPillRad));
  float dSh1 = max(0.0, sdPill(pc - vec2(0.003, -0.026), vec2(uHalfInner, 0.0), uPillRad));
  float dSh2 = max(0.0, sdPill(pc - vec2(0.004, -0.048), vec2(uHalfInner, 0.0), uPillRad));
  float shContact = exp(-pow(dSh0 / 0.017, 1.45));
  float shMid = exp(-pow(dSh1 / 0.046, 1.65));
  float shBroad = exp(-pow(dSh2 / 0.092, 1.85));

  float lExtSh = clamp(shContact * 0.112 + shMid * 0.072 + shBroad * 0.042, 0.0, 0.21);
  float dExtSh = clamp(shContact * 0.42 + shMid * 0.28 + shBroad * 0.18, 0.0, 0.68);
  float extShadowA = mix(dExtSh, lExtSh, uThemeMix) * (1.0 - outerMask);

  // Subtle top-edge ceramic bounce lift separating porcelain cleanly from canvas
  float dHi = max(0.0, sdPill(pc - vec2(-0.004, 0.012), vec2(uHalfInner, 0.0), uPillRad));
  float extLightA = exp(-pow(dHi / 0.024, 1.6)) * (1.0 - outerMask) * mix(0.022, 0.55, uThemeMix);
  vec3 extLightCol = mix(vec3(0.32, 0.36, 0.42), vec3(1.0), uThemeMix);
  vec3 extShCol = mix(vec3(0.008, 0.012, 0.020), vec3(0.08, 0.10, 0.14), uThemeMix);

  if (outerMask <= 0.001) {
    vec3 outP = extShCol * extShadowA + extLightCol * extLightA * (1.0 - extShadowA);
    float outA = extShadowA + extLightA * (1.0 - extShadowA);
    gl_FragColor = outA < 0.001 ? vec4(0.0) : vec4(outP, outA);
    return;
  }

  // ── 2. Live Wave Simulation & Razor-Crisp Beaded Water Puddle Geometry ──
  float simC = sampleWave(vUv);
  vec2 wEps = uSimTexel * 1.85;
  float simL = sampleWaveMasked(vUv - vec2(wEps.x, 0.0), simC);
  float simR = sampleWaveMasked(vUv + vec2(wEps.x, 0.0), simC);
  float simD = sampleWaveMasked(vUv - vec2(0.0, wEps.y), simC);
  float simU = sampleWaveMasked(vUv + vec2(0.0, wEps.y), simC);
  vec2 simGrad = vec2(simR - simL, simU - simD);
  float simLap = (simL + simR + simU + simD) * 0.25 - simC;

  float ambStep = 0.024;
  float ambC = ambientSwell(p * 1.85, t);
  float ambR = ambientSwell((p + vec2(ambStep, 0.0)) * 1.85, t);
  float ambU = ambientSwell((p + vec2(0.0, ambStep)) * 1.85, t);
  vec2 ambGrad = vec2(ambR - ambC, ambU - ambC) / ambStep * 0.038 * (0.35 + 0.65 * uMotionScale);

  vec3 gRaw = sampleGlyph(btnUv);
  float dGlyph = gRaw.g;
  float hx = max(0.001, uHalfInner + uPillRad);
  float hy = max(0.001, uPillRad);
  vec2 spP = vec2(pc.x / hx, pc.y / hy);
  float rE = length(spP);
  float angE = atan(spP.y, spP.x);

  // Silky smooth capsule-to-spiral-to-glyph puddle (wraps around d-r-a-i-n, ZERO oval slicing!)
  float drainField = evalDrainField(pc, dGlyph, hx, hy);

  // Water hugs snugly inside the sculpted rim bevel
  float innerRimDist = dPill + uPillRad * 0.022;
  float basinWaterClip = 1.0 - smoothstep(-aa * 1.4, aa * 1.4, innerRimDist);

  // RAZOR-CRISP beaded surface-tension water edge (~1.5px transition — ZERO blurry airbrush halo!)
  float edgeW = max(uPxUv * 4.5, 0.0085);
  float sheetMask = uDrainActive > 0.002
    ? 1.0 - smoothstep(uDrainFront - edgeW, uDrainFront + edgeW * 0.4, drainField)
    : 1.0;
  float waterMask = basinWaterClip * sheetMask;

  // Distance inward from receding water edge (0 right at beaded rim -> >0 deep inside puddle)
  float edgeIn = max(0.0, uDrainFront - drainField);
  // Steep convex liquid-bead curl over the outermost band (exact normal from organic drainField gradient!)
  float beadBand = uDrainActive > 0.002
    ? exp(-pow(edgeIn / 0.036, 1.85)) * sheetMask
    : 0.0;
  vec2 fDir = vec2(0.0);
  if (uDrainActive > 0.002 && abs(uDrainFront - drainField) < 0.16) {
    float fdEps = 0.008;
    float dfL = evalDrainField(pc - vec2(fdEps, 0.0), sampleGlyph((vUv - vec2(fdEps / uAspect, 0.0) - 0.5) * uPadScale + 0.5).g, hx, hy);
    float dfR = evalDrainField(pc + vec2(fdEps, 0.0), sampleGlyph((vUv + vec2(fdEps / uAspect, 0.0) - 0.5) * uPadScale + 0.5).g, hx, hy);
    float dfD = evalDrainField(pc - vec2(0.0, fdEps), sampleGlyph((vUv - vec2(0.0, fdEps) - 0.5) * uPadScale + 0.5).g, hx, hy);
    float dfU = evalDrainField(pc + vec2(0.0, fdEps), sampleGlyph((vUv + vec2(0.0, fdEps) - 0.5) * uPadScale + 0.5).g, hx, hy);
    vec2 g = vec2(dfR - dfL, dfU - dfD);
    float fdLen = length(g);
    fDir = fdLen > 0.0001 ? g / fdLen : vec2(0.0);
  }

  // Physically advected Rankine vortex surface normal (zero cartoon sine pinwheels!)
  float vEps = 0.015;
  float vL = evalVortexSurface(pc - vec2(vEps, 0.0), sampleGlyph((vUv - vec2(vEps / uAspect, 0.0) - 0.5) * uPadScale + 0.5).g, hx, hy, t);
  float vR = evalVortexSurface(pc + vec2(vEps, 0.0), sampleGlyph((vUv + vec2(vEps / uAspect, 0.0) - 0.5) * uPadScale + 0.5).g, hx, hy, t);
  float vD = evalVortexSurface(pc - vec2(0.0, vEps), sampleGlyph((vUv - vec2(0.0, vEps) - 0.5) * uPadScale + 0.5).g, hx, hy, t);
  float vU = evalVortexSurface(pc + vec2(0.0, vEps), sampleGlyph((vUv + vec2(0.0, vEps) - 0.5) * uPadScale + 0.5).g, hx, hy, t);
  vec2 vGrad = vec2(vR - vL, vU - vD) / (vEps * 2.0);
  float vLap = (vL + vR + vD + vU) * 0.25 - evalVortexSurface(pc, dGlyph, hx, hy, t);

  vec3 Nwater = normalize(vec3(
    -simGrad * 5.2 - ambGrad * 1.1 - vGrad * 2.25 + fDir * beadBand * 1.02,
    1.0
  ));

  // ── 3. Exact Spherical Concave Ice-Cream-Scoop Ceramic Sink Basin ──
  // C1-smooth stadium-hemisphere normal: Nbowl.y sweeps linearly rim-to-rim (-0.95..+0.95),
  // ZERO horizontal midline stripe, ZERO flat center shelf, deeply curved from ALL 4 sides!
  float sd0 = evalScoopDepth(pc);
  vec2 cAxis = vec2(clamp(pc.x, -uHalfInner, uHalfInner), 0.0);
  vec2 vCap = (pc - cAxis) / max(0.001, uPillRad);
  vec2 vEll = pc / vec2(hx, hy);
  vec2 bowlXY = vCap * 0.80 + vEll * 0.16;
  float bLen = length(bowlXY);
  if (bLen > 0.94) bowlXY *= (0.94 / bLen);
  // Concave inward wall normal: top faces down (-y), left cap faces right (+x), bottom faces up (+y)
  vec3 Nbowl = vec3(-bowlXY, sqrt(max(0.04, 1.0 - dot(bowlXY, bowlXY))));
  float wallDist = clamp(length(vCap), 0.0, 1.0);

  // Overhead studio key light (top-left) illuminates bottom-right curved wall & deeply shades top-left
  vec3 Lbowl = normalize(vec3(-0.36, 0.72, 0.59));
  vec3 Hbowl = normalize(Lbowl + V);
  float ndl = dot(Nbowl, Lbowl);
  float shade = clamp((ndl + 0.50) / 1.50, 0.0, 1.0);

  // Pure smooth photographic concave shading across ENTIRE height & both rounded caps!
  float deepShadow = pow(1.0 - shade, 1.38);
  float softBounce = pow(shade, 1.45);
  // Subtle omnidirectional rim-depth AO curling inward from ALL 360° sides (caps + straight walls)
  float rimDepthAO = pow(wallDist, 2.2) * 0.65 + pow(clamp(length(vEll), 0.0, 1.0), 2.4) * 0.35;
  // Soft inner bevel cast shadow strictly tucked right inside the upper-left carved cutout edge
  float innerCutAO = smoothstep(-0.045, 0.0, dPill) * clamp(dot(normalize(vCap + vec2(0.0001)), normalize(Lbowl.xy)) * 0.5 + 0.5, 0.0, 1.0);

  // Fine smooth porcelain glaze grain
  float ceramicMicro = (fluidNoise(pc * 48.0) - 0.5) * 0.004;
  // Crisp thin bevel right at the outer cutout lip (0 inside basin -> 1 at dPill=0 rim!)
  vec2 lipDir = normalize(vCap + vec2(0.0001));
  float lipMask = smoothstep(-0.022, 0.0, dPill);
  float lipLight = lipMask * smoothstep(0.10, 0.92, dot(-lipDir, normalize(Lbowl.xy)));
  float lipShade = lipMask * smoothstep(0.10, 0.92, dot(lipDir, normalize(Lbowl.xy)));

  // Light Mode: deep sculptural satin porcelain ice-cream scoop carved straight out of #FAFAFA
  vec3 lScoop = vec3(0.878, 0.890, 0.905);
  lScoop -= vec3(0.355, 0.372, 0.396) * deepShadow;
  lScoop += vec3(0.108, 0.112, 0.116) * softBounce;
  lScoop -= vec3(0.088, 0.095, 0.108) * rimDepthAO;
  lScoop -= vec3(0.090, 0.098, 0.112) * innerCutAO * 0.55;
  float lBowlSheen = pow(max(dot(Nbowl, Hbowl), 0.0), 5.0) * (0.35 + 0.65 * wallDist) * (0.65 + 0.35 * uWetness);
  lScoop += vec3(1.0) * lBowlSheen * 0.055;
  lScoop += vec3(ceramicMicro);
  lScoop -= vec3(0.085, 0.092, 0.106) * lipShade * 0.52;
  lScoop = mix(lScoop, vec3(0.995, 0.998, 1.0), lipLight * 0.72);
  lScoop *= (1.0 - uWetness * 0.015 * sd0);

  // Dark Mode: deeply carved satin obsidian / slate sink basin with smooth curved bounce
  vec3 dScoop = vec3(0.168, 0.180, 0.200);
  dScoop -= vec3(0.138, 0.148, 0.164) * deepShadow;
  dScoop += vec3(0.130, 0.143, 0.162) * softBounce;
  dScoop -= vec3(0.044, 0.048, 0.056) * rimDepthAO;
  dScoop -= vec3(0.036, 0.040, 0.048) * innerCutAO * 0.55;
  float dBowlSheen = pow(max(dot(Nbowl, Hbowl), 0.0), 5.0) * (0.35 + 0.65 * wallDist) * (0.65 + 0.35 * uWetness);
  dScoop += vec3(0.80, 0.88, 0.96) * dBowlSheen * 0.075;
  dScoop += vec3(ceramicMicro * 0.45);
  dScoop -= vec3(0.048, 0.052, 0.060) * lipShade * 0.60;
  dScoop = mix(dScoop, vec3(0.42, 0.47, 0.53), lipLight * 0.58);

  vec3 basinCol = mix(clamp(dScoop, 0.0, 1.0), clamp(lScoop, 0.0, 1.0), uThemeMix);

  // Tight, directional contact shadow hugging the bottom-right outer edge of the water bead
  if (uDrainActive > 0.002 && waterMask < 0.99 && sheetMask < 0.95) {
    float outDist = max(0.0, drainField - uDrainFront);
    float lightBias = clamp(dot(fDir, -L1.xy) * 0.65 + 0.55, 0.15, 1.0);
    float contactSh = exp(-pow(outDist / 0.026, 1.6)) * lightBias * (1.0 - sheetMask);
    basinCol *= (1.0 - contactSh * mix(0.32, 0.13, uThemeMix));
  }

  // ── 4. Deep Carved 3D "drain" Sink Holes (All Depth Inside Cutout, Zero White Rim, Locked Width!) ──
  // Refract gently with wave/ripple slope ONLY (exclude symmetric bead/funnel stretch so text width never shifts!)
  vec2 refrBase = clamp((-simGrad * 0.011 - ambGrad * 0.007 - vGrad * 0.0018), vec2(-0.0036), vec2(0.0036)) * waterMask;
  vec2 gUv = clamp(btnUv + refrBase, 0.0, 1.0);
  float glyphAlpha = texture2D(uTextMap, gUv).a;
  float innerDepth = sampleGlyph(gUv).b;

  // Smooth continuous 3D recessed hole wall via inner SDF gradient (ZERO discrete stepped bands!)
  vec2 gEps = vec2(0.0045, 0.0135);
  float dL = sampleGlyph(clamp(gUv - vec2(gEps.x, 0.0), 0.0, 1.0)).b;
  float dR = sampleGlyph(clamp(gUv + vec2(gEps.x, 0.0), 0.0, 1.0)).b;
  float dD = sampleGlyph(clamp(gUv - vec2(0.0, gEps.y), 0.0, 1.0)).b;
  float dU = sampleGlyph(clamp(gUv + vec2(0.0, gEps.y), 0.0, 1.0)).b;
  // Normalize aspect so curved bowls (d, r, a, i dot) shade symmetrically without stretching
  vec2 wGrad = vec2((dR - dL) * (uAspect * 0.45), dU - dD);
  float wLen = length(wGrad);
  vec2 wDir = wLen > 0.001 ? wGrad / wLen : vec2(0.0);

  // Inner wall faces inward toward center: bottom-right wall faces top-left light L1 (dot > 0 -> lit!)
  float wallLight = clamp(dot(wDir, normalize(L1.xy)) * 0.5 + 0.5, 0.0, 1.0);
  float rimBand = 1.0 - smoothstep(0.0, 0.58, innerDepth);
  float litInnerWall = pow(wallLight, 1.65) * rimBand;
  float shadowWall = pow(1.0 - wallLight, 1.35) * rimBand;
  float shaftDepth = smoothstep(0.02, 0.68, innerDepth);

  vec3 lHoleLitWall = vec3(0.40, 0.43, 0.47);
  vec3 lHoleMid     = vec3(0.088, 0.098, 0.112);
  vec3 lHoleAbyss   = vec3(0.006, 0.008, 0.011);

  vec3 dHoleLitWall = vec3(0.28, 0.32, 0.37);
  vec3 dHoleMid     = vec3(0.062, 0.072, 0.085);
  vec3 dHoleAbyss   = vec3(0.004, 0.006, 0.008);

  vec3 lHole = mix(lHoleMid, lHoleLitWall, litInnerWall);
  lHole = mix(lHole, lHoleAbyss, clamp(shaftDepth * 0.88 + shadowWall * 0.72, 0.0, 1.0));

  vec3 dHole = mix(dHoleMid, dHoleLitWall, litInnerWall);
  dHole = mix(dHole, dHoleAbyss, clamp(shaftDepth * 0.90 + shadowWall * 0.76, 0.0, 1.0));

  vec3 holeCol = mix(dHole, lHole, uThemeMix);

  // Soft downward cavity slope AO strictly darkening the porcelain rim leading into the holes (zero white halo!)
  float holeAO = exp(-dGlyph * 15.0) * (1.0 - glyphAlpha) * (0.34 + 0.24 * uWetness);
  basinCol *= (1.0 - holeAO * mix(0.34, 0.145, uThemeMix));

  basinCol = mix(basinCol, holeCol, glyphAlpha);

  // ── 5. Colorless Crystal Clear Water + Studio Environment Reflections ──
  vec3 finalCol = basinCol;
  if (waterMask > 0.002) {
    float textProtect = 1.0 - glyphAlpha * 0.94; // keep "drain" crisp, solid black, never washed white!
    // Ultra-clear crystalline water over white porcelain (zero dull grey wash!)
    float depthAmt = mix(0.22, 0.88, 1.0 - sd0 * 0.70) * textProtect;
    vec3 lAbsorb = mix(vec3(1.0), vec3(0.966, 0.980, 0.986), depthAmt);
    vec3 dAbsorb = mix(vec3(1.0), vec3(0.92, 0.95, 0.97), depthAmt * 0.28);
    vec3 wCol = basinCol * mix(dAbsorb, lAbsorb, uThemeMix);

    // Delicate refracted shadow + bright optical caustics cast on porcelain floor
    vec2 caustUv = pc * 7.8 + Nwater.xy * 1.15 + vec2(t * 0.06, -t * 0.04);
    float cFocus = causticWeb(caustUv, t * 0.8) * 0.55;
    float focusCurv = clamp((-simLap * 30.0 - vLap * 34.0), -0.58, 0.78);
    float caustNet = clamp(focusCurv * 0.52 + (cFocus - 0.14) * 0.36, -0.22, 0.54) * textProtect;
    wCol *= (1.0 - max(-caustNet, 0.0) * mix(0.24, 0.26, uThemeMix));
    wCol += mix(vec3(0.84, 0.89, 0.92), vec3(1.0), uThemeMix) * max(caustNet, 0.0) * mix(0.32, 0.22, uThemeMix);

    // True studio-room Fresnel reflection (quiet flat glass -> crisp silver waves on hover!)
    vec3 R = reflect(-V, Nwater);
    vec3 envCol = envStudio(R, uThemeMix);
    float cosTheta = max(Nwater.z, 0.0);
    float slopeTilt = clamp(1.0 - cosTheta, 0.0001, 1.0);
    float fresnel = 0.028 + 0.972 * pow(slopeTilt, 3.0);
    float slopeBoost = smoothstep(0.012, 0.20, slopeTilt);
    float reflMix = clamp(fresnel * mix(0.98, 0.78, uThemeMix) + slopeBoost * mix(0.56, 0.42, uThemeMix), 0.0, 0.82);
    wCol = mix(wCol, envCol, reflMix * textProtect);

    // Crisp silky studio speculars on curved crests & convex liquid bead (never washing text!)
    float ndh1 = max(dot(Nwater, H1), 0.0001);
    float ndh2 = max(dot(Nwater, H2), 0.0001);
    float specCrisp = pow(ndh1, 130.0) * 0.68 * textProtect;
    float specRim = pow(ndh2, 55.0) * 0.32 * textProtect;
    float beadHi = beadBand * smoothstep(-0.35, 0.85, dot(-fDir, L1.xy)) * 0.78 * textProtect;
    float beadDark = beadBand * smoothstep(-0.10, 0.85, dot(fDir, L1.xy)) * 0.20 * textProtect;
    wCol *= (1.0 - beadDark * mix(0.44, 0.28, uThemeMix));
    wCol = mix(wCol, vec3(1.0), clamp(beadHi * mix(0.58, 0.78, uThemeMix), 0.0, 0.80));
    wCol += vec3(1.0) * (specCrisp * 0.88 + specRim * (0.4 + 0.6 * slopeBoost));

    // Ultra-subtle natural water-to-ceramic contact rim inside outer wall
    float innerWallMeniscus = (1.0 - smoothstep(-0.068, 0.0, innerRimDist)) * basinWaterClip;
    wCol *= (1.0 - innerWallMeniscus * mix(0.18, 0.065, uThemeMix));

    // Smooth photographic shoulder (no chalky blown clipping)
    wCol = wCol / (1.0 + max(wCol - 0.90, 0.0) * 0.55);
    finalCol = mix(basinCol, clamp(wCol, 0.0, 1.0), waterMask);
  }

  // ── 6. Miniature 3D Rubber Duck (Standing low 3/4 side view, riding live waves!) ──
  float dScale = max(0.001, uPillRad * 0.258 * (0.91 + 0.16 * uDuckZ));
  // Anchor belly waterline slightly below duck center so standing head rises naturally above uDuckPos
  vec2 duckVisualCenter = uDuckPos + vec2(0.0, dScale * (0.34 + 0.22 * uDuckZ));
  vec2 duckDelta = pc - duckVisualCenter;
  float duckBound = uPillRad * 0.92;
  if (dot(duckDelta, duckDelta) < duckBound * duckBound) {
    // 6a. Real grounded contact shadow + downward cast drop shadow beneath duck!
    // Tight occlusion shadow right under belly seam (anchors duck down on water/porcelain)
    vec2 scD = (pc - (uDuckPos + vec2(0.002, -0.008))) / dScale;
    float scR = length(scD * vec2(0.88, 2.55));
    float bellyContact = exp(-pow(max(0.0, scR - 0.32) / 0.24, 1.8)) * mix(0.42, 0.20, uDuckZ);
    // Softer directional shadow falling lower-right onto the concave scoop floor
    vec2 shOffWorld = vec2(0.012, -0.034) * (0.28 + 0.95 * uDuckZ);
    vec2 shD = (pc - (uDuckPos + shOffWorld)) / dScale;
    float shR = length(shD * vec2(0.82, 2.15));
    float shSoft = mix(0.32, 0.62, uDuckZ);
    float dropSh = exp(-pow(max(0.0, shR - 0.30) / shSoft, 1.65)) * mix(0.34, 0.20, uDuckZ);
    float totalDuckSh = clamp((bellyContact + dropSh * 0.85) * mix(1.38, 1.0, uThemeMix), 0.0, 0.62) * outerMask;
    finalCol *= (1.0 - totalDuckSh);

    // 6b. Minimal ultra-soft feathered waterline gradient (ZERO hard ring or oval outline!)
    if (waterMask > 0.06 && uDuckFloat > 0.04) {
      vec2 wlD = (pc - (uDuckPos + vec2(0.0, 0.015 * dScale))) / dScale;
      float fpR = length(wlD * vec2(0.96, 2.55));
      // Broad soft diffused tension gradient fading smoothly from belly outward to zero
      float softGlow = exp(-pow(max(0.0, fpR - 0.52) / 0.42, 2.0)) * mix(0.08, 0.14, uThemeMix);
      float softSub = exp(-pow(max(0.0, fpR - 0.25) / 0.34, 2.0)) * mix(0.07, 0.035, uThemeMix);
      float menFade = uDuckFloat * waterMask;
      finalCol *= (1.0 - softSub * menFade);
      finalCol = mix(finalCol, mix(vec3(0.84, 0.90, 0.95), vec3(1.0), uThemeMix), softGlow * menFade);
    }

    // 6c. Low 3/4 side-profile orthographic SDF raymarch (elev = ~20° above water!)
    // Iconic rubber duck silhouette: standing head, protruding bill, side eye, wing & upturned tail!
    float elev = 0.35;
    float ce = cos(elev), se = sin(elev);
    vec3 camRight = vec3(1.0, 0.0, 0.0);
    vec3 camUp = vec3(0.0, -se, ce);
    vec3 camFwd = vec3(0.0, -ce, -se);
    vec2 duckS = duckDelta / dScale;
    vec3 roW = vec3(0.0, 0.0, 0.54) - camFwd * 2.8 + camRight * duckS.x + camUp * duckS.y;
    vec3 qRo = toDuckLocal(roW);
    vec3 qRd = normalize(toDuckLocal(camFwd));

    float rayT = 0.0;
    float minD = 999.0;
    float hitMat = -1.0;
    vec3 hitP = vec3(0.0);
    vec3 bestP = qRo;
    float bestMat = 0.0;
    for (int i = 0; i < 34; i++) {
      vec3 q = qRo + qRd * rayT;
      vec2 m = mapDuck(q);
      if (m.x < minD) {
        minD = m.x;
        bestP = q;
        bestMat = m.y;
      }
      if (m.x < 0.004) {
        hitP = q;
        hitMat = m.y;
        break;
      }
      rayT += max(m.x, 0.004);
      if (rayT > 4.8) break;
    }

    float edgeAA = max(0.024, (uPxUv / dScale) * 2.0);
    float duckCov = hitMat >= 0.0 ? 1.0 : (1.0 - smoothstep(0.004, 0.004 + edgeAA, minD));
    if (duckCov > 0.002 && (hitMat >= 0.0 || minD < 0.05)) {
      if (hitMat < 0.0) {
        hitP = bestP;
        hitMat = bestMat > 1.5 ? 0.0 : bestMat; // prevent dark eye pigment bleeding onto outer head AA
      }
      vec3 nGeom = calcDuckNormal(hitP);
      vec3 nW = toDuckWorldDir(nGeom);
      float duckAO = calcDuckAO(hitP, nGeom);

      // Radiant studio 3-point lighting with warm color-shifted shadows (ZERO gray/black darkening!)
      vec3 Lduck = normalize(vec3(-0.34, 0.54, 0.77));
      vec3 Vduck = -camFwd;
      vec3 Hduck = normalize(Lduck + Vduck);
      float ndlD = dot(nW, Lduck);
      float wrapD = clamp((ndlD + 0.68) / 1.68, 0.0, 1.0);
      float ndv = max(dot(nW, Vduck), 0.0);
      float fresD = pow(1.0 - ndv, 2.6);
      float ambScale = mix(0.94, 1.0, uThemeMix);

      vec3 col = vec3(0.0);
      if (hitMat < 0.5) {
        // Pure sunny yellow -> warm radiant honey-gold crevice/shadow (zero olive, zero gray!)
        vec3 yBase = mix(vec3(0.985, 0.855, 0.285), vec3(1.0, 0.915, 0.345), uThemeMix);
        vec3 yWarm = mix(vec3(0.84, 0.58, 0.12), vec3(0.985, 0.745, 0.185), uThemeMix);
        vec3 yCrevice = mix(vec3(0.76, 0.50, 0.10), vec3(0.945, 0.675, 0.145), uThemeMix);
        col = mix(yWarm, yBase, pow(wrapD, 0.85));
        // Color-tinted AO keeps neck/wing creases warm golden instead of dirty gray!
        col = mix(yCrevice, col, mix(0.55, 1.0, duckAO));
        // Smooth soft-satin vinyl highlight (subtle dialed-down shine, still bright sunny yellow!)
        float specD = pow(max(dot(nW, Hduck), 0.0), 18.0) * 0.15;
        float rimD = fresD * 0.10;
        col += vec3(1.0, 0.98, 0.90) * (specD + rimD * 0.65) * ambScale;
      } else if (hitMat < 1.5) {
        // Clean luminous warm coral-orange bill (zero brown/gray shadow shift!)
        vec3 oBase = mix(vec3(0.96, 0.52, 0.18), vec3(1.0, 0.59, 0.24), uThemeMix);
        vec3 oWarm = mix(vec3(0.78, 0.34, 0.10), vec3(0.92, 0.43, 0.15), uThemeMix);
        col = mix(oWarm, oBase, pow(wrapD, 0.90));
        col = mix(oWarm, col, mix(0.68, 1.0, duckAO));
        float specB = pow(max(dot(nW, Hduck), 0.0), 26.0) * 0.17;
        col += vec3(1.0, 0.95, 0.88) * specB * ambScale;
      } else {
        // Crisp dark bead eye with clean studio catchlight glint
        vec3 eBase = vec3(0.055, 0.062, 0.072);
        float specE = pow(max(dot(nW, Hduck), 0.0), 92.0) * 1.05;
        float catchDot = smoothstep(0.87, 0.975, dot(nW, normalize(vec3(-0.36, 0.68, 0.63)))) * 0.92;
        col = eBase + vec3(1.0) * (specE + catchDot);
      }

      finalCol = mix(finalCol, clamp(col, 0.0, 1.0), duckCov * outerMask);
    }
  }

  vec3 underPremul = extShCol * extShadowA + extLightCol * extLightA * (1.0 - extShadowA);
  float underAlpha = extShadowA + extLightA * (1.0 - extShadowA);
  vec3 outPremul = finalCol * outerMask + underPremul * (1.0 - outerMask);
  float outAlpha = outerMask + underAlpha * (1.0 - outerMask);
  gl_FragColor = vec4(outPremul, outAlpha);
}
`

// Fast exact 1D Felzenszwalb-Huttenlocher squared Euclidean Distance Transform
function edt1d(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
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

function edt2d(grid: Float32Array, w: number, h: number) {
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
}

function drawDrainGlyphs(
  canvas: HTMLCanvasElement,
  text: string,
  btnW: number,
  btnH: number,
  scale: number,
  previewScale = 1,
) {
  const cw = Math.max(64, Math.round(btnW * scale))
  const ch = Math.max(32, Math.round(btnH * scale))
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw
    canvas.height = ch
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) return { cw, ch }
  ctx.clearRect(0, 0, cw, ch)
  const fontSize = Math.round(20 * previewScale * scale)
  ctx.font = `700 ${fontSize}px "Inter", ui-sans-serif, system-ui, -apple-system, sans-serif`
  ctx.textBaseline = "middle"
  ctx.fillStyle = "#FFFFFF"
  const tracking = -0.35 * previewScale * scale
  const chars = Array.from(text)
  const widths = chars.map((c) => ctx.measureText(c).width)
  const totalW = widths.reduce((a, b) => a + b, 0) + tracking * Math.max(0, chars.length - 1)
  let cx = (cw - totalW) * 0.5
  const cy = ch * 0.5 + 0.5 * previewScale * scale
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, cy)
    cx += widths[i] + tracking
  }
  return { cw, ch }
}

function buildGlyphFieldDataTexture(
  text: string,
  btnW: number,
  btnH: number,
  previewScale = 1,
): THREE.DataTexture {
  const tmpCanvas = document.createElement("canvas")
  const scale = Math.min(4, Math.max(2, Math.floor(1024 / Math.max(btnW, 1))))
  const { cw, ch } = drawDrainGlyphs(tmpCanvas, text, btnW, btnH, scale, previewScale)
  const ctx = tmpCanvas.getContext("2d", { willReadFrequently: true })!
  const img = ctx.getImageData(0, 0, cw, ch).data
  const count = cw * ch

  const outerDist = new Float32Array(count)
  const innerDist = new Float32Array(count)
  const INF = 1e12

  for (let i = 0; i < count; i++) {
    const inside = img[i * 4 + 3] > 110
    outerDist[i] = inside ? 0 : INF
    innerDist[i] = inside ? INF : 0
  }

  edt2d(outerDist, cw, ch)
  edt2d(innerDist, cw, ch)

  const maxOuter = Math.max(cw, ch) * 0.44
  const maxInner = Math.max(4, ch * 0.085)
  const data = new Uint8Array(count * 4)

  // Pack bottom-up (dstY = ch - 1 - y) so WebGL vUv.y=0 aligns cleanly with canvas bottom
  for (let y = 0; y < ch; y++) {
    const dstY = ch - 1 - y
    for (let x = 0; x < cw; x++) {
      const si = y * cw + x
      const di = (dstY * cw + x) * 4
      const maskByte = img[si * 4 + 3]
      const gByte = Math.min(255, Math.max(0, Math.round((outerDist[si] / maxOuter) * 255)))
      const bByte = Math.min(255, Math.max(0, Math.round((innerDist[si] / maxInner) * 255)))
      data[di] = maskByte
      data[di + 1] = gByte
      data[di + 2] = bByte
      data[di + 3] = 255
    }
  }

  const tex = new THREE.DataTexture(data, cw, ch, THREE.RGBAFormat)
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

function drawCenteredDrainWord(
  canvas: HTMLCanvasElement,
  text: string,
  btnW: number,
  btnH: number,
  previewScale = 1,
) {
  // Supersample sharply up to 2048px wide so zoomed-in strokes stay razor-clean
  const scale = Math.min(8, Math.max(4, Math.floor(2048 / Math.max(btnW, 1))))
  drawDrainGlyphs(canvas, text, btnW, btnH, scale, previewScale)
}

type DrainWordPhase = "full" | "draining" | "empty" | "refilling"

const LD_PLUG_NUM_NODES = 17
const LD_PLUG_ANCHOR_X = -2.4 // single flush brushed-steel eyelet stem emerging from left apex (9 o'clock)
const LD_PLUG_ANCHOR_Y = 27.0
const LD_PLUG_SEG_PITCH = 1.425 // constant physical ball-chain spacing (excess beads slide inside socket!)
const LD_PLUG_CLOSED_LEN = 11.4 // retracted neatly beside lower-left curve when full
const LD_PLUG_OPEN_LEN = 17.6 // lowered flush with pill bottom when drained (open)
const LD_PLUG_YANK_LEN = 22.8 // peak spring pull-down distance on drain trigger
const LD_PLUG_FOB_H = 9.0 // sleek ceramic porcelain capsule pull weight height
const LD_PLUG_REST_X = LD_PLUG_ANCHOR_X
const LD_PLUG_REST_Y = LD_PLUG_ANCHOR_Y + LD_PLUG_CLOSED_LEN
const LD_PLUG_UV_X = 0.22
const LD_PLUG_UV_Y = 0.50

interface ChainNode {
  x: number
  y: number
  px: number
  py: number
}

function buildInitialChain(plugged: boolean, S: number): ChainNode[] {
  const len = (plugged ? LD_PLUG_CLOSED_LEN : LD_PLUG_OPEN_LEN) * S
  const nodes: ChainNode[] = []
  for (let i = 0; i < LD_PLUG_NUM_NODES; i++) {
    const x = LD_PLUG_ANCHOR_X * S
    const y = LD_PLUG_ANCHOR_Y * S + (i / (LD_PLUG_NUM_NODES - 1)) * len
    nodes.push({ x, y, px: x, py: y })
  }
  return nodes
}

export interface LiquidDrainButtonProps {
  label?: string
  isDark?: boolean
  shouldReduceMotion?: boolean
  previewScale?: number
}

export function LiquidDrainButton({
  label = "drain",
  isDark = false,
  shouldReduceMotion = false,
  previewScale = 1,
}: LiquidDrainButtonProps) {
  const padX = Math.round(LD_PAD_X * previewScale)
  const padY = Math.round(LD_PAD_Y * previewScale)
  const baseW = Math.round(164 * previewScale)
  const baseH = Math.round(54 * previewScale)
  const btnRef = React.useRef<HTMLButtonElement | null>(null)
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
  const [fallbackMode, setFallbackMode] = React.useState(false)
  const [phaseLabel, setPhaseLabel] = React.useState<DrainWordPhase>("full")
  const [plugVisualOut, setPlugVisualOut] = React.useState(false)
  const [isDraggingPlug, setIsDraggingPlug] = React.useState(false)

  // Stable unique gradient IDs for crisp SVG metallic shading across gallery + solo instances
  const rawUid = React.useId()
  const uid = React.useMemo(() => rawUid.replace(/[^a-zA-Z0-9_-]/g, ""), [rawUid])

  const plugSvgRef = React.useRef<SVGSVGElement | null>(null)
  const plugHitRef = React.useRef<HTMLButtonElement | null>(null)
  const plugStateRef = React.useRef<{
    plugged: boolean
    nodes: ChainNode[]
    arcMode: "none" | "pull" | "drop"
    arcT: number
    arcFromX: number
    arcFromY: number
    arcFiredDrain: boolean
    dragging: boolean
    dragStartClientX: number
    dragStartClientY: number
    dragMoved: boolean
    dragX: number
    dragY: number
    plugAngle: number
    plugAngVel: number
    bobPhase: number
    waterDepth: number
    ptrX: number
    ptrY: number
    ptrActive: boolean
    ptrVx: number
    ptrVy: number
  }>({
    plugged: true,
    nodes: buildInitialChain(true, previewScale),
    arcMode: "none",
    arcT: 0,
    arcFromX: LD_PLUG_REST_X * previewScale,
    arcFromY: LD_PLUG_REST_Y * previewScale,
    arcFiredDrain: false,
    dragging: false,
    dragStartClientX: 0,
    dragStartClientY: 0,
    dragMoved: false,
    dragX: 0,
    dragY: 0,
    plugAngle: 0,
    plugAngVel: 0,
    bobPhase: 0,
    waterDepth: 1,
    ptrX: 0,
    ptrY: 0,
    ptrActive: false,
    ptrVx: 0,
    ptrVy: 0,
  })
  const beadElsRef = React.useRef<Array<SVGGElement | null>>([])
  const wirePathRef = React.useRef<SVGPathElement | null>(null)
  const plugGroupRef = React.useRef<SVGGElement | null>(null)
  const plugShadowRef = React.useRef<SVGEllipseElement | null>(null)
  const plugWaterFadeRef = React.useRef<SVGEllipseElement | null>(null)
  const plugRimShadowRef = React.useRef<SVGEllipseElement | null>(null)
  const phaseRef = React.useRef<DrainWordPhase>("full")
  const drainActiveRef = React.useRef<number>(0)
  const drainFrontRef = React.useRef<number>(1.24)
  const pullArmedRef = React.useRef<boolean>(false)
  const plugActionRef = React.useRef<((action: "pull" | "drop" | "toggle", forceSplashUv?: [number, number]) => void) | null>(null)

  const themeTargetRef = React.useRef<number>(isDark ? 0 : 1)
  themeTargetRef.current = isDark ? 0 : 1
  const reducedRef = React.useRef<boolean>(shouldReduceMotion)
  reducedRef.current = shouldReduceMotion

  const triggerSplashRef = React.useRef<
    ((u: number, v: number, power?: number, dx?: number, dy?: number) => void) | null
  >(null)
  const queueWakeRef = React.useRef<
    ((u: number, v: number, dx: number, dy: number, power?: number) => void) | null
  >(null)
  const toggleDrainRef = React.useRef<((u: number, v: number) => void) | null>(null)
  const hoverTargetRef = React.useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const lastPtrRef = React.useRef<{ u: number; v: number; t: number }>({ u: 0.5, v: 0.5, t: 0 })
  const ptrWaveRef = React.useRef<{
    u: number
    v: number
    vx: number
    vy: number
    inside: boolean
    impulseT: number
    splashEnergy: number
  }>({ u: 0.5, v: 0.5, vx: 0, vy: 0, inside: false, impulseT: 0, splashEnergy: 0 })

  React.useEffect(() => {
    const btn = btnRef.current
    const canvas = canvasRef.current
    if (!btn || !canvas) return

    let renderer: THREE.WebGLRenderer | null = null
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
        depth: false,
        stencil: false,
        powerPreference: "high-performance",
      })
    } catch {
      setFallbackMode(true)
      return
    }

    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.NoToneMapping

    const gl = renderer.getContext()
    const hasFloatRT =
      gl.getExtension("EXT_color_buffer_float") ||
      gl.getExtension("EXT_color_buffer_half_float")
    let usePacked16 = !hasFloatRT

    const simW = 192
    const simH = 96

    const makeWaveRT = (packed: boolean) =>
      new THREE.WebGLRenderTarget(simW, simH, {
        type: packed ? THREE.UnsignedByteType : THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        minFilter: packed ? THREE.NearestFilter : THREE.LinearFilter,
        magFilter: packed ? THREE.NearestFilter : THREE.LinearFilter,
        wrapS: THREE.ClampToEdgeWrapping,
        wrapT: THREE.ClampToEdgeWrapping,
        depthBuffer: false,
        stencilBuffer: false,
      })

    let rtA = makeWaveRT(usePacked16)
    let rtB = makeWaveRT(usePacked16)

    // Probe framebuffer completeness so Safari/older GPUs seamlessly fall back to PACKED_16
    if (!usePacked16) {
      renderer.setRenderTarget(rtA)
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
      renderer.setRenderTarget(null)
      if (!ok) {
        rtA.dispose()
        rtB.dispose()
        usePacked16 = true
        rtA = makeWaveRT(true)
        rtB = makeWaveRT(true)
      }
    }

    if (usePacked16) {
      const initScene = new THREE.Scene()
      const initCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
      const initGeo = new THREE.PlaneGeometry(2, 2)
      const fillNeutral = `
        precision highp float;
        void main() { gl_FragColor = vec4(127.0/255.0, 128.0/255.0, 127.0/255.0, 128.0/255.0); }
      `
      const neutralMat = new THREE.ShaderMaterial({ vertexShader: LD_FULL_VERT, fragmentShader: fillNeutral })
      const initQuad = new THREE.Mesh(initGeo, neutralMat)
      initScene.add(initQuad)
      renderer.setRenderTarget(rtA)
      renderer.render(initScene, initCam)
      renderer.setRenderTarget(rtB)
      renderer.render(initScene, initCam)
      renderer.setRenderTarget(null)
      initGeo.dispose()
      neutralMat.dispose()
    }

    const packedDefine = usePacked16 ? "#define PACKED_16 1\n" : ""

    // Simulation pass scene
    const simScene = new THREE.Scene()
    const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10)
    const quadGeo = new THREE.PlaneGeometry(1, 1)
    const impVec = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0))
    const dirVec = Array.from({ length: 8 }, () => new THREE.Vector2(0, 0))

    const simMat = new THREE.ShaderMaterial({
      vertexShader: LD_FULL_VERT,
      fragmentShader: `${packedDefine}${LD_SIM_BODY}`,
      depthTest: false,
      depthWrite: false,
      transparent: false,
      blending: THREE.NoBlending,
      uniforms: {
        uPrevState: { value: rtA.texture },
        uTexel: { value: new THREE.Vector2(1 / simW, 1 / simH) },
        uAspect: { value: 2.0 },
        uHalfInner: { value: 0.48 },
        uPillRad: { value: 0.23 },
        uDamping: { value: 0.99 },
        uTension: { value: 0.94 },
        uVortex: { value: 0 },
        uFlowSign: { value: 1 },
        uImpulseCount: { value: 0 },
        uImpulses: { value: impVec },
        uImpulseDirs: { value: dirVec },
      },
    })
    simScene.add(new THREE.Mesh(quadGeo, simMat))

    // Single unified scene: scooped ceramic sink + carved black "drain" holes + refracted swirling water
    const scene = new THREE.Scene()

    let glyphFieldTex = buildGlyphFieldDataTexture(label, baseW, baseH, previewScale)
    const wordCanvas = document.createElement("canvas")
    drawCenteredDrainWord(wordCanvas, label, baseW, baseH, previewScale)
    const wordTex = new THREE.CanvasTexture(wordCanvas)
    wordTex.minFilter = THREE.LinearFilter
    wordTex.magFilter = THREE.LinearFilter
    wordTex.generateMipmaps = false
    wordTex.premultiplyAlpha = false
    wordTex.needsUpdate = true

    const waterMat = new THREE.ShaderMaterial({
      vertexShader: LD_FULL_VERT,
      fragmentShader: `${packedDefine}${LD_WATER_RENDER_BODY}`,
      depthTest: false,
      depthWrite: false,
      transparent: false,
      blending: THREE.NoBlending,
      uniforms: {
        uWave: { value: rtA.texture },
        uTextMap: { value: wordTex },
        uGlyphField: { value: glyphFieldTex },
        uPadScale: { value: new THREE.Vector2((baseW + padX * 2) / baseW, (baseH + padY * 2) / baseH) },
        uSimSize: { value: new THREE.Vector2(simW, simH) },
        uSimTexel: { value: new THREE.Vector2(1 / simW, 1 / simH) },
        uAspect: { value: 2.0 },
        uHalfInner: { value: 0.48 },
        uPillRad: { value: 0.24 },
        uTime: { value: 0 },
        uThemeMix: { value: themeTargetRef.current },
        uMotionScale: { value: reducedRef.current ? 0 : 1 },
        uPxUv: { value: 1 / 110 },
        uVortex: { value: 0 },
        uSwirlPhase: { value: 0 },
        uDrainFront: { value: 1.24 },
        uDrainActive: { value: 0 },
        uWetness: { value: 1.0 },
        uHoverShift: { value: new THREE.Vector2(0, 0) },
        uDuckPos: { value: new THREE.Vector2(0.45, -0.02) },
        uDuckAngle: { value: 2.86 },
        uDuckZ: { value: 1.0 },
        uDuckFloat: { value: 1.0 },
        uDuckTilt: { value: new THREE.Vector2(0, 0) },
      },
    })
    const waterMesh = new THREE.Mesh(quadGeo, waterMat)
    waterMesh.renderOrder = 0
    scene.add(waterMesh)

    let aspect = 2.0
    let pillRad = 27 / 110
    let halfInner = 0.48
    let btnW = baseW
    let btnH = baseH
    let themeMix = themeTargetRef.current
    let hoverX = 0
    let hoverY = 0
    let phase: DrainWordPhase = "full"
    let phaseTime = 0
    let vortex = 0
    let swirlPhase = 0
    let drainFront = 1.24
    let drainActive = 0
    let wetness = 1.0
    let swirlPulseAccum = 0

    // Miniature floating duck physics state (in pill-centered pc coords; 2.86 rad = 3/4 side facing left toward "drain")
    let duckX = 0.45
    let duckY = -0.02
    let duckVx = 0
    let duckVy = 0
    let duckAngle = 2.86
    let duckAngVel = 0
    let duckZ = 1.0
    let duckVz = 0
    let duckFloat = 1.0
    let duckTiltX = 0
    let duckTiltY = 0
    let duckTargetX = 0.42
    let duckTargetY = -0.04
    let duckTargetTimer = 1.8
    let duckWakeAccum = 0
    let lastHoverX = 0
    let lastHoverY = 0

    interface QueuedImpulse {
      u: number
      v: number
      radius: number
      strength: number
      dx: number
      dy: number
    }
    const impulseQueue: QueuedImpulse[] = []
    const delayedEchoes: Array<{
      time: number
      u: number
      v: number
      radius: number
      strength: number
      dx: number
      dy: number
    }> = []

    const rebuildTextAssets = () => {
      drawCenteredDrainWord(wordCanvas, label, btnW, btnH, previewScale)
      wordTex.needsUpdate = true
      const nextField = buildGlyphFieldDataTexture(label, btnW, btnH, previewScale)
      glyphFieldTex.dispose()
      glyphFieldTex = nextField
      waterMat.uniforms.uGlyphField.value = nextField
    }

    const resize = () => {
      if (!renderer) return
      const rect = btn.getBoundingClientRect()
      if (rect.width < 4 || rect.height < 4) return
      btnW = rect.width
      btnH = rect.height
      const cWidth = btnW + padX * 2
      const cHeight = btnH + padY * 2
      const dpr = Math.min(window.devicePixelRatio || 1, 4)

      renderer.setPixelRatio(dpr)
      renderer.setSize(cWidth, cHeight, false)

      aspect = cWidth / Math.max(1, cHeight)
      pillRad = (btnH * 0.5) / Math.max(1, cHeight)
      halfInner = Math.max(0, (btnW * 0.5 - btnH * 0.5) / Math.max(1, cHeight))

      simMat.uniforms.uAspect.value = aspect
      simMat.uniforms.uHalfInner.value = halfInner
      simMat.uniforms.uPillRad.value = pillRad

      waterMat.uniforms.uAspect.value = aspect
      waterMat.uniforms.uHalfInner.value = halfInner
      waterMat.uniforms.uPillRad.value = pillRad
      waterMat.uniforms.uPadScale.value.set(cWidth / Math.max(1, btnW), cHeight / Math.max(1, btnH))
      waterMat.uniforms.uPxUv.value = 1 / Math.max(1, cHeight * dpr)

      rebuildTextAssets()
    }

    const clampInside = (u: number, v: number): [number, number] => [
      Math.min(0.84, Math.max(0.16, u)),
      Math.min(0.66, Math.max(0.34, v)),
    ]

    triggerSplashRef.current = (u, v, power = 1, dx = 0, dy = 0) => {
      const [cu, cv] = clampInside(u, v)
      const p = reducedRef.current ? 0.35 * power : power
      const angle = Math.random() * Math.PI * 2
      const dirX = dx !== 0 || dy !== 0 ? dx : Math.cos(angle)
      const dirY = dx !== 0 || dy !== 0 ? dy : Math.sin(angle)
      const dLen = Math.hypot(dirX, dirY) || 1
      impulseQueue.push({
        u: cu,
        v: cv,
        radius: 0.165,
        strength: -0.48 * p,
        dx: dirX / dLen,
        dy: dirY / dLen,
      })
    }

    queueWakeRef.current = (u, v, dx, dy, power = 0.45) => {
      const [cu, cv] = clampInside(u, v)
      const mag = Math.hypot(dx, dy) || 1
      impulseQueue.push({
        u: cu,
        v: cv,
        radius: 0.095,
        strength: -power,
        dx: dx / mag,
        dy: dy / mag,
      })
    }

    toggleDrainRef.current = (u, v) => {
      if (phase === "full" || phase === "refilling") {
        phase = "draining"
        phaseTime = 0
        swirlPulseAccum = 0
        phaseRef.current = "draining"
        setPhaseLabel("draining")
        triggerSplashRef.current?.(u, v, 0.72, 0.2, 0.85)
      } else {
        phase = "refilling"
        phaseTime = 0
        phaseRef.current = "refilling"
        setPhaseLabel("refilling")
        triggerSplashRef.current?.(u, v, 0.84, 0.15, -0.35)
      }
    }

    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(btn)
    window.addEventListener("resize", resize)

    let cancelled = false
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (cancelled) return
        rebuildTextAssets()
      })
    }

    const startTime = performance.now()
    let lastTime = startTime
    let simAccum = 0
    let rafId = 0

    // Start serene and glass-calm at rest (no harsh circular mount drop!)

    const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
    const smoothstep = (e0: number, e1: number, x: number) => {
      const k = clamp01((x - e0) / Math.max(1e-5, e1 - e0))
      return k * k * (3 - 2 * k)
    }

    const stepSimulation = (includeImpulses: boolean) => {
      if (!renderer) return
      let count = 0
      if (includeImpulses && impulseQueue.length > 0) {
        count = Math.min(8, impulseQueue.length)
        for (let i = 0; i < count; i++) {
          const item = impulseQueue.shift()!
          impVec[i].set(item.u, item.v, item.radius, item.strength)
          dirVec[i].set(item.dx, item.dy)
        }
      }
      simMat.uniforms.uPrevState.value = rtA.texture
      simMat.uniforms.uDamping.value = reducedRef.current ? 0.94 : 0.990
      simMat.uniforms.uTension.value = 0.94
      simMat.uniforms.uVortex.value = reducedRef.current ? 0 : vortex
      simMat.uniforms.uFlowSign.value = phase === "refilling" ? -0.65 : 1.0
      simMat.uniforms.uImpulseCount.value = count

      renderer.setRenderTarget(rtB)
      renderer.render(simScene, orthoCam)
      renderer.setRenderTarget(null)

      const tmp = rtA
      rtA = rtB
      rtB = tmp
    }

    const render = (now: number) => {
      if (cancelled || !renderer) return
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001))
      lastTime = now
      const elapsed = (now - startTime) * 0.001
      const nowSec = now * 0.001

      themeMix += (themeTargetRef.current - themeMix) * (1 - Math.exp(-dt * 9.5))

      const lRate = 1 - Math.exp(-dt * 12)
      const lt = hoverTargetRef.current
      if (reducedRef.current) {
        hoverX = 0
        hoverY = 0
      } else {
        hoverX += (lt.x - hoverX) * lRate
        hoverY += (lt.y - hoverY) * lRate
      }

      if (phase === "draining") {
        const dur = reducedRef.current ? 0.35 : 2.10
        phaseTime += dt
        const p = clamp01(phaseTime / dur)
        if (reducedRef.current) {
          vortex = 0
          drainActive = 1
          drainFront = 1.24 - 1.38 * p
          wetness = 1 - p * 0.65
        } else {
          // Silky physically advected Rankine vortex (natural tempo, organic swirling coastline!)
          vortex = smoothstep(0.0, 0.16, p) * (1 - smoothstep(0.88, 1.0, p))
          swirlPhase += dt * (2.4 + vortex * 7.8)
          drainActive = 1
          const shrinkEase = smoothstep(0.04, 0.96, p)
          drainFront = 1.24 - 1.38 * Math.pow(shrinkEase, 0.88)
          wetness = 1.0 - smoothstep(0.72, 1.0, p) * 0.58

          swirlPulseAccum += dt
          if (swirlPulseAccum > 0.18 && p < 0.72) {
            swirlPulseAccum = 0
            const ang = -swirlPhase * 0.95
            const rad = 0.22 * (1 - shrinkEase * 0.62)
            const su = 0.5 + (Math.cos(ang) * rad) / Math.max(1, aspect)
            const sv = 0.5 + Math.sin(ang) * rad
            impulseQueue.push({
              u: su,
              v: sv,
              radius: 0.105,
              strength: -0.14 * vortex,
              dx: Math.sin(ang),
              dy: -Math.cos(ang),
            })
          }
        }
        if (p >= 1) {
          phase = "empty"
          phaseTime = 0
          vortex = 0
          drainActive = 1
          drainFront = -0.14
          wetness = 0.38
          phaseRef.current = "empty"
          setPhaseLabel("empty")
        }
      } else if (phase === "refilling") {
        const dur = reducedRef.current ? 0.28 : 1.25
        phaseTime += dt
        const p = clamp01(phaseTime / dur)
        if (reducedRef.current) {
          vortex = 0
          drainActive = 1 - p
          drainFront = -0.14 + 1.38 * p
          wetness = 0.38 + p * 0.62
        } else {
          vortex = Math.sin(p * Math.PI) * 0.48
          swirlPhase -= dt * (3.6 * (1 - p * 0.55))
          drainActive = 1 - smoothstep(0.86, 1.0, p)
          const expandEase = smoothstep(0.0, 0.92, p)
          drainFront = -0.14 + 1.38 * Math.pow(expandEase, 0.78)
          wetness = 0.38 + smoothstep(0.0, 0.65, p) * 0.62
        }
        if (p >= 1) {
          phase = "full"
          phaseTime = 0
          vortex = 0
          drainActive = 0
          drainFront = 1.24
          wetness = 1.0
          phaseRef.current = "full"
          setPhaseLabel("full")
        }
      } else if (phase === "empty") {
        // Subtle evaporation settling into matte-clean porcelain sink
        wetness += (0.28 - wetness) * (1 - Math.exp(-dt * 1.6))
      }

      // ── Update Miniature Floating Rubber Duck Physics ──
      {
        const hx = Math.max(0.001, halfInner + pillRad)
        const hy = Math.max(0.001, pillRad)
        const exD = Math.abs(duckX / hx)
        const eyD = Math.abs(duckY / hy)
        const duckPoolR = Math.pow(
          Math.pow(Math.max(exD, 0.0001), 2.35) + Math.pow(Math.max(eyD, 0.0001), 2.0),
          0.45,
        )
        const localDepth =
          drainActive < 0.02
            ? 1.0
            : clamp01((drainFront - duckPoolR + 0.08) / 0.36)
        const targetFloat = phase === "empty" ? 0 : smoothstep(0.0, 0.32, localDepth)
        duckFloat += (targetFloat - duckFloat) * (1 - Math.exp(-dt * 10))

        // Buoyant lift/drop height (0 = resting on curved scoop floor, 1 = high on full water!)
        const bob = reducedRef.current
          ? 0
          : (Math.sin(elapsed * 2.35) * 0.055 + Math.sin(elapsed * 3.85 + 1.1) * 0.028) * duckFloat
        const targetZ = localDepth + bob
        if (reducedRef.current) {
          duckZ = localDepth
          duckVz = 0
        } else {
          // Spring-damper lifts buoyantly & drops with natural water weight (overshoots slightly on refill!)
          const kLift = targetZ > duckZ ? 52 : 34
          duckVz += (targetZ - duckZ) * kLift * dt
          duckVz *= Math.exp(-dt * (duckFloat > 0.2 ? 6.2 : 10.5))
          duckZ = Math.min(1.14, Math.max(0.0, duckZ + duckVz * dt))
        }

        // Slope of concave scoop floor underneath duck (makes duck lean gently into curved walls!)
        const cAx = Math.max(-halfInner, Math.min(halfInner, duckX))
        const vCapX = (duckX - cAx) / Math.max(0.001, pillRad)
        const vCapY = duckY / Math.max(0.001, pillRad)
        const groundedTiltX = -vCapY * 0.22
        const groundedTiltY = vCapX * 0.22

        if (!reducedRef.current) {
          if (phase === "full") {
            const pw = ptrWaveRef.current
            const ptrX = (pw.u - 0.5) * aspect
            const ptrY = pw.v - 0.5

            // Gently wander around open water sides when cursor isn't driving waves
            duckTargetTimer -= dt
            if (!pw.inside && (duckTargetTimer <= 0 || Math.hypot(duckTargetX - duckX, duckTargetY - duckY) < 0.06)) {
              duckTargetTimer = 2.6 + Math.random() * 2.2
              const side = Math.random() > 0.45 ? -Math.sign(duckX || 1) : Math.sign(duckX || 1)
              duckTargetX = side * (0.36 + Math.random() * 0.16)
              duckTargetY = (Math.random() - 0.5) * 0.14
            }
            if (!pw.inside) {
              const toX = duckTargetX - duckX
              const toY = duckTargetY - duckY
              const toDist = Math.hypot(toX, toY)
              if (toDist > 0.01) {
                const driftF = Math.min(1, toDist / 0.22) * 0.075
                duckVx += (toX / toDist) * driftF * dt
                duckVy += (toY / toDist) * driftF * dt
              }
            }

            // HYPER-REACTIVE cursor wave surfing: radial splash push + carry along moving wave!
            if (pw.inside) {
              const rx = duckX - ptrX
              const ry = duckY - ptrY
              const rDist = Math.hypot(rx, ry)
              const pSpd = Math.hypot(pw.vx, pw.vy)
              const falloff = 1.0 / (1.0 + rDist * rDist * 3.8)
              const splash = pw.splashEnergy

              if (rDist > 0.004 && (pSpd > 0.02 || splash > 0.02)) {
                // Outward ripple bow-wave push away from where cursor drops ripples
                const pushStrength = (0.85 * pSpd + 1.85 * splash) * falloff
                duckVx += (rx / rDist) * pushStrength * dt
                duckVy += (ry / rDist) * pushStrength * dt
                // Hop upward buoyantly when wave slaps the duck!
                duckVz += Math.min(1.8, (0.95 * pSpd + 2.4 * splash) * falloff) * dt * 2.2
                // Tilt sharply onto the wave slope
                duckTiltX += -(ry / rDist) * Math.min(0.28, pushStrength * 0.18) * dt * 5.0
                duckTiltY += (rx / rDist) * Math.min(0.28, pushStrength * 0.18) * dt * 5.0
              }
              // Wave-follow drag: sweeping cursor across carries the duck right where the waves go!
              if (pSpd > 0.015 && rDist < 0.72) {
                const carry = 0.62 * (1.0 / (1.0 + rDist * rDist * 2.2))
                duckVx += pw.vx * carry * dt * 3.6
                duckVy += pw.vy * carry * dt * 3.6
              }
            }
            pw.vx *= Math.exp(-dt * 9.0)
            pw.vy *= Math.exp(-dt * 9.0)
            pw.splashEnergy *= Math.exp(-dt * 8.0)

            duckVx *= Math.exp(-dt * 1.95)
            duckVy *= Math.exp(-dt * 1.95)

            // Keep adorable 3/4 side-front silhouette! Turn smoothly through FRONT (+PI/2) left <-> right
            const desired =
              Math.abs(duckVx) > 0.025
                ? duckVx > 0
                  ? 0.28 // facing right, slightly angled toward viewer
                  : Math.PI - 0.28 // facing left, slightly angled toward viewer
                : duckX >= 0
                  ? Math.PI - 0.28
                  : 0.28
            let diff = desired - duckAngle
            while (diff > Math.PI) diff -= Math.PI * 2
            while (diff < -Math.PI) diff += Math.PI * 2
            duckAngVel += diff * 5.8 * dt
            duckAngVel *= Math.exp(-dt * 3.8)
          } else if (phase === "draining") {
            if (duckFloat > 0.12) {
              // Real Rankine vortex drags & spins the duck clockwise into a swirling curve!
              const spX = duckX / hx
              const spY = duckY / hy
              const rE = Math.max(0.08, Math.hypot(spX, spY))
              const rc = 0.26
              const vTang = (1.48 * rE) / (rE * rE + rc * rc) * vortex
              const vIn = -0.34 / (rE + 0.24) * vortex
              const tangX = (spY / rE) * hx
              const tangY = (-spX / rE) * hy
              const radX = (spX / rE) * hx
              const radY = (spY / rE) * hy
              duckVx += (tangX * vTang + radX * vIn) * 1.32 * dt
              duckVy += (tangY * vTang + radY * vIn) * 1.32 * dt
              // Subtle extra vortex yaw so duck visibly turns with swirling drain water
              duckAngVel += (-5.2 * vortex - duckAngVel) * (1 - Math.exp(-dt * 5.6))
              duckVx *= Math.exp(-dt * 1.45)
              duckVy *= Math.exp(-dt * 1.45)
            } else {
              // Water peeled past -> settle gently onto dry curved porcelain!
              duckVx *= Math.exp(-dt * 9.0)
              duckVy *= Math.exp(-dt * 9.0)
              duckAngVel *= Math.exp(-dt * 8.5)
            }
          } else if (phase === "refilling") {
            if (duckFloat > 0.10) {
              // Rising water gently buoys & pushes the duck softly outward with a small spin
              const r = Math.max(0.08, Math.hypot(duckX, duckY))
              const pRef = clamp01(phaseTime / 1.25)
              duckVx += (duckX / r) * 0.30 * Math.sin(pRef * Math.PI) * dt
              duckVy += (duckY / r) * 0.18 * Math.sin(pRef * Math.PI) * dt
              duckAngVel += 2.2 * duckFloat * dt
              duckVx *= Math.exp(-dt * 2.2)
              duckVy *= Math.exp(-dt * 2.2)
              duckAngVel *= Math.exp(-dt * 3.0)
            }
          } else {
            // Empty dry scoop: completely settled still
            duckVx *= Math.exp(-dt * 12)
            duckVy *= Math.exp(-dt * 12)
            duckAngVel *= Math.exp(-dt * 12)
          }

          duckX += duckVx * dt
          duckY += duckVy * dt
          duckAngle += duckAngVel * dt

          // Gentle exclusion keep-out around "drain" letters when resting/drifting so label stays legible
          const normTx = duckX / 0.30
          const normTy = duckY / 0.115
          const tDist = Math.hypot(normTx, normTy)
          if (tDist < 1.0 && phase !== "full") {
            // Push gently onto the closest open side/lip when settling
            const pushDirX = Math.abs(duckX) > 0.04 ? Math.sign(duckX) : 1
            duckVx += pushDirX * (1.0 - tDist) * 0.85 * dt
          } else if (tDist < 1.0 && phase === "full") {
            const pX = tDist > 0.001 ? normTx / tDist : 1
            const pY = tDist > 0.001 ? normTy / tDist : 0
            duckVx += pX * (1.0 - tDist) * 0.18 * dt
            duckVy += pY * (1.0 - tDist) * 0.24 * dt
          }

        // Soft capsule interior cushion (keeps standing duck head safely inside porcelain scoop rim!)
          const curAx = Math.max(-halfInner, Math.min(halfInner, duckX))
          const dxC = duckX - curAx
          const dyC = duckY
          const dC = Math.hypot(dxC, dyC)
          const maxR = Math.max(0.05, pillRad - 0.115)
          if (dC > maxR) {
            const nx = dxC / dC
            const ny = dyC / dC
            duckX = curAx + nx * maxR
            duckY = ny * maxR
            const vn = duckVx * nx + duckVy * ny
            if (vn > 0) {
              duckVx -= 1.35 * vn * nx
              duckVy -= 1.35 * vn * ny
            }
          }

          // Very subtle wake ripple behind the moving floating duck
          const spd = Math.hypot(duckVx, duckVy)
          if (duckFloat > 0.45 && spd > 0.05) {
            duckWakeAccum += dt
            if (duckWakeAccum > 0.22) {
              duckWakeAccum = 0
              const backX = duckX - Math.cos(duckAngle) * 0.04
              const backY = duckY - Math.sin(duckAngle) * 0.04
              const uD = 0.5 + backX / Math.max(1, aspect)
              const vD = 0.5 + backY
              impulseQueue.push({
                u: uD,
                v: vD,
                radius: 0.11,
                strength: -Math.min(0.11, spd * 0.35),
                dx: duckVx / spd,
                dy: duckVy / spd,
              })
            }
          }
        }
        lastHoverX = hoverX
        lastHoverY = hoverY

        // Blend gentle floating wave bob tilt vs resting scoop-wall tilt
        const waveTiltX = reducedRef.current
          ? 0
          : (Math.sin(elapsed * 2.1 + 0.4) * 0.085 + duckVy * 0.42) * duckFloat
        const waveTiltY = reducedRef.current
          ? 0
          : (Math.cos(elapsed * 1.85) * 0.075 - duckVx * 0.42) * duckFloat
        const tTx = waveTiltX + groundedTiltX * (1 - duckFloat * 0.85)
        const tTy = waveTiltY + groundedTiltY * (1 - duckFloat * 0.85)
        const tiltRate = 1 - Math.exp(-dt * 8.5)
        duckTiltX += (tTx - duckTiltX) * tiltRate
        duckTiltY += (tTy - duckTiltY) * tiltRate
      }

      for (let i = delayedEchoes.length - 1; i >= 0; i--) {
        if (nowSec >= delayedEchoes[i].time) {
          const e = delayedEchoes.splice(i, 1)[0]
          impulseQueue.push({
            u: e.u,
            v: e.v,
            radius: e.radius,
            strength: e.strength,
            dx: e.dx,
            dy: e.dy,
          })
        }
      }

      // Keep idle surface quiet and serene (no unprompted circular plop rings!)

      const stepDt = 1 / 60
      simAccum += dt
      let steps = 0
      while (simAccum >= stepDt && steps < 2) {
        stepSimulation(steps === 0)
        simAccum -= stepDt
        steps++
      }
      if (steps === 0 && impulseQueue.length > 0) {
        stepSimulation(true)
      }
      if (simAccum > stepDt * 2) simAccum = 0

      waterMat.uniforms.uWave.value = rtA.texture
      waterMat.uniforms.uTime.value = elapsed
      waterMat.uniforms.uThemeMix.value = themeMix
      waterMat.uniforms.uMotionScale.value = reducedRef.current ? 0 : 1
      waterMat.uniforms.uVortex.value = vortex
      waterMat.uniforms.uSwirlPhase.value = swirlPhase
      waterMat.uniforms.uDrainFront.value = drainFront
      waterMat.uniforms.uDrainActive.value = drainActive
      drainActiveRef.current = drainActive
      drainFrontRef.current = drainFront
      waterMat.uniforms.uWetness.value = wetness
      waterMat.uniforms.uHoverShift.value.set(hoverX, hoverY)
      waterMat.uniforms.uDuckPos.value.set(duckX, duckY)
      waterMat.uniforms.uDuckAngle.value = duckAngle
      waterMat.uniforms.uDuckZ.value = duckZ
      waterMat.uniforms.uDuckFloat.value = duckFloat
      waterMat.uniforms.uDuckTilt.value.set(duckTiltX, duckTiltY)

      renderer.render(scene, orthoCam)
      rafId = requestAnimationFrame(render)
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault()
      cancelAnimationFrame(rafId)
    }
    const handleContextRestored = () => {
      resize()
      lastTime = performance.now()
      rafId = requestAnimationFrame(render)
    }

    canvas.addEventListener("webglcontextlost", handleContextLost)
    canvas.addEventListener("webglcontextrestored", handleContextRestored)

    rafId = requestAnimationFrame(render)

    return () => {
      cancelled = true
      cancelAnimationFrame(rafId)
      ro.disconnect()
      window.removeEventListener("resize", resize)
      canvas.removeEventListener("webglcontextlost", handleContextLost)
      canvas.removeEventListener("webglcontextrestored", handleContextRestored)
      triggerSplashRef.current = null
      queueWakeRef.current = null
      toggleDrainRef.current = null
      rtA.dispose()
      rtB.dispose()
      quadGeo.dispose()
      simMat.dispose()
      waterMat.dispose()
      glyphFieldTex.dispose()
      wordTex.dispose()
      renderer?.dispose()
    }
  }, [label, baseW, baseH, padX, padY, previewScale])

  // ── Side Pull-Chain Fixed-Pitch Retracting Spring-Pendulum Physics Loop ──
  React.useEffect(() => {
    const S = previewScale
    const ps = plugStateRef.current
    const ax = LD_PLUG_ANCHOR_X * S
    const ay = LD_PLUG_ANCHOR_Y * S
    const segPitch = LD_PLUG_SEG_PITCH * S
    let pullLen = (ps.plugged ? LD_PLUG_CLOSED_LEN : LD_PLUG_OPEN_LEN) * S
    let pullVel = 0
    let swingAng = 0 // radians from straight down (+ = right, - = left)
    let swingVel = 0

    const updateDom = () => {
      const clampedLen = Math.max(8 * S, Math.min(25 * S, pullLen))
      // Subtle realistic slight whip curvature proportional to swing angular velocity
      const whip = Math.max(-0.18, Math.min(0.18, -swingVel * 0.045))
      const fobTopX = ax + Math.sin(swingAng) * clampedLen
      const fobTopY = ay + Math.cos(swingAng) * clampedLen

      const pts: Array<{ x: number; y: number }> = []
      for (let i = 0; i < LD_PLUG_NUM_NODES; i++) {
        const dFromFob = i * segPitch
        const t = Math.max(0, Math.min(1, dFromFob / Math.max(1, clampedLen)))
        const curveAng = swingAng + whip * Math.sin(t * Math.PI)
        const px = fobTopX - Math.sin(curveAng) * dFromFob
        const py = fobTopY - Math.cos(curveAng) * dFromFob
        pts.push({ x: px, y: py })
        const el = beadElsRef.current[i]
        if (el) {
          if (py >= ay - 0.8 * S) {
            el.setAttribute("transform", `translate(${px.toFixed(2)} ${py.toFixed(2)})`)
            el.setAttribute("opacity", "1")
          } else {
            el.setAttribute("opacity", "0")
          }
        }
      }

      if (wirePathRef.current) {
        let d = `M ${ax.toFixed(2)} ${ay.toFixed(2)}`
        for (let i = pts.length - 1; i >= 0; i--) {
          if (pts[i].y >= ay - 0.6 * S) {
            d += ` L ${pts[i].x.toFixed(2)} ${pts[i].y.toFixed(2)}`
          }
        }
        wirePathRef.current.setAttribute("d", d)
      }

      const fobDeg = -(swingAng * 180) / Math.PI
      if (plugGroupRef.current) {
        plugGroupRef.current.setAttribute(
          "transform",
          `translate(${fobTopX.toFixed(2)} ${fobTopY.toFixed(2)}) rotate(${fobDeg.toFixed(2)})`,
        )
      }

      // Dynamic hit target follows the porcelain capsule weight smoothly
      const fobMidX = fobTopX + Math.sin(swingAng) * (LD_PLUG_FOB_H * 0.5 * S)
      const fobMidY = fobTopY + Math.cos(swingAng) * (LD_PLUG_FOB_H * 0.5 * S)
      if (plugHitRef.current) {
        plugHitRef.current.style.left = `${(fobMidX - 10 * S).toFixed(1)}px`
        plugHitRef.current.style.top = `${(fobMidY - 9 * S).toFixed(1)}px`
        plugHitRef.current.style.width = `${(20 * S).toFixed(1)}px`
        plugHitRef.current.style.height = `${(18 * S).toFixed(1)}px`
      }
    }

    plugActionRef.current = (action, forceSplashUv) => {
      const targetOpen = action === "toggle" ? ps.plugged : action === "pull"
      if (reducedRef.current) {
        ps.plugged = !targetOpen
        ps.arcMode = "none"
        pullLen = (ps.plugged ? LD_PLUG_CLOSED_LEN : LD_PLUG_OPEN_LEN) * S
        pullVel = 0
        swingAng = 0
        swingVel = 0
        setPlugVisualOut(!ps.plugged)
        updateDom()
        toggleDrainRef.current?.(
          forceSplashUv ? forceSplashUv[0] : LD_PLUG_UV_X,
          forceSplashUv ? forceSplashUv[1] : LD_PLUG_UV_Y,
        )
        return
      }

      if (targetOpen) {
        ps.plugged = false
        ps.arcMode = "pull"
        ps.arcT = 0
        ps.arcFiredDrain = false
        // Crisp downward yank velocity + subtle organic side flick away from pill wall
        pullVel = 82 * S
        swingVel -= 1.35
        setPlugVisualOut(true)
      } else {
        ps.plugged = true
        ps.arcMode = "drop"
        ps.arcT = 0
        ps.arcFiredDrain = false
        pullVel = 36 * S // gentle pre-click dip before retracting smoothly up!
        swingVel -= 0.7
        setPlugVisualOut(false)
      }
    }

    let raf = 0
    let lastNow = performance.now()
    let cancelled = false

    const tick = (now: number) => {
      if (cancelled) return
      const dt = Math.min(0.032, Math.max(0.001, (now - lastNow) * 0.001))
      lastNow = now

      if (ps.dragging) {
        const dx = ps.dragX - ax
        const dy = Math.max(7.5 * S, ps.dragY - ay)
        const tgtLen = Math.min(LD_PLUG_YANK_LEN * S + 1.5 * S, Math.hypot(dx, dy))
        const tgtAng = Math.max(-0.55, Math.min(0.32, Math.atan2(dx, dy)))
        pullVel = (tgtLen - pullLen) / Math.max(dt, 0.016) * 0.35
        swingVel = (tgtAng - swingAng) / Math.max(dt, 0.016) * 0.35
        pullLen += (tgtLen - pullLen) * 0.45
        swingAng += (tgtAng - swingAng) * 0.45
      } else {
        let targetLen = (ps.plugged ? LD_PLUG_CLOSED_LEN : LD_PLUG_OPEN_LEN) * S
        if (ps.arcMode === "pull") {
          ps.arcT += dt
          if (!ps.arcFiredDrain && ps.arcT >= 0.06) {
            ps.arcFiredDrain = true
            if (phaseRef.current === "full" || phaseRef.current === "refilling") {
              toggleDrainRef.current?.(LD_PLUG_UV_X, LD_PLUG_UV_Y)
            }
          }
          if (ps.arcT < 0.22) targetLen = LD_PLUG_YANK_LEN * S
          else ps.arcMode = "none"
        } else if (ps.arcMode === "drop") {
          ps.arcT += dt
          if (!ps.arcFiredDrain && ps.arcT >= 0.08) {
            ps.arcFiredDrain = true
            if (phaseRef.current === "empty" || phaseRef.current === "draining") {
              toggleDrainRef.current?.(LD_PLUG_UV_X, LD_PLUG_UV_Y)
            }
          }
          if (ps.arcT < 0.12) targetLen = (LD_PLUG_OPEN_LEN + 2.6) * S
          else ps.arcMode = "none"
        }

        // Damped axial pull-chain spring
        const kPull = ps.arcMode === "pull" ? 210 : 140
        const dPull = ps.arcMode === "pull" ? 13 : 14.5
        pullVel += ((targetLen - pullLen) * kPull - pullVel * dPull) * dt
        pullLen += pullVel * dt

        // Pointer breeze sway when brushing cursor near the hanging pull chain
        if (ps.ptrActive && !reducedRef.current) {
          const midY = ay + pullLen * 0.65
          const dist = Math.hypot(ps.ptrX - (ax + Math.sin(swingAng) * pullLen * 0.65), ps.ptrY - midY)
          if (dist < 22 * S && Math.abs(ps.ptrVx) > 10) {
            swingVel += Math.max(-2.2, Math.min(2.2, (ps.ptrVx / Math.max(1, S)) * 0.0045)) * dt * 16
          }
          ps.ptrVx *= 0.82
          ps.ptrVy *= 0.82
        }

        // Real gravity pendulum (slight boundary push so chain never clips into curved pill right edge)
        const gPend = (420 * S) / Math.max(9 * S, pullLen)
        swingVel += (-Math.sin(swingAng) * gPend - swingVel * 3.1) * dt
        swingAng += swingVel * dt
        if (swingAng > 0.08) {
          swingAng = 0.08
          if (swingVel > 0) swingVel *= -0.35
        }
        if (swingAng < -0.78) {
          swingAng = -0.78
          if (swingVel < 0) swingVel *= -0.35
        }
      }

      updateDom()
      raf = requestAnimationFrame(tick)
    }

    updateDom()
    raf = requestAnimationFrame(tick)
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      plugActionRef.current = null
    }
  }, [previewScale])

  const clientToPillLocal = (clientX: number, clientY: number) => {
    const svg = plugSvgRef.current
    if (!svg) return { x: 0, y: 0 }
    const rect = svg.getBoundingClientRect()
    return { x: clientX - rect.left, y: clientY - rect.top }
  }

  const toCanvasUv = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      u: Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
      v: Math.min(1, Math.max(0, 1 - (clientY - rect.top) / rect.height)),
    }
  }

  const S = previewScale
  const beadR = 0.68 * S
  // Clean architectural glazed porcelain capsule weight matching the pill basin & brushed steel
  const fobStroke = isDark ? "#4B4E54" : "#B4B8BE"
  const fobHighlight = isDark ? "#8E939B" : "#FFFFFF"
  const fobMid = isDark ? "#52565E" : "#DFE2E6"
  const fobShade = isDark ? "#2F3238" : "#BCC0C6"
  const fobBounce = isDark ? "#454950" : "#D6D9DE"

  return (
    <div
      className="relative inline-flex items-center justify-center overflow-visible"
      style={{ width: baseW, height: baseH }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || plugStateRef.current.dragging) return
        const pt = clientToPillLocal(e.clientX, e.clientY)
        const ps = plugStateRef.current
        if (ps.ptrActive) {
          ps.ptrVx = (pt.x - ps.ptrX) * 60
          ps.ptrVy = (pt.y - ps.ptrY) * 60
        }
        ps.ptrX = pt.x
        ps.ptrY = pt.y
        ps.ptrActive = true
      }}
      onPointerLeave={() => {
        plugStateRef.current.ptrActive = false
      }}
    >
      <Button
        ref={btnRef}
        type="button"
        variant="unstyled"
        size="none"
        aria-label={phaseLabel === "empty" ? "Refill drain button" : "Drain button"}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return
          const uv = toCanvasUv(e.clientX, e.clientY)
          if (!uv) return
          const now = performance.now()
          lastPtrRef.current = { u: uv.u, v: uv.v, t: now }
          const pw = ptrWaveRef.current
          pw.u = uv.u
          pw.v = uv.v
          pw.vx = 0
          pw.vy = 0
          pw.inside = true
          pw.impulseT = now
          pw.splashEnergy = 0.95
          queueWakeRef.current?.(uv.u, uv.v, 0.85, 0.2, 0.56)
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return
          const uv = toCanvasUv(e.clientX, e.clientY)
          if (!uv) return
          const btnRect = e.currentTarget.getBoundingClientRect()
          if (!shouldReduceMotion && btnRect.width > 0 && btnRect.height > 0) {
            const nx = (e.clientX - (btnRect.left + btnRect.width * 0.5)) / (btnRect.width * 0.5)
            const ny = -((e.clientY - (btnRect.top + btnRect.height * 0.5)) / (btnRect.height * 0.5))
            hoverTargetRef.current = { x: nx * 0.022, y: ny * 0.038 }
          }
          const now = performance.now()
          const lp = lastPtrRef.current
          const dtMs = Math.max(6, now - lp.t)
          const dx = uv.u - lp.u
          const dy = uv.v - lp.v
          const dist = Math.hypot(dx, dy)
          const pw = ptrWaveRef.current
          pw.u = uv.u
          pw.v = uv.v
          pw.inside = true
          const aspEst = btnRect.height > 0 ? (btnRect.width + padX * 2) / (btnRect.height + padY * 2) : 2.2
          pw.vx = Math.max(-2.6, Math.min(2.6, (dx * aspEst) / (dtMs * 0.001) * 0.55))
          pw.vy = Math.max(-2.2, Math.min(2.2, dy / (dtMs * 0.001) * 0.55))
          if (dist > 0.006 && now - lp.t >= 12) {
            const power = Math.min(0.76, Math.max(0.28, dist * 5.2))
            queueWakeRef.current?.(uv.u, uv.v, dx, dy, power)
            pw.splashEnergy = Math.min(1.0, pw.splashEnergy + power * 0.72)
            lp.u = uv.u
            lp.v = uv.v
            lp.t = now
          }
        }}
        onPointerLeave={() => {
          hoverTargetRef.current = { x: 0, y: 0 }
          ptrWaveRef.current.inside = false
        }}
        onClick={(e) => {
          // Clicking the main pill toggles drain/refill (the pull-chain handle stays pull-and-release only)
          const uv = e.detail === 0 ? null : toCanvasUv(e.clientX, e.clientY)
          if (plugActionRef.current) {
            plugActionRef.current("toggle", uv ? [uv.u, uv.v] : [LD_PLUG_UV_X, LD_PLUG_UV_Y])
          } else {
            toggleDrainRef.current?.(uv ? uv.u : 0.5, uv ? uv.v : 0.5)
          }
        }}
        style={{ height: baseH, minWidth: baseW, fontSize: Math.round(20 * previewScale) }}
        className={cn(
          "relative isolate inline-flex items-center justify-center overflow-visible rounded-full border-0 bg-transparent px-10 leading-[1.4] font-bold tracking-[-0.02em] whitespace-nowrap select-none cursor-pointer",
          "transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transform-none active:scale-[0.97]",
          "focus-visible:outline-2 focus-visible:outline-offset-4",
          isDark
            ? "text-[#F2FCFA] focus-visible:outline-[#28DAC8]"
            : "text-[#00423B] focus-visible:outline-[#007368]",
        )}
      >
        {fallbackMode ? (
          <span
            aria-hidden="true"
            className="pointer-events-none inline-flex h-full w-full items-center justify-center rounded-full px-9"
            style={{
              background: isDark
                ? "linear-gradient(180deg, rgba(24, 74, 78, 0.92) 0%, rgba(12, 35, 39, 0.95) 100%)"
                : "linear-gradient(180deg, rgba(242, 252, 251, 0.95) 0%, rgba(190, 228, 229, 0.92) 100%)",
              boxShadow: isDark
                ? "inset 0 1px 1px rgba(255, 255, 255, 0.35), 0 8px 20px -6px rgba(0, 0, 0, 0.55)"
                : "inset 0 1.5px 2px rgba(255, 255, 255, 0.9), inset 0 -2px 4px rgba(38, 88, 92, 0.16), 0 6px 16px -4px rgba(26, 48, 56, 0.22)",
            }}
          >
            {label}
          </span>
        ) : (
          <>
            <span className="sr-only">{label}</span>
            <canvas
              ref={canvasRef}
              aria-hidden="true"
              style={{
                top: -padY,
                right: -padX,
                bottom: -padY,
                left: -padX,
                width: `calc(100% + ${padX * 2}px)`,
                height: `calc(100% + ${padY * 2}px)`,
              }}
              className="pointer-events-none absolute select-none"
            />
          </>
        )}
      </Button>

      {/* Minimal Left-Apex Brushed-Steel Pull-Chain & Glazed Porcelain Capsule Weight */}
      {!fallbackMode && (
        <>
          <svg
            ref={plugSvgRef}
            aria-hidden="true"
            width={baseW}
            height={baseH}
            viewBox={`0 0 ${baseW} ${baseH}`}
            className="pointer-events-none absolute inset-0 z-20 overflow-visible select-none"
          >
            <defs>
              {/* Realistic brushed-steel ball-chain shading with crisp horizon band & porcelain bounce */}
              <radialGradient id={`ld-bead-${uid}`} cx="34%" cy="28%" r="74%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="20%" stopColor="#F0F1F2" />
                <stop offset="52%" stopColor={isDark ? "#9E9FA0" : "#9A9CA0"} />
                <stop offset="82%" stopColor={isDark ? "#3B3C3F" : "#3E4044"} />
                <stop offset="100%" stopColor={isDark ? "#76787C" : "#8A8C90"} />
              </radialGradient>
              <linearGradient id={`ld-chrome-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#5E6065" />
                <stop offset="26%" stopColor="#F6F7F8" />
                <stop offset="52%" stopColor="#B8BBC0" />
                <stop offset="80%" stopColor="#585B61" />
                <stop offset="100%" stopColor="#8E9197" />
              </linearGradient>
              {/* Cylindrical vertical steel lighting for the horizontal side mounting lug */}
              <linearGradient id={`ld-lug-v-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FAFAFA" />
                <stop offset="32%" stopColor="#CFD2D7" />
                <stop offset="68%" stopColor="#65686E" />
                <stop offset="100%" stopColor="#8B8E94" />
              </linearGradient>
              {/* Smooth lathe-turned porcelain glaze matching the sculpted basin */}
              <linearGradient id={`ld-fob-body-${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={fobShade} />
                <stop offset="24%" stopColor={fobHighlight} />
                <stop offset="48%" stopColor={fobMid} />
                <stop offset="80%" stopColor={isDark ? "#282A2F" : "#B0B4BA"} />
                <stop offset="100%" stopColor={fobBounce} />
              </linearGradient>
              <linearGradient id={`ld-fob-v-ao-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#1A1B1E" stopOpacity="0.22" />
                <stop offset="18%" stopColor="#1A1B1E" stopOpacity="0" />
                <stop offset="76%" stopColor="#1A1B1E" stopOpacity="0" />
                <stop offset="100%" stopColor="#1A1B1E" stopOpacity={isDark ? "0.42" : "0.24"} />
              </linearGradient>
              <linearGradient id={`ld-fob-spec-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity={isDark ? "0.46" : "0.92"} />
                <stop offset="62%" stopColor="#FFFFFF" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
              </linearGradient>
              {/* Dual-pass grounded studio background shadow matching pill lighting direction */}
              <filter id={`ld-chain-sh-${uid}`} x="-90%" y="-40%" width="280%" height="220%">
                <feDropShadow
                  dx={2.1 * S}
                  dy={4.0 * S}
                  stdDeviation={2.4 * S}
                  floodColor="#14161A"
                  floodOpacity={isDark ? "0.52" : "0.18"}
                  result="broad"
                />
                <feDropShadow
                  in="SourceGraphic"
                  dx={0.85 * S}
                  dy={1.65 * S}
                  stdDeviation={0.85 * S}
                  floodColor="#14161A"
                  floodOpacity={isDark ? "0.48" : "0.20"}
                  result="tight"
                />
                <feMerge>
                  <feMergeNode in="broad" />
                  <feMergeNode in="tight" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              {/* Clip retracted beads cleanly below brushed-steel housing lip */}
              <clipPath id={`ld-chain-clip-${uid}`}>
                <rect x={-30 * S} y={(LD_PLUG_ANCHOR_Y + 0.9) * S} width={60 * S} height={48 * S} />
              </clipPath>
            </defs>

            {/* Unused refs kept null/invisible */}
            <ellipse ref={plugShadowRef} cx={0} cy={0} rx={0} ry={0} fill="none" opacity={0} />
            <ellipse ref={plugRimShadowRef} cx={0} cy={0} rx={0} ry={0} fill="none" opacity={0} />
            <ellipse ref={plugWaterFadeRef} cx={0} cy={0} rx={0} ry={0} fill="none" opacity={0} />

            {/* Fixed-pitch retracting steel ball chain + lathe-turned porcelain capsule weight */}
            <g filter={`url(#ld-chain-sh-${uid})`}>
              <g clipPath={`url(#ld-chain-clip-${uid})`}>
                <path
                  ref={wirePathRef}
                  fill="none"
                  stroke={isDark ? "#6D6E70" : "#5F6166"}
                  strokeWidth={0.54 * S}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {Array.from({ length: LD_PLUG_NUM_NODES }).map((_, idx) => (
                  <g
                    key={idx}
                    ref={(el) => {
                      beadElsRef.current[idx] = el
                    }}
                  >
                    <circle cx={0} cy={0} r={beadR} fill={`url(#ld-bead-${uid})`} />
                    <circle
                      cx={-beadR * 0.30}
                      cy={-beadR * 0.32}
                      r={beadR * 0.23}
                      fill="#FFFFFF"
                      opacity={0.86}
                    />
                  </g>
                ))}
              </g>

              {/* Sculpted Dieter-Rams glazed porcelain & brushed-steel capsule pull fob */}
              <g
                ref={plugGroupRef}
                transform={`translate(${(LD_PLUG_REST_X * S).toFixed(2)} ${(LD_PLUG_REST_Y * S).toFixed(2)})`}
              >
                {/* Top machined chrome ferrule socket gripping final chain bead */}
                <rect
                  x={-1.35 * S}
                  y={-0.1 * S}
                  width={2.7 * S}
                  height={1.65 * S}
                  rx={0.55 * S}
                  fill={`url(#ld-chrome-${uid})`}
                />
                <line
                  x1={-1.15 * S}
                  y1={0.22 * S}
                  x2={1.15 * S}
                  y2={0.22 * S}
                  stroke="#FFFFFF"
                  strokeWidth={0.32 * S}
                  opacity={0.55}
                />
                {/* Smooth lathe-turned glazed porcelain body */}
                <rect
                  x={-2.55 * S}
                  y={1.15 * S}
                  width={5.1 * S}
                  height={7.4 * S}
                  rx={2.55 * S}
                  fill={`url(#ld-fob-body-${uid})`}
                  stroke={fobStroke}
                  strokeWidth={0.28 * S}
                />
                {/* Subtle vertical ferrule & underside occlusion wrap */}
                <rect
                  x={-2.55 * S}
                  y={1.15 * S}
                  width={5.1 * S}
                  height={7.4 * S}
                  rx={2.55 * S}
                  fill={`url(#ld-fob-v-ao-${uid})`}
                />
                {/* Glossy upper-left porcelain studio reflection */}
                <rect
                  x={-1.62 * S}
                  y={1.85 * S}
                  width={1.12 * S}
                  height={4.7 * S}
                  rx={0.56 * S}
                  fill={`url(#ld-fob-spec-${uid})`}
                />
                {/* Delicate chrome base end-cap finial seated snugly inside capsule tip */}
                <ellipse
                  cx={0}
                  cy={8.28 * S}
                  rx={1.08 * S}
                  ry={0.42 * S}
                  fill={`url(#ld-chrome-${uid})`}
                />
              </g>

              {/* Single sleek machined brushed-steel pull-eyelet with curved rim flange & shadow */}
              <g>
                <ellipse
                  cx={0.35 * S}
                  cy={LD_PLUG_ANCHOR_Y * S}
                  rx={0.95 * S}
                  ry={2.05 * S}
                  fill={`url(#ld-lug-v-${uid})`}
                />
                <rect
                  x={-3.95 * S}
                  y={(LD_PLUG_ANCHOR_Y - 1.1) * S}
                  width={4.55 * S}
                  height={2.2 * S}
                  rx={1.05 * S}
                  fill={`url(#ld-lug-v-${uid})`}
                />
                {/* Fine horizontal studio sheen line along top ridge of steel lug */}
                <line
                  x1={-3.2 * S}
                  y1={(LD_PLUG_ANCHOR_Y - 0.62) * S}
                  x2={-0.1 * S}
                  y2={(LD_PLUG_ANCHOR_Y - 0.62) * S}
                  stroke="#FFFFFF"
                  strokeWidth={0.36 * S}
                  strokeLinecap="round"
                  opacity={0.72}
                />
                {/* Tiny recessed exit ring underneath where ball chain slides out */}
                <ellipse
                  cx={LD_PLUG_ANCHOR_X * S}
                  cy={(LD_PLUG_ANCHOR_Y + 0.85) * S}
                  rx={1.24 * S}
                  ry={0.48 * S}
                  fill={isDark ? "#23252A" : "#3E4046"}
                  opacity={0.86}
                />
                <ellipse
                  cx={LD_PLUG_ANCHOR_X * S}
                  cy={(LD_PLUG_ANCHOR_Y + 0.68) * S}
                  rx={1.42 * S}
                  ry={0.58 * S}
                  fill="none"
                  stroke={`url(#ld-chrome-${uid})`}
                  strokeWidth={0.42 * S}
                />
              </g>
            </g>
          </svg>

          {/* Interactive pull-and-release ONLY hit target synced to capsule weight */}
          <Button
            ref={plugHitRef}
            type="button"
            variant="unstyled"
            size="none"
            aria-label={plugVisualOut ? "Pull chain down and release to refill drain" : "Pull chain down and release to drain"}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              const ps = plugStateRef.current
              const pt = clientToPillLocal(e.clientX, e.clientY)
              ps.dragging = true
              ps.arcMode = "none"
              ps.dragMoved = false
              pullArmedRef.current = false
              ps.dragStartClientX = e.clientX
              ps.dragStartClientY = e.clientY
              ps.dragX = pt.x
              ps.dragY = pt.y - LD_PLUG_FOB_H * 0.45 * S
              setIsDraggingPlug(true)
            }}
            onPointerMove={(e) => {
              const ps = plugStateRef.current
              if (!ps.dragging) return
              e.stopPropagation()
              const moveDist = Math.hypot(e.clientX - ps.dragStartClientX, e.clientY - ps.dragStartClientY)
              if (moveDist > 4) ps.dragMoved = true
              const pt = clientToPillLocal(e.clientX, e.clientY)
              ps.dragX = pt.x
              ps.dragY = pt.y - LD_PLUG_FOB_H * 0.45 * S

              // Arm silently once stretched past the pull threshold (triggers ONLY on release!)
              const ax = LD_PLUG_ANCHOR_X * S
              const ay = LD_PLUG_ANCHOR_Y * S
              const curLen = Math.hypot(ps.dragX - ax, Math.max(0, ps.dragY - ay))
              const armThreshold = ps.plugged
                ? (LD_PLUG_CLOSED_LEN + 4.2) * S
                : (LD_PLUG_OPEN_LEN + 2.8) * S
              const nowArmed = ps.dragMoved && curLen >= armThreshold
              if (nowArmed && !pullArmedRef.current) {
                pullArmedRef.current = true
                queueWakeRef.current?.(LD_PLUG_UV_X, LD_PLUG_UV_Y, 0.25, -0.75, 0.28)
              } else if (!nowArmed && pullArmedRef.current) {
                pullArmedRef.current = false
              }
            }}
            onPointerUp={(e) => {
              const ps = plugStateRef.current
              if (!ps.dragging) return
              e.stopPropagation()
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId)
              }
              const wasArmed = pullArmedRef.current
              ps.dragging = false
              ps.dragMoved = false
              pullArmedRef.current = false
              setIsDraggingPlug(false)

              // Plain click or short tug -> spring right back with NO drain/refill action!
              if (!wasArmed) return

              if (ps.plugged) {
                ps.plugged = false
                setPlugVisualOut(true)
                if (phaseRef.current === "full" || phaseRef.current === "refilling") {
                  toggleDrainRef.current?.(LD_PLUG_UV_X, LD_PLUG_UV_Y)
                }
              } else {
                ps.plugged = true
                setPlugVisualOut(false)
                if (phaseRef.current === "empty" || phaseRef.current === "draining") {
                  toggleDrainRef.current?.(LD_PLUG_UV_X, LD_PLUG_UV_Y)
                }
              }
            }}
            onPointerCancel={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId)
              }
              plugStateRef.current.dragging = false
              plugStateRef.current.dragMoved = false
              pullArmedRef.current = false
              setIsDraggingPlug(false)
            }}
            onClick={(e) => {
              e.stopPropagation()
              // Keyboard Enter/Space only — pointer clicks never trigger the pull chain
              if (e.detail === 0) plugActionRef.current?.("toggle")
            }}
            className={cn(
              "absolute z-30 rounded-full border-0 bg-transparent p-0 select-none touch-none",
              "focus-visible:outline-2 focus-visible:outline-offset-2",
              isDark ? "focus-visible:outline-white/70" : "focus-visible:outline-zinc-900/70",
              isDraggingPlug ? "cursor-grabbing" : "cursor-grab",
            )}
            style={{
              left: (LD_PLUG_REST_X - 10) * S,
              top: (LD_PLUG_REST_Y - 3) * S,
              width: 20 * S,
              height: 18 * S,
            }}
          />
        </>
      )}
    </div>
  )
}


export default LiquidDrainButton
