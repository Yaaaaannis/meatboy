/**
 * Collectible — golden coin/piece the player must pick up
 */

import * as THREE from 'three/webgpu';
import { createCoinMaterial } from './shaders.js';

export class Collectible {
  constructor(x, y, scene, world, RAPIER) {
    this.scene     = scene;
    this.world     = world;
    this.RAPIER    = RAPIER;
    this.x         = x;
    this.y         = y;
    this.collected = false;

    // ── Visual ───────────────────────────────────────────────
    const geo = new THREE.BoxGeometry(0.35, 0.35, 0.35);
    const mat = createCoinMaterial();
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.set(x, y, 0);
    scene.add(this.mesh);

    // Glow sprite behind coin
    const spriteMat = new THREE.SpriteMaterial({
      color: 0xffaa00,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
    });
    this.glow = new THREE.Sprite(spriteMat);
    this.glow.scale.setScalar(1.0);
    this.glow.position.set(x, y, -0.05);
    scene.add(this.glow);

    // ── Physics (static sensor) ──────────────────────────────
    const rbDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y);
    this.body = world.createRigidBody(rbDesc);

    const collDesc = RAPIER.ColliderDesc.ball(0.3)
      .setSensor(true)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.collider = world.createCollider(collDesc, this.body);
    this.handle   = this.collider.handle;
  }

  update(t) {
    if (this.collected) return;
    // Floating animation
    this.mesh.position.y = this.y + Math.sin(t * 2.5) * 0.12;
    this.glow.position.y = this.mesh.position.y;
    this.mesh.rotation.y = t * 2;
    // Pulse glow
    this.glow.material.opacity = 0.25 + 0.15 * Math.sin(t * 3);
    this.glow.scale.setScalar(0.9 + 0.15 * Math.sin(t * 3));
  }

  collect() {
    if (this.collected) return;
    this.collected = true;
    this.scene.remove(this.mesh);
    this.scene.remove(this.glow);
    this.world.removeCollider(this.collider, false);
    this.world.removeRigidBody(this.body);
  }

  dispose() {
    if (!this.collected) {
      this.collect();
    }
  }
}
