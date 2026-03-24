/**
 * Saw — rotating circular saw obstacle with Rapier2D sensor collider
 */

import * as THREE from 'three/webgpu';
import { createSawMaterial } from './shaders.js';

export class Saw {
  /**
   * @param {object}   opts
   * @param {number}   opts.x           - world X center
   * @param {number}   opts.y           - world Y center
   * @param {number}   [opts.radius=0.5]
   * @param {number}   [opts.speed=3]   - rotation speed (visual)
   * @param {number}   [opts.moveAmpX=0] - horizontal oscillation amplitude
   * @param {number}   [opts.moveAmpY=0]
   * @param {number}   [opts.moveFreq=1]
   * @param {THREE.Scene} scene
   * @param {RAPIER.World} world
   * @param {typeof RAPIER} RAPIER
   */
  constructor(opts, scene, world, RAPIER) {
    this.originX  = opts.x;
    this.originY  = opts.y;
    this.radius   = opts.radius   ?? 0.5;
    this.speed    = opts.speed    ?? 3;
    this.moveAmpX = opts.moveAmpX ?? 0;
    this.moveAmpY = opts.moveAmpY ?? 0;
    this.moveFreq = opts.moveFreq ?? 1;
    this.phase    = opts.phase    ?? 0;

    this.RAPIER = RAPIER;
    this.world  = world;
    this.scene  = scene;

    // ── Visual ───────────────────────────────────────────────
    const geo = new THREE.CircleGeometry(this.radius, 32);
    const mat = createSawMaterial(this.speed);

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.set(opts.x, opts.y, 0.05);
    scene.add(this.mesh);

    // Outer glow ring
    const ringGeo = new THREE.RingGeometry(this.radius * 0.9, this.radius * 1.1, 32);
    const ringMat = new THREE.MeshBasicNodeMaterial ? new THREE.MeshBasicNodeMaterial() : new THREE.MeshBasicMaterial();
    ringMat.color = new THREE.Color(0xff2200);
    ringMat.transparent = true;
    ringMat.opacity = 0.15;
    ringMat.side = THREE.DoubleSide;
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.position.set(opts.x, opts.y, 0.04);
    scene.add(this.ring);

    // ── Physics (kinematic sensor) ───────────────────────────
    const rbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
      .setTranslation(opts.x, opts.y);
    this.body = world.createRigidBody(rbDesc);

    const collDesc = RAPIER.ColliderDesc.ball(this.radius * 0.88)
      .setSensor(true)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.collider = world.createCollider(collDesc, this.body);
    this.handle = this.collider.handle;
  }

  update(t) {
    const x = this.originX + Math.sin(t * this.moveFreq + this.phase) * this.moveAmpX;
    const y = this.originY + Math.sin(t * this.moveFreq * 0.7 + this.phase) * this.moveAmpY;

    // Move kinematic body
    this.body.setNextKinematicTranslation({ x, y });

    // Sync mesh
    this.mesh.position.set(x, y, 0.05);
    this.ring.position.set(x, y, 0.04);

    // Pulse ring opacity
    this.ring.material.opacity = 0.1 + 0.1 * Math.sin(t * 4);
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.scene.remove(this.ring);
    this.world.removeRigidBody(this.body);
  }
}
