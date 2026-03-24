/**
 * Game — main orchestrator: physics world, scene, game loop, state machine.
 *
 * States:
 *   'title'   → waiting for first input
 *   'playing' → normal gameplay
 *   'dead'    → brief death animation, then respawn
 *   'win'     → player reached goal with all coins
 */

import * as THREE from 'three/webgpu';
import { PostProcessing } from 'three/webgpu';
import { pass }           from 'three/tsl';
import { bloom }          from 'three/addons/tsl/display/BloomNode.js';
import RAPIER from '@dimforge/rapier2d-compat';

import { InputManager } from './InputManager.js';
import { Level }        from './Level.js';
import { Player }       from './Player.js';

const DEATH_DELAY = 0.6; // seconds before respawn after death

export class Game {
  constructor(renderer) {
    this.renderer = renderer;

    this.scene  = new THREE.Scene();
    this.camera = null;

    this.world   = null;
    this.events  = null;

    this.input  = new InputManager();
    this.level  = null;
    this.player = null;

    this.state      = 'title';
    this.deaths     = 0;
    this.coinsFound = 0;
    this.totalCoins = 3;
    this.deathTimer = 0;

    this.clock     = new THREE.Clock(false);
    this.totalTime = 0;

    // Post-processing
    this.postProcessing = null;

    // Camera target for smooth follow
    this._camTargetX = 0;
    this._camTargetY = 0;
    this._camShake   = 0;
  }

  // ─────────────────────────────────────────────────────────────────────────
  async init() {
    await RAPIER.init();

    // ── Physics world ────────────────────────────────────────
    this.world  = new RAPIER.World({ x: 0, y: -30 });
    this.events = new RAPIER.EventQueue(true);

    // ── Camera ───────────────────────────────────────────────
    const aspect = window.innerWidth / window.innerHeight;
    this.camera  = new THREE.PerspectiveCamera(55, aspect, 0.1, 200);
    this.camera.position.set(0, 2, 22);

    // ── Lighting ─────────────────────────────────────────────
    const ambient = new THREE.AmbientLight(0x111122, 1.5);
    this.scene.add(ambient);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
    dirLight.position.set(3, 10, 8);
    this.scene.add(dirLight);

    // ── Level ────────────────────────────────────────────────
    this.level = new Level(this.scene, this.world, RAPIER);
    this.level.create();

    // ── Player ───────────────────────────────────────────────
    this.player = new Player(
      this.level.spawnX,
      this.level.spawnY,
      this.scene,
      this.world,
      RAPIER,
      this.input,
    );

    // ── Post-processing (bloom) ───────────────────────────────
    try {
      this.postProcessing = new PostProcessing(this.renderer);
      const scenePass    = pass(this.scene, this.camera);
      const bloomEffect  = bloom(scenePass, 1.2, 0.5, 0.85);
      this.postProcessing.outputNode = bloomEffect;
    } catch (e) {
      // bloom may not be available in all builds; fall back gracefully
      console.warn('Bloom unavailable, rendering without post-processing:', e.message);
      this.postProcessing = null;
    }

    // ── Initial camera position ──────────────────────────────
    this._camTargetX = this.level.spawnX;
    this._camTargetY = this.level.spawnY;
  }

  // ─────────────────────────────────────────────────────────────────────────
  start() {
    this.clock.start();
    this._animate();
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this._update(dt);
    this._render();
    this.input.endFrame();
  }

  // ─────────────────────────────────────────────────────────────────────────
  _update(dt) {
    switch (this.state) {
      case 'title':   this._updateTitle(dt);   break;
      case 'playing': this._updatePlaying(dt); break;
      case 'dead':    this._updateDead(dt);    break;
      case 'win':                               break;
    }
  }

  _updateTitle(dt) {
    // Animate level objects even on title screen
    this.totalTime += dt;
    this.level.update(this.totalTime);
    this.player.blood.update(dt);

    if (this.input.isAnyKey()) {
      this.state = 'playing';
      document.getElementById('overlay').classList.add('hidden');
      setTimeout(() => {
        document.getElementById('overlay').style.display = 'none';
      }, 500);
    }

    this._updateCamera(dt, this.level.spawnX, this.level.spawnY + 3);
  }

  _updatePlaying(dt) {
    this.totalTime += dt;

    // ── Step physics ─────────────────────────────────────────
    this.world.step(this.events);

    // ── Drain collision events ───────────────────────────────
    this.events.drainCollisionEvents((h1, h2, started) => {
      this._handleCollision(h1, h2, started);
    });

    // ── Update player ────────────────────────────────────────
    this.player.update(dt);

    if (this.player.justDied) {
      this._onPlayerDied();
      return;
    }

    // ── Update level objects ─────────────────────────────────
    this.level.update(this.totalTime);

    // ── Camera ───────────────────────────────────────────────
    const pos = this.player.getPosition();
    this._updateCamera(dt, pos.x, pos.y);
  }

  _updateDead(dt) {
    this.totalTime  += dt;
    this.deathTimer -= dt;

    // Keep blood animating
    this.player.blood.update(dt);
    this.level.update(this.totalTime);

    // Camera stays put during death
    this._updateCamera(dt, this._camTargetX, this._camTargetY);

    if (this._camShake > 0) {
      this._camShake -= dt * 3;
    }

    if (this.deathTimer <= 0) {
      this._respawn();
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  _handleCollision(h1, h2, started) {
    // Forward sensor enter/exit to player (for ground/wall detection)
    if (started) {
      this.player.onSensorEnter(h1, h2);
    } else {
      this.player.onSensorExit(h1, h2);
    }

    if (!started) return;

    // Determine if one side is the player (any player collider handle)
    const p1 = this.player.ownsHandle(h1);
    const p2 = this.player.ownsHandle(h2);
    const playerInvolved = p1 || p2;
    const otherHandle = p1 ? h2 : h2; // whichever isn't necessarily player

    if (!playerInvolved) return;

    // Check saw collisions
    const sawHandles = this.level.getSawHandles();
    for (const sh of sawHandles) {
      if (h1 === sh || h2 === sh) {
        this.player._die();
        this._onPlayerDied();
        return;
      }
    }

    // Check coin collisions — only count when main body collider is involved
    // (avoids double-counting from sub-sensors)
    const mainHandle = this.player.handle;
    const coinHandles = this.level.getCoinHandles();
    for (let i = 0; i < coinHandles.length; i++) {
      const ch = coinHandles[i];
      if ((h1 === mainHandle && h2 === ch) ||
          (h2 === mainHandle && h1 === ch)) {
        const coin = this.level.collectibles[i];
        if (!coin.collected) {
          coin.collect();
          this.coinsFound++;
          this._updateCoinsUI();
        }
        return;
      }
    }

    // Check goal collision
    const goalHandle = this.level.getGoalHandle();
    if ((h1 === goalHandle || h2 === goalHandle)) {
      if (this.coinsFound >= this.totalCoins) {
        this._onWin();
      }
      return;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  _onPlayerDied() {
    if (this.state !== 'playing') return;

    this.deaths++;
    this.state      = 'dead';
    this.deathTimer = DEATH_DELAY;
    this._camShake  = 1.0;

    // Update HUD
    document.getElementById('death-count').textContent = this.deaths;

    // Flash red overlay
    const overlay = document.getElementById('death-overlay');
    overlay.style.opacity = '0.6';
    setTimeout(() => { overlay.style.opacity = '0'; }, 120);
  }

  _respawn() {
    // Remove old physics body, recreate player mesh
    this.player.respawn();

    // Reset camera
    this._camTargetX = this.player.spawnX;
    this._camTargetY = this.player.spawnY;
    this._camShake   = 0;

    this.state = 'playing';
  }

  _onWin() {
    if (this.state === 'win') return;
    this.state = 'win';

    const elapsed = Math.round(this.totalTime);
    const m = Math.floor(elapsed / 60);
    const s = elapsed % 60;

    const winOverlay = document.getElementById('win-overlay');
    document.getElementById('win-stats').innerHTML =
      `Temps : ${m}:${String(s).padStart(2,'0')}<br>Morts : ${this.deaths}<br>Pièces : ${this.coinsFound}/${this.totalCoins}`;
    winOverlay.classList.add('visible');
  }

  // ─────────────────────────────────────────────────────────────────────────
  _updateCamera(dt, targetX, targetY) {
    // Smooth follow with lead-ahead
    const lerpX = 4 * dt;
    const lerpY = 3 * dt;

    // Small lead in velocity direction
    const vx = this.player.alive ? this.player.vx : 0;
    const leadX = vx * 0.4;

    this._camTargetX += (targetX + leadX - this._camTargetX) * lerpX;
    this._camTargetY += (targetY + 2    - this._camTargetY) * lerpY;

    // Clamp camera so we don't go too far off level
    this._camTargetX = Math.max(-8, Math.min(8, this._camTargetX));
    this._camTargetY = Math.max(-3, Math.min(18, this._camTargetY));

    // Shake offset
    const shakeAmt = this._camShake;
    const sx = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt * 0.4 : 0;
    const sy = shakeAmt > 0 ? (Math.random() - 0.5) * shakeAmt * 0.3 : 0;

    this.camera.position.x = this._camTargetX + sx;
    this.camera.position.y = this._camTargetY + sy;
    this.camera.position.z = 22;

    this.camera.lookAt(this._camTargetX, this._camTargetY, 0);
  }

  // ─────────────────────────────────────────────────────────────────────────
  _updateCoinsUI() {
    for (let i = 0; i < this.totalCoins; i++) {
      const pip = document.getElementById(`pip-${i}`);
      if (i < this.coinsFound) pip.classList.add('collected');
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  _render() {
    if (this.postProcessing) {
      this.postProcessing.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    // PostProcessing resizes automatically with the renderer
  }
}
