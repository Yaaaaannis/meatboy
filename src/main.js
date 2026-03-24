/**
 * main.js — Entry point.
 * Initialises the Three.js WebGPU renderer (with WebGL fallback),
 * then boots the Game.
 */

import * as THREE from 'three/webgpu';
import { Game } from './Game.js';

async function main() {
  // ── Renderer ────────────────────────────────────────────────
  const renderer = new THREE.WebGPURenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping     = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  document.body.prepend(renderer.domElement);

  // Async init required for WebGPU (WGSL compilation, adapter request, etc.)
  await renderer.init();

  // ── Renderer badge ───────────────────────────────────────────
  const isWebGPU = renderer.backend?.constructor?.name?.includes('WebGPU') ||
                   renderer.backend?.isWebGPUBackend;
  document.getElementById('renderer-type').textContent =
    isWebGPU ? '⚡ WebGPU + TSL' : '🔶 WebGL + TSL';

  // ── Game ─────────────────────────────────────────────────────
  const game = new Game(renderer);
  await game.init();
  game.start();

  // ── Resize ───────────────────────────────────────────────────
  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    game.onResize();
  });
}

main().catch((err) => {
  console.error('Fatal error during init:', err);
  document.body.innerHTML = `
    <div style="color:#f44;font-family:monospace;padding:40px;font-size:18px;">
      <h2>Erreur d'initialisation</h2>
      <pre>${err.stack || err.message}</pre>
      <p style="margin-top:16px;color:#aaa;">
        Assurez-vous d'utiliser un navigateur récent (Chrome 113+ pour WebGPU).
      </p>
    </div>`;
});
