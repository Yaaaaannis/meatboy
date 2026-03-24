/**
 * Player — Super Meat Boy-style cube character with Rapier2D physics.
 * Features: run, jump, wall jump, coyote time, jump buffering.
 * Leaves blood trail while moving. Dies on saw contact.
 */

import * as THREE from 'three/webgpu';
import { createPlayerMaterial } from './shaders.js';
import { BloodTrail }           from './BloodTrail.js';

// ─── Physics constants ───────────────────────────────────────────────────────
const GRAVITY        = -30;
const MAX_FALL       =  -22;
const RUN_SPEED      =  8.5;
const GROUND_ACCEL   =  70;
const AIR_ACCEL      =  30;
const FRICTION       =  0.75;   // ground X-vel multiplier each frame
const AIR_FRICTION   =  0.97;
const JUMP_VEL       =  14;
const WALL_JUMP_VX   =   9;
const WALL_JUMP_VY   =  12;
const COYOTE_TIME    =  0.12;
const JUMP_BUFFER    =  0.12;
const WALL_SLIDE_VY  =  -3;     // max downward speed while wall-sliding
const PLAYER_W       =   0.45;
const PLAYER_H       =   0.45;
const DEATH_DEPTH    = -8.0;

export class Player {
  constructor(spawnX, spawnY, scene, world, RAPIER, input) {
    this.scene  = scene;
    this.world  = world;
    this.RAPIER = RAPIER;
    this.input  = input;

    this.spawnX = spawnX;
    this.spawnY = spawnY;

    this.vx = 0;
    this.vy = 0;

    // State flags
    this.onGround      = false;
    this.onWall        = 0;   // -1 = left wall, +1 = right wall, 0 = none
    this.coyoteTimer   = 0;
    this.jumpBuffer    = 0;
    this.wallJumped    = false;  // cooldown flag
    this.wallJumpTimer = 0;

    this.alive = true;
    this.justDied = false;

    this.facingRight = true;

    // ── Visual ───────────────────────────────────────────────
    const geo = new THREE.BoxGeometry(PLAYER_W, PLAYER_H, PLAYER_W);
    const { material, velocityU } = createPlayerMaterial();
    this.velocityU = velocityU;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.position.set(spawnX, spawnY, 0);
    scene.add(this.mesh);

    // Eyes (two small white dots)
    this._addEyes();

    // ── Blood trail ──────────────────────────────────────────
    this.blood = new BloodTrail(scene);

    // ── Physics ──────────────────────────────────────────────
    this._createBody(spawnX, spawnY);

    // Ground and wall sensors
    this._groundContacts = new Set();
    this._wallContacts   = { left: new Set(), right: new Set() };
  }

  _addEyes() {
    const eyeGeo = new THREE.BoxGeometry(0.08, 0.08, 0.06);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    this.eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    this.eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    this.eyeL.position.set(-0.1, 0.05, PLAYER_W / 2 + 0.01);
    this.eyeR.position.set( 0.1, 0.05, PLAYER_W / 2 + 0.01);

    this.mesh.add(this.eyeL);
    this.mesh.add(this.eyeR);
  }

  _createBody(x, y) {
    // Lock rotation so the cube doesn't tumble
    const rbDesc = this.RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y)
      .lockRotations()
      .setLinearDamping(0);   // we handle friction manually

    this.body = this.world.createRigidBody(rbDesc);

    // Main body collider (slightly smaller for feel)
    const collDesc = this.RAPIER.ColliderDesc.cuboid(PLAYER_W / 2 - 0.01, PLAYER_H / 2 - 0.01)
      .setFriction(0.0)          // We control friction manually
      .setRestitution(0.0)
      .setActiveEvents(this.RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.collider = this.world.createCollider(collDesc, this.body);
    this.handle   = this.collider.handle;

    // Ground sensor — thin strip below feet
    const groundDesc = this.RAPIER.ColliderDesc
      .cuboid(PLAYER_W / 2 - 0.05, 0.06)
      .setTranslation(0, -(PLAYER_H / 2) - 0.04)
      .setSensor(true)
      .setActiveEvents(this.RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.groundSensor = this.world.createCollider(groundDesc, this.body);
    this.groundHandle = this.groundSensor.handle;

    // Wall sensor LEFT
    const leftDesc = this.RAPIER.ColliderDesc
      .cuboid(0.06, PLAYER_H / 2 - 0.08)
      .setTranslation(-(PLAYER_W / 2) - 0.04, 0)
      .setSensor(true)
      .setActiveEvents(this.RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.wallSensorL = this.world.createCollider(leftDesc, this.body);
    this.wallLHandle = this.wallSensorL.handle;

    // Wall sensor RIGHT
    const rightDesc = this.RAPIER.ColliderDesc
      .cuboid(0.06, PLAYER_H / 2 - 0.08)
      .setTranslation( (PLAYER_W / 2) + 0.04, 0)
      .setSensor(true)
      .setActiveEvents(this.RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.wallSensorR = this.world.createCollider(rightDesc, this.body);
    this.wallRHandle = this.wallSensorR.handle;
  }

  // ── Called by Game after world.step() to register contacts ──────────────
  onSensorEnter(h1, h2) {
    const other = h1 === this.groundHandle ? h2 : (h2 === this.groundHandle ? h1 : null);
    if (other !== null && other !== this.handle && other !== this.wallLHandle && other !== this.wallRHandle) {
      this._groundContacts.add(other);
    }
    const otherL = h1 === this.wallLHandle ? h2 : (h2 === this.wallLHandle ? h1 : null);
    if (otherL !== null && otherL !== this.handle && otherL !== this.groundHandle && otherL !== this.wallRHandle) {
      this._wallContacts.left.add(otherL);
    }
    const otherR = h1 === this.wallRHandle ? h2 : (h2 === this.wallRHandle ? h1 : null);
    if (otherR !== null && otherR !== this.handle && otherR !== this.groundHandle && otherR !== this.wallLHandle) {
      this._wallContacts.right.add(otherR);
    }
  }

  onSensorExit(h1, h2) {
    const other = h1 === this.groundHandle ? h2 : (h2 === this.groundHandle ? h1 : null);
    if (other !== null) this._groundContacts.delete(other);

    const otherL = h1 === this.wallLHandle ? h2 : (h2 === this.wallLHandle ? h1 : null);
    if (otherL !== null) this._wallContacts.left.delete(otherL);

    const otherR = h1 === this.wallRHandle ? h2 : (h2 === this.wallRHandle ? h1 : null);
    if (otherR !== null) this._wallContacts.right.delete(otherR);
  }

  // ─────────────────────────────────────────────────────────────────────────
  update(dt) {
    if (!this.alive) return;

    this.justDied = false;

    const pos = this.body.translation();

    // Kill on fall-through
    if (pos.y < DEATH_DEPTH) {
      this._die();
      return;
    }

    // Determine contact state
    this.onGround = this._groundContacts.size > 0;
    const touchWallLeft  = this._wallContacts.left.size  > 0;
    const touchWallRight = this._wallContacts.right.size > 0;

    this.onWall = touchWallLeft ? -1 : (touchWallRight ? 1 : 0);

    // Get current velocity from physics body
    const linvel = this.body.linvel();
    this.vx = linvel.x;
    this.vy = linvel.y;

    // ── Coyote time ─────────────────────────────────────────
    if (this.onGround) {
      this.coyoteTimer = COYOTE_TIME;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // ── Jump buffer ─────────────────────────────────────────
    if (this.input.jumpPressed) {
      this.jumpBuffer = JUMP_BUFFER;
      this.input.consumeJump();
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    // ── Wall jump cooldown ───────────────────────────────────
    this.wallJumpTimer = Math.max(0, this.wallJumpTimer - dt);
    const canWallJump = this.wallJumpTimer <= 0;

    // ── Jump logic ───────────────────────────────────────────
    const canJump = this.coyoteTimer > 0;

    if (this.jumpBuffer > 0) {
      if (canJump) {
        // Normal jump
        this.vy = JUMP_VEL;
        this.coyoteTimer   = 0;
        this.jumpBuffer    = 0;
        this.onGround      = false;
      } else if (this.onWall !== 0 && canWallJump) {
        // Wall jump — kick away from wall
        const dir = -this.onWall; // kick opposite to wall
        this.vx = dir * WALL_JUMP_VX;
        this.vy = WALL_JUMP_VY;
        this.jumpBuffer    = 0;
        this.wallJumpTimer = 0.25;
        this.facingRight   = dir > 0;
      }
    }

    // ── Variable jump height (let go to cut jump) ────────────
    if (!this.input.jump && this.vy > 0) {
      this.vy -= dt * 45; // pull down faster when button released
    }

    // ── Horizontal movement ──────────────────────────────────
    const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);

    if (this.wallJumpTimer > 0) {
      // Reduced horizontal control during wall jump
      const accel = AIR_ACCEL * 0.4;
      this.vx += moveDir * accel * dt;
    } else if (this.onGround) {
      const accel = GROUND_ACCEL;
      if (moveDir !== 0) {
        this.vx += moveDir * accel * dt;
        this.vx = Math.sign(this.vx) * Math.min(Math.abs(this.vx), RUN_SPEED);
        this.facingRight = moveDir > 0;
      } else {
        // Friction
        this.vx *= Math.pow(FRICTION, dt * 60);
      }
    } else {
      // Air control
      if (moveDir !== 0) {
        this.vx += moveDir * AIR_ACCEL * dt;
        this.vx = Math.sign(this.vx) * Math.min(Math.abs(this.vx), RUN_SPEED);
        this.facingRight = moveDir > 0;
      } else {
        this.vx *= Math.pow(AIR_FRICTION, dt * 60);
      }
    }

    // ── Gravity ──────────────────────────────────────────────
    this.vy += GRAVITY * dt;
    this.vy  = Math.max(this.vy, MAX_FALL);

    // ── Wall slide ───────────────────────────────────────────
    if (this.onWall !== 0 && !this.onGround && this.vy < WALL_SLIDE_VY) {
      this.vy = WALL_SLIDE_VY;
    }

    // ── Apply to physics body ────────────────────────────────
    this.body.setLinvel({ x: this.vx, y: this.vy }, true);

    // ── Sync mesh ────────────────────────────────────────────
    const newPos = this.body.translation();
    this.mesh.position.set(newPos.x, newPos.y, 0);

    // Squash & stretch effect
    const speed = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    const squat = this.onGround && Math.abs(this.vx) > 1 ? 0.88 : 1.0;
    const stretch = this.vy > 2 ? 1.12 : (this.vy < -5 ? 0.88 : 1.0);
    this.mesh.scale.set(
      squat  * (this.facingRight ? 1 : -1),
      stretch,
      1
    );

    // Wall-slide tilt
    if (this.onWall !== 0 && !this.onGround) {
      this.mesh.rotation.z = -this.onWall * 0.2;
    } else {
      this.mesh.rotation.z *= 0.8;
    }

    // Update velocity uniform for shader
    this.velocityU.value.set(this.vx, this.vy);

    // ── Blood trail ──────────────────────────────────────────
    this.blood.emitTrail(newPos.x, newPos.y, this.vx, this.vy, dt);
    this.blood.update(dt);
  }

  _die() {
    if (!this.alive) return;
    this.alive    = false;
    this.justDied = true;

    const pos = this.body.translation();
    this.blood.emitDeath(pos.x, pos.y);

    this.scene.remove(this.mesh);
    this.world.removeRigidBody(this.body);

    this._groundContacts.clear();
    this._wallContacts.left.clear();
    this._wallContacts.right.clear();
  }

  respawn() {
    // Fully rebuild body at spawn
    this._createBody(this.spawnX, this.spawnY);

    this.scene.add(this.mesh);
    this.mesh.position.set(this.spawnX, this.spawnY, 0);
    this.mesh.scale.set(1, 1, 1);
    this.mesh.rotation.z = 0;

    this.vx = 0;
    this.vy = 0;
    this.coyoteTimer   = 0;
    this.jumpBuffer    = 0;
    this.wallJumpTimer = 0;
    this.alive         = true;
    this.justDied      = false;
  }

  getPosition() {
    if (!this.alive) return { x: this.spawnX, y: this.spawnY };
    const t = this.body.translation();
    return { x: t.x, y: t.y };
  }

  /** Returns true if the given collider handle belongs to this player */
  ownsHandle(h) {
    return h === this.handle
        || h === this.groundHandle
        || h === this.wallLHandle
        || h === this.wallRHandle;
  }

  dispose() {
    this.scene.remove(this.mesh);
    if (this.alive) this.world.removeRigidBody(this.body);
    this.blood.dispose();
  }
}
