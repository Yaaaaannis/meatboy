/**
 * BloodTrail — GPU-friendly blood particle system using TSL materials.
 * Particles are stored in typed arrays and updated on CPU each frame,
 * then uploaded to a THREE.Points geometry with custom TSL node material.
 */

import * as THREE from 'three/webgpu';
import { createBloodMaterial, createDeathParticleMaterial } from './shaders.js';

const MAX_TRAIL  = 512;  // trail drips
const MAX_BURST  = 256;  // death burst particles

// ─── Trail drip ─────────────────────────────────────────────────────────────

export class BloodTrail {
  constructor(scene) {
    this.scene  = scene;
    this.count  = MAX_TRAIL;
    this.head   = 0; // ring-buffer index

    // Per-particle data
    this.positions = new Float32Array(MAX_TRAIL * 3); // x,y,z
    this.velocities = new Float32Array(MAX_TRAIL * 2); // vx,vy
    this.lives      = new Float32Array(MAX_TRAIL);     // 0..1
    this.maxLives   = new Float32Array(MAX_TRAIL);

    // Fill with safe defaults (off-screen)
    for (let i = 0; i < MAX_TRAIL; i++) {
      this.positions[i * 3 + 0] = -9999;
      this.positions[i * 3 + 1] = -9999;
      this.positions[i * 3 + 2] = 0;
    }

    this.geo = new THREE.BufferGeometry();
    this.posAttr  = new THREE.BufferAttribute(this.positions, 3);
    this.lifeAttr = new THREE.BufferAttribute(this.lives, 1);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.lifeAttr.setUsage(THREE.DynamicDrawUsage);

    this.geo.setAttribute('position',    this.posAttr);
    this.geo.setAttribute('particleLife', this.lifeAttr);

    this.material = createBloodMaterial();
    this.material.size = 0.18;

    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder   = 1;
    scene.add(this.points);

    this._spawnTimer = 0;
  }

  /**
   * Spawn a few trail drips at the player position while running
   */
  emitTrail(px, py, vx, vy, dt) {
    this._spawnTimer -= dt;
    if (this._spawnTimer > 0) return;

    const speed = Math.sqrt(vx * vx + vy * vy);
    if (speed < 0.5) return;

    const count = Math.floor(speed / 4) + 1;
    this._spawnTimer = 0.04;

    for (let i = 0; i < count; i++) {
      this._spawn(
        px + (Math.random() - 0.5) * 0.25,
        py - 0.2 + (Math.random() - 0.5) * 0.15,
        vx * 0.1 + (Math.random() - 0.5) * 0.8,
        vy * 0.05 - Math.random() * 1.5,
        0.8 + Math.random() * 0.8
      );
    }
  }

  /**
   * Burst on death
   */
  emitDeath(px, py) {
    for (let i = 0; i < 40; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd   = 1.5 + Math.random() * 5;
      this._spawn(
        px + (Math.random() - 0.5) * 0.4,
        py + (Math.random() - 0.5) * 0.4,
        Math.cos(angle) * spd,
        Math.sin(angle) * spd + 1,
        1.5 + Math.random() * 1.5
      );
    }
  }

  _spawn(x, y, vx, vy, life) {
    const i = this.head;
    this.head = (this.head + 1) % MAX_TRAIL;

    this.positions[i * 3 + 0] = x;
    this.positions[i * 3 + 1] = y;
    this.positions[i * 3 + 2] = -0.1;
    this.velocities[i * 2 + 0] = vx;
    this.velocities[i * 2 + 1] = vy;
    this.lives[i]    = 1.0;
    this.maxLives[i] = life;
  }

  update(dt) {
    const GRAVITY = -8;
    for (let i = 0; i < MAX_TRAIL; i++) {
      if (this.lives[i] <= 0) continue;

      // Update position
      this.positions[i * 3 + 0] += this.velocities[i * 2 + 0] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 2 + 1] * dt;

      // Gravity
      this.velocities[i * 2 + 1] += GRAVITY * dt;

      // Dampen velocity
      this.velocities[i * 2 + 0] *= 0.96;
      this.velocities[i * 2 + 1] *= 0.99;

      // Drain life
      this.lives[i] -= dt / this.maxLives[i];
      if (this.lives[i] < 0) {
        this.lives[i] = 0;
        // Move off-screen
        this.positions[i * 3 + 0] = -9999;
      }
    }

    this.posAttr.needsUpdate  = true;
    this.lifeAttr.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.points);
    this.geo.dispose();
    this.material.dispose();
  }
}
