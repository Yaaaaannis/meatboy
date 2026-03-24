/**
 * Level — geometry + physics bodies for all platforms, walls, and layout.
 * Also creates all saws, coins, and the goal object.
 */

import * as THREE from 'three/webgpu';
import {
  createPlatformMaterial,
  createWallMaterial,
  createBackgroundMaterial,
} from './shaders.js';
import { Saw }         from './Saw.js';
import { Collectible } from './Collectible.js';
import { Goal }        from './Goal.js';

// ─── Level Definition ────────────────────────────────────────────────────────
//  Platforms: [cx, cy, width, height]
//  Walls:     [cx, cy, width, height]
//  Saws:      { x, y, radius, speed, moveAmpX, moveAmpY, moveFreq, phase }
//  Coins:     [cx, cy]
//  Spawn:     [cx, cy]
//  Goal:      [cx, cy]  (base of pole)
// ─────────────────────────────────────────────────────────────────────────────

const LEVEL = {
  spawn: [-5.5, -3.5],

  platforms: [
    // Start zone
    [-5, -4.0, 5.0, 0.5],   // 0 — wide start platform

    // Mid-low
    [ 0.0, -2.0, 3.0, 0.5], // 1
    [ 4.5, -0.5, 3.5, 0.5], // 2 — coin 1 above
    [-2.5,  1.0, 3.0, 0.5], // 3
    [-5.5,  3.0, 3.0, 0.5], // 4 — coin 2 above, near left wall

    // Mid
    [ 3.0,  3.0, 3.0, 0.5], // 5 — saw here
    [ 0.5,  5.5, 3.5, 0.5], // 6
    [ 5.5,  7.5, 3.0, 0.5], // 7 — near right wall, saw here

    // Upper
    [-1.5,  9.5, 3.5, 0.5], // 8 — coin 3 above
    [-5.5, 11.0, 3.0, 0.5], // 9 — near left wall
    [ 2.5, 13.0, 4.0, 0.5], // 10 — goal platform
  ],

  walls: [
    // Boundary walls (left/right) — tall
    [-9.5,  4.5,  1.0, 22.0],  // left
    [ 9.5,  4.5,  1.0, 22.0],  // right
    // Floor (death zone top surface, acts as visual only — we use out-of-bounds kill)
    [ 0.0, -6.5, 20.0,  0.5],  // floor boundary
  ],

  saws: [
    // On platform 5
    { x: 3.0,  y: 3.75, radius: 0.45, speed: 4 },
    // On platform 7
    { x: 5.5,  y: 8.25, radius: 0.45, speed: -5 },
    // Moving saw between platforms 3 and 4
    { x: -2.0, y: 1.8, radius: 0.40, speed: 3.5, moveAmpX: 2.5, moveFreq: 1.2, phase: 0 },
    // Moving saw near upper section
    { x:  1.0, y: 6.5, radius: 0.42, speed: -3, moveAmpX: 1.8, moveFreq: 0.9, phase: 1.5 },
  ],

  coins: [
    [ 4.5,  0.3],  // coin 1 — above platform 2
    [-5.5,  3.8],  // coin 2 — above platform 4
    [-1.5, 10.3],  // coin 3 — above platform 8
  ],

  goal: [2.5, 13.5],  // base position of flag (above platform 10)
};

export class Level {
  constructor(scene, world, RAPIER) {
    this.scene  = scene;
    this.world  = world;
    this.RAPIER = RAPIER;

    this.saws        = [];
    this.collectibles = [];
    this.goal        = null;

    this.spawnX = LEVEL.spawn[0];
    this.spawnY = LEVEL.spawn[1];

    // Kill Y threshold
    this.killY = -8.0;
  }

  create() {
    this._createBackground();
    this._createPlatforms();
    this._createWalls();
    this._createSaws();
    this._createCoins();
    this._createGoal();
    this._createAmbientLights();
  }

  _createBackground() {
    // Large sphere or box behind everything
    const geo = new THREE.SphereGeometry(60, 32, 16);
    const mat = createBackgroundMaterial();
    const bg  = new THREE.Mesh(geo, mat);
    bg.position.set(0, 4, 0);
    this.scene.add(bg);
  }

  _createPlatforms() {
    const mat = createPlatformMaterial();
    this._platforms = [];

    for (const [cx, cy, w, h] of LEVEL.platforms) {
      // Visual
      const geo  = new THREE.BoxGeometry(w, h, 0.5);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, cy, 0);
      this.scene.add(mesh);

      // Physics — static body
      const rbDesc = this.RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy);
      const body   = this.world.createRigidBody(rbDesc);

      const collDesc = this.RAPIER.ColliderDesc.cuboid(w / 2, h / 2)
        .setFriction(0.4)
        .setRestitution(0.0);
      const collider = this.world.createCollider(collDesc, body);

      this._platforms.push({ mesh, body, collider });
    }
  }

  _createWalls() {
    const mat = createWallMaterial();
    this._walls = [];

    for (const [cx, cy, w, h] of LEVEL.walls) {
      const geo  = new THREE.BoxGeometry(w, h, 0.5);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cx, cy, 0);
      this.scene.add(mesh);

      const rbDesc = this.RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy);
      const body   = this.world.createRigidBody(rbDesc);

      const collDesc = this.RAPIER.ColliderDesc.cuboid(w / 2, h / 2)
        .setFriction(0.1)
        .setRestitution(0.0);
      this.world.createCollider(collDesc, body);

      this._walls.push({ mesh, body });
    }
  }

  _createSaws() {
    for (const opts of LEVEL.saws) {
      const saw = new Saw(opts, this.scene, this.world, this.RAPIER);
      this.saws.push(saw);
    }
  }

  _createCoins() {
    for (const [cx, cy] of LEVEL.coins) {
      const c = new Collectible(cx, cy, this.scene, this.world, this.RAPIER);
      this.collectibles.push(c);
    }
  }

  _createGoal() {
    this.goal = new Goal(
      LEVEL.goal[0],
      LEVEL.goal[1],
      this.scene,
      this.world,
      this.RAPIER,
    );
  }

  _createAmbientLights() {
    // Red point lights for atmosphere
    const redLight = new THREE.PointLight(0xff2200, 1.5, 12);
    redLight.position.set(-3, 1, 3);
    this.scene.add(redLight);

    const blueLight = new THREE.PointLight(0x2244ff, 0.8, 10);
    blueLight.position.set(5, 7, 3);
    this.scene.add(blueLight);

    const goalLight = new THREE.PointLight(0x44ff88, 2.0, 6);
    goalLight.position.set(LEVEL.goal[0], LEVEL.goal[1] + 2, 3);
    this.scene.add(goalLight);
  }

  update(t) {
    for (const saw of this.saws) saw.update(t);
    for (const c of this.collectibles) c.update(t);
    this.goal.update(t);
  }

  getSawHandles() {
    return this.saws.map(s => s.handle);
  }

  getCoinHandles() {
    return this.collectibles.map(c => c.handle);
  }

  getGoalHandle() {
    return this.goal.handle;
  }

  dispose() {
    for (const saw of this.saws) saw.dispose();
    for (const c of this.collectibles) c.dispose();
    this.goal.dispose();
  }
}
