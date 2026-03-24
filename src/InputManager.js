/**
 * InputManager — keyboard state tracker
 */
export class InputManager {
  constructor() {
    this.keys = {};
    this._jumpPressedThisFrame = false;
    this._jumpConsumed         = false;

    window.addEventListener('keydown', (e) => {
      const wasDown = this.keys[e.code];
      this.keys[e.code] = true;
      if (!wasDown && this._isJumpKey(e.code)) {
        this._jumpPressedThisFrame = true;
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });
  }

  _isJumpKey(code) {
    return code === 'Space' || code === 'KeyW' || code === 'ArrowUp';
  }

  get left()  { return !!(this.keys['ArrowLeft']  || this.keys['KeyA']); }
  get right() { return !!(this.keys['ArrowRight'] || this.keys['KeyD']); }
  get jump()  { return !!(this.keys['Space'] || this.keys['KeyW'] || this.keys['ArrowUp']); }

  /** True only once per key-down event, resets next frame */
  get jumpPressed() {
    return this._jumpPressedThisFrame && !this._jumpConsumed;
  }

  consumeJump() {
    this._jumpConsumed = true;
  }

  /** Call at end of each frame */
  endFrame() {
    this._jumpPressedThisFrame = false;
    this._jumpConsumed         = false;
  }

  isAnyKey() {
    return Object.values(this.keys).some(Boolean);
  }
}
