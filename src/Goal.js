/**
 * Goal — end flag the player must reach after collecting all 3 coins
 */

import * as THREE from 'three/webgpu';
import { createGoalFlagMaterial, createPoleMaterial } from './shaders.js';

export class Goal {
  constructor(x, y, scene, world, RAPIER) {
    this.scene  = scene;
    this.world  = world;
    this.RAPIER = RAPIER;
    this.x      = x;
    this.y      = y;

    // ── Flag pole ────────────────────────────────────────────
    const poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 2.5, 8);
    const poleMat = createPoleMaterial();
    this.pole = new THREE.Mesh(poleGeo, poleMat);
    this.pole.position.set(x, y + 1.25, 0);
    scene.add(this.pole);

    // ── Flag banner ──────────────────────────────────────────
    const flagGeo = new THREE.PlaneGeometry(0.8, 0.5, 8, 4);
    const flagMat = createGoalFlagMaterial();
    this.flag = new THREE.Mesh(flagGeo, flagMat);
    this.flag.position.set(x + 0.4, y + 2.2, 0);
    scene.add(this.flag);

    // ── Glow halo ────────────────────────────────────────────
    const haloMat = new THREE.SpriteMaterial({
      color: 0x44ff88,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
    });
    this.halo = new THREE.Sprite(haloMat);
    this.halo.scale.setScalar(2.0);
    this.halo.position.set(x, y + 1.0, -0.1);
    scene.add(this.halo);

    // ── Physics sensor ───────────────────────────────────────
    const rbDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y + 1.0);
    this.body = world.createRigidBody(rbDesc);

    const collDesc = RAPIER.ColliderDesc.cuboid(0.5, 1.2)
      .setSensor(true)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.collider = world.createCollider(collDesc, this.body);
    this.handle   = this.collider.handle;
  }

  update(t) {
    // Subtle pole sway
    this.pole.rotation.z = Math.sin(t * 0.8) * 0.02;
    this.flag.rotation.z = Math.sin(t * 0.8) * 0.02;

    // Halo pulse
    this.halo.material.opacity = 0.15 + 0.1 * Math.sin(t * 2);
    this.halo.scale.setScalar(1.8 + 0.3 * Math.sin(t * 2));

    // Spin flag slightly when close... (always spin a bit)
    this.flag.position.x = this.x + 0.4 + Math.sin(t * 3) * 0.05;
  }

  dispose() {
    this.scene.remove(this.pole);
    this.scene.remove(this.flag);
    this.scene.remove(this.halo);
    this.world.removeRigidBody(this.body);
  }
}
