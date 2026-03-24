/**
 * shaders.js — All TSL (Three Shading Language) materials
 * Uses Three.js node-based shader system with WebGPU/WebGL support
 */

import * as THREE from 'three/webgpu';
import {
  color,
  uniform,
  time,
  sin,
  cos,
  vec2,
  vec3,
  vec4,
  float,
  positionLocal,
  positionWorld,
  normalWorld,
  uv,
  cameraPosition,
  Fn,
  mix,
  smoothstep,
  step,
  clamp,
  abs,
  fract,
  mod,
  pow,
  length,
  normalize,
  dot,
  min,
  max,
  floor,
  attribute,
} from 'three/tsl';

// ─────────────────────────────────────────────────────────────
// PLATFORM MATERIAL — dark industrial concrete
// ─────────────────────────────────────────────────────────────
export function createPlatformMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.roughness = 0.85;
  mat.metalness = 0.05;

  // Procedural edge highlight using UV
  const uvCoord = uv();
  const edgeX = smoothstep(float(0), float(0.04), uvCoord.x)
    .mul(smoothstep(float(1), float(0.96), uvCoord.x));
  const edgeY = smoothstep(float(0), float(0.04), uvCoord.y)
    .mul(smoothstep(float(1), float(0.96), uvCoord.y));
  const edgeMask = float(1).sub(edgeX.mul(edgeY));

  // Subtle grid/noise on surface using UV
  const gridX = step(float(0.97), fract(uvCoord.x.mul(8)));
  const gridY = step(float(0.97), fract(uvCoord.y.mul(4)));
  const grid = gridX.add(gridY).clamp(0, 1).mul(0.06);

  const baseColor = color(0x1a1a22);
  const edgeCol = color(0x3a3a4a);
  const finalColor = mix(baseColor, edgeCol, edgeMask).add(vec3(grid, grid, grid));

  mat.colorNode = finalColor;
  mat.emissiveNode = edgeCol.mul(edgeMask.mul(0.08));

  return mat;
}

// ─────────────────────────────────────────────────────────────
// PLAYER MATERIAL — red glowing cube with Fresnel rim
// Accepts velocity uniform for speed-based effects
// ─────────────────────────────────────────────────────────────
export function createPlayerMaterial() {
  const velocityU = uniform(new THREE.Vector2(0, 0));

  const mat = new THREE.MeshStandardNodeMaterial();
  mat.roughness = 0.2;
  mat.metalness = 0.3;

  const speed = length(velocityU);
  const speedNorm = clamp(speed.div(10), 0, 1);

  // Fresnel rim glow
  const N = normalize(normalWorld);
  const V = normalize(cameraPosition.sub(positionWorld));
  const fresnel = pow(float(1).sub(clamp(dot(N, V), 0, 1)), float(3.5));

  // Pulsing when moving fast
  const pulse = sin(time.mul(10)).mul(0.15).add(0.85);

  const baseRed  = color(0xcc1111);
  const fastRed  = color(0xff4422);
  const rimColor = color(0xff2200);

  const bodyColor = mix(baseRed, fastRed, speedNorm.mul(pulse));
  const emissive  = rimColor.mul(fresnel.add(speedNorm.mul(0.5)));

  mat.colorNode    = bodyColor;
  mat.emissiveNode = emissive;

  return { material: mat, velocityU };
}

// ─────────────────────────────────────────────────────────────
// SAW MATERIAL — spinning metallic blade with danger glow
// ─────────────────────────────────────────────────────────────
export function createSawMaterial(speed = 3.0) {
  const speedU = uniform(speed);
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.side = THREE.DoubleSide;

  const uvC = uv();
  // Convert UV to polar coordinates centered at (0.5, 0.5)
  const centered = uvC.sub(vec2(0.5, 0.5));
  const r = length(centered);
  const angle = Fn(() => {
    // atan2 via tsl: we need to compute angle from (dx, dy)
    const dx = centered.x;
    const dy = centered.y;
    // approximate atan2 using mix of dx/dy — use time to rotate
    return time.mul(speedU);
  })();

  const TEETH = float(12);
  // Saw teeth pattern: modulate radius with fast sine wave over angle
  // We use a simplified approach: use UV transformed to polar
  const cx = centered.x;
  const cy = centered.y;

  // Spinning rotation in shader
  const rotAngle = time.mul(speedU);
  const cosA = cos(rotAngle);
  const sinA = sin(rotAngle);
  const rx = cx.mul(cosA).sub(cy.mul(sinA));
  const ry = cx.mul(sinA).add(cy.mul(cosA));

  // Polar radius and angle of rotated point
  const pr = length(vec2(rx, ry));
  // Teeth using atan approximation (use x/y ratio banded)
  const teethFreq = float(12);
  const teethWave = sin(rx.mul(teethFreq).add(ry.mul(teethFreq))).mul(0.5).add(0.5);
  const toothMod  = teethWave.mul(0.06);

  // Base disc mask
  const outerR = float(0.48);
  const innerR = float(0.12);
  const disc = smoothstep(outerR, outerR.sub(0.02), pr.sub(toothMod))
    .mul(float(1).sub(smoothstep(innerR, innerR.add(0.02), pr)));

  // Metallic coloring: bright center, dark edge
  const metal  = color(0xc0c0c0);
  const dark   = color(0x303030);
  const danger = color(0xff2200);
  const metalColor = mix(dark, metal, smoothstep(float(0.1), float(0.45), pr));
  const glowRim    = smoothstep(float(0.42), outerR, pr).mul(0.8);

  // Radial stripe pattern
  const stripes = step(float(0.5), fract(rx.add(ry).mul(6))).mul(0.08);

  const finalColor = metalColor.add(danger.mul(glowRim)).add(vec3(stripes, stripes, stripes));

  mat.colorNode   = finalColor;
  mat.opacityNode = disc;
  mat.transparent = true;

  return mat;
}

// ─────────────────────────────────────────────────────────────
// BLOOD TRAIL MATERIAL — particles that fade from red to dark
// ─────────────────────────────────────────────────────────────
export function createBloodMaterial() {
  const mat = new THREE.PointsNodeMaterial();
  mat.sizeAttenuation = true;
  mat.transparent     = true;
  mat.depthWrite      = false;
  mat.blending        = THREE.AdditiveBlending;

  // Per-particle life attribute (0=dead, 1=fresh)
  const life = attribute('particleLife', 'float');

  // Color: bright red when fresh, dark red when old
  const brightBlood = color(0xff1111);
  const darkBlood   = color(0x330000);
  const bloodColor  = mix(darkBlood, brightBlood, pow(life, float(0.5)));

  // Circular mask to make each point a disc
  // (rendered as point sprite — use built-in point coord)
  mat.colorNode   = bloodColor;
  mat.opacityNode = pow(life, float(1.5)).mul(0.85);

  return mat;
}

// ─────────────────────────────────────────────────────────────
// COIN MATERIAL — golden glowing collectible
// ─────────────────────────────────────────────────────────────
export function createCoinMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.roughness = 0.1;
  mat.metalness = 0.9;

  const t = time.mul(2);
  const sparkle = sin(t.add(positionLocal.x.mul(8))).mul(0.4).add(0.6);
  const goldBase = color(0xffaa00);
  const goldBright = color(0xffee44);

  const N = normalize(normalWorld);
  const V = normalize(cameraPosition.sub(positionWorld));
  const fresnel = pow(float(1).sub(clamp(dot(N, V), 0, 1)), float(2));

  mat.colorNode    = mix(goldBase, goldBright, sparkle);
  mat.emissiveNode = goldBright.mul(fresnel.mul(sparkle).add(0.1));

  return mat;
}

// ─────────────────────────────────────────────────────────────
// GOAL FLAG MATERIAL — green waving banner
// ─────────────────────────────────────────────────────────────
export function createGoalFlagMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.roughness = 0.6;
  mat.metalness = 0.0;
  mat.side = THREE.DoubleSide;

  const uvC = uv();
  // Wave animation in vertex-like effect via UV distortion
  const wave = sin(time.mul(4).add(uvC.x.mul(6))).mul(uvC.x.mul(0.05));

  const greenBase   = color(0x22aa44);
  const greenBright = color(0x44ff88);
  const stripe      = step(float(0.5), fract(uvC.y.mul(4))).mul(0.12);

  mat.colorNode    = mix(greenBase, greenBright, wave.add(stripe));
  mat.emissiveNode = greenBright.mul(0.25);

  return mat;
}

// ─────────────────────────────────────────────────────────────
// GOAL POLE MATERIAL — metallic flagpole
// ─────────────────────────────────────────────────────────────
export function createPoleMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.roughness = 0.3;
  mat.metalness = 0.9;
  mat.colorNode    = color(0x888899);
  mat.emissiveNode = color(0x333344);
  return mat;
}

// ─────────────────────────────────────────────────────────────
// WALL MATERIAL — dark boundary walls
// ─────────────────────────────────────────────────────────────
export function createWallMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.roughness = 0.9;
  mat.metalness = 0.0;
  const uvC = uv();
  const brickX = step(float(0.95), fract(uvC.x.mul(6)));
  const brickY = step(float(0.92), fract(uvC.y.mul(12)));
  const brick  = max(brickX, brickY).mul(0.06);
  mat.colorNode = color(0x151520).add(vec3(brick, brick, brick));
  return mat;
}

// ─────────────────────────────────────────────────────────────
// BACKGROUND — animated dark atmosphere plane
// ─────────────────────────────────────────────────────────────
export function createBackgroundMaterial() {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.side = THREE.BackSide;

  const uvC = uv();

  // Scrolling subtle grid
  const scrollX = fract(uvC.x.mul(20).add(time.mul(0.01)));
  const scrollY = fract(uvC.y.mul(20).add(time.mul(0.005)));
  const gridLine = max(
    step(float(0.97), scrollX),
    step(float(0.97), scrollY)
  ).mul(0.04);

  // Radial vignette from center
  const centered = uvC.sub(vec2(0.5, 0.5));
  const vignette = smoothstep(float(0.3), float(0.8), length(centered)).mul(0.5);

  // Subtle animated noise via sin
  const noiseLike = sin(uvC.x.mul(17).add(time.mul(0.3)))
    .mul(sin(uvC.y.mul(13).sub(time.mul(0.2))))
    .mul(0.015);

  const bg = color(0x060608);
  const gridColor = vec3(gridLine, gridLine, gridLine);
  const vignetteV = vec3(vignette, vignette, vignette).mul(0.3);

  mat.colorNode = bg.add(gridColor).sub(vignetteV).add(vec3(noiseLike, noiseLike, noiseLike));

  return mat;
}

// ─────────────────────────────────────────────────────────────
// DEATH PARTICLE MATERIAL — burst on death
// ─────────────────────────────────────────────────────────────
export function createDeathParticleMaterial() {
  const mat = new THREE.PointsNodeMaterial();
  mat.sizeAttenuation = true;
  mat.transparent     = true;
  mat.depthWrite      = false;
  mat.blending        = THREE.AdditiveBlending;

  const life = attribute('particleLife', 'float');
  mat.colorNode   = mix(color(0x220000), color(0xff3300), pow(life, float(0.3)));
  mat.opacityNode = pow(life, float(1.2));

  return mat;
}
