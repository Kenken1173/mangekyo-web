// Smooth circular pointer-drag & inertia rotator for the kaleidoscope barrel

import { clamp } from '../../math/vec3.js';

function normalizeAngleDelta(delta) {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class DragRotator {
  /**
   * @param {HTMLElement} element
   * @param {{ onDoubleTap?: () => void, onInteract?: () => void }} [options]
   */
  constructor(element, { onDoubleTap, onInteract } = {}) {
    this._element = element;
    this._onDoubleTap = typeof onDoubleTap === 'function' ? onDoubleTap : null;
    this._onInteract = typeof onInteract === 'function' ? onInteract : null;

    // Active drag tracking
    this._activePointerId = null;
    this._startX = 0;
    this._startY = 0;
    this._startTime = 0;
    this._totalMoveDist = 0;

    // Angular state
    this._lastAngle = 0;
    this._hasValidAngle = false;
    this._lastMoveTime = 0;
    this._pendingDragDelta = 0;
    this._dragVelocity = 0;
    this._angularVelocity = 0;
    this._reportedVelocity = 0;

    // Double-tap / double-click detection
    this._lastTapTime = 0;
    this._lastTapX = 0;
    this._lastTapY = 0;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onPointerCancel = this._handlePointerCancel.bind(this);
    this._onWheel = this._handleWheel.bind(this);

    if (this._element) {
      this._element.addEventListener('pointerdown', this._onPointerDown);
      this._element.addEventListener('pointermove', this._onPointerMove);
      this._element.addEventListener('pointerup', this._onPointerUp);
      this._element.addEventListener('pointercancel', this._onPointerCancel);
      this._element.addEventListener('wheel', this._onWheel, { passive: false });
    }
  }

  _angleFromEvent(e) {
    const rect = this._element.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    return {
      angle: Math.atan2(dy, dx),
      radius: Math.hypot(dx, dy),
    };
  }

  _handlePointerDown(e) {
    // Only respond to primary button for mouse pointers
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this._activePointerId !== null) return;

    this._activePointerId = e.pointerId;
    try {
      this._element.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore capture errors on detached or synthetic events
    }

    const now = performance.now();
    this._startX = e.clientX;
    this._startY = e.clientY;
    this._startTime = now;
    this._totalMoveDist = 0;
    this._lastMoveTime = now;

    const { angle, radius } = this._angleFromEvent(e);
    this._lastAngle = angle;
    this._hasValidAngle = radius >= 6;

    // Catching the barrel stops residual coasting inertia cleanly
    this._angularVelocity = 0;
    this._dragVelocity = 0;
    this._pendingDragDelta = 0;

    this._onInteract?.();
  }

  _handlePointerMove(e) {
    if (e.pointerId !== this._activePointerId) return;

    const dist = Math.hypot(e.clientX - this._startX, e.clientY - this._startY);
    if (dist > this._totalMoveDist) {
      this._totalMoveDist = dist;
    }

    const { angle, radius } = this._angleFromEvent(e);
    if (radius < 6) {
      // Avoid angular discontinuity when crossing the exact center
      this._hasValidAngle = false;
      return;
    }

    const now = performance.now();
    if (this._hasValidAngle) {
      let dAngle = normalizeAngleDelta(angle - this._lastAngle);
      // Softly attenuate near the center where small pixel motion creates large angle swings
      if (radius < 22) {
        dAngle *= clamp((radius - 6) / 16, 0.2, 1.0);
      }
      dAngle = clamp(dAngle, -0.5, 0.5);

      this._pendingDragDelta += dAngle;

      const dtSec = Math.max((now - this._lastMoveTime) / 1000, 1 / 240);
      const instVel = clamp(dAngle / dtSec, -18, 18);
      const smooth = 1 - Math.exp(-dtSec * 22);
      this._dragVelocity += (instVel - this._dragVelocity) * smooth;
    }

    this._lastAngle = angle;
    this._hasValidAngle = true;
    this._lastMoveTime = now;
  }

  _finishPointer(e, allowTapDetection) {
    if (e.pointerId !== this._activePointerId) return;

    try {
      if (this._element.hasPointerCapture?.(e.pointerId)) {
        this._element.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const now = performance.now();
    const idleMs = now - this._lastMoveTime;
    const releaseScale = idleMs > 110 ? 0 : Math.exp(-idleMs / 45);

    this._angularVelocity = clamp(this._dragVelocity * releaseScale, -14, 14);
    this._dragVelocity = 0;
    this._activePointerId = null;
    this._hasValidAngle = false;

    if (allowTapDetection) {
      const duration = now - this._startTime;
      const isTap = this._totalMoveDist < 12 && duration < 320;
      if (isTap) {
        const sinceLastTap = now - this._lastTapTime;
        const tapDist = Math.hypot(
          e.clientX - this._lastTapX,
          e.clientY - this._lastTapY
        );
        if (this._lastTapTime > 0 && sinceLastTap < 330 && tapDist < 36) {
          this._lastTapTime = 0;
          this._angularVelocity = 0;
          this._onDoubleTap?.();
        } else {
          this._lastTapTime = now;
          this._lastTapX = e.clientX;
          this._lastTapY = e.clientY;
        }
      } else {
        this._lastTapTime = 0;
      }
    }
  }

  _handlePointerUp(e) {
    this._finishPointer(e, true);
  }

  _handlePointerCancel(e) {
    this._finishPointer(e, false);
  }

  _handleWheel(e) {
    e.preventDefault();
    this._onInteract?.();

    const unitScale = e.deltaMode === 1 ? 24 : e.deltaMode === 2 ? 240 : 1;
    const dominant =
      Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const rawDelta = dominant * unitScale;

    // Gentle tactile impulse that coasts smoothly via friction inertia
    const impulse = clamp(rawDelta * 0.0042, -1.8, 1.8);
    this._angularVelocity = clamp(this._angularVelocity + impulse, -12, 12);
  }

  isDragging() {
    return this._activePointerId !== null;
  }

  /**
   * Advances rotational inertia and consumes drag deltas for the current frame.
   * @param {number} dt Frame delta in seconds
   * @returns {{ deltaAngle: number, angularVelocity: number }}
   */
  update(dt) {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);

    if (this.isDragging()) {
      const deltaAngle = this._pendingDragDelta;
      this._pendingDragDelta = 0;

      const idleMs = performance.now() - this._lastMoveTime;
      if (idleMs > 45) {
        this._dragVelocity *= Math.exp(-safeDt * 12);
      }

      const frameVel =
        deltaAngle !== 0 && safeDt > 1e-4
          ? clamp(deltaAngle / safeDt, -18, 18)
          : this._dragVelocity;
      const blend = 1 - Math.exp(-safeDt * 24);
      this._reportedVelocity += (frameVel - this._reportedVelocity) * blend;

      return {
        deltaAngle,
        angularVelocity: clamp(this._reportedVelocity, -16, 16),
      };
    }

    // Inertia coasting with smooth exponential damping
    const deltaAngle = this._angularVelocity * safeDt + this._pendingDragDelta;
    this._pendingDragDelta = 0;

    const damping = Math.exp(-3.1 * safeDt);
    this._angularVelocity *= damping;
    if (Math.abs(this._angularVelocity) < 0.0015) {
      this._angularVelocity = 0;
    }

    this._reportedVelocity = this._angularVelocity;
    return {
      deltaAngle,
      angularVelocity: this._angularVelocity,
    };
  }

  destroy() {
    if (this._element) {
      this._element.removeEventListener('pointerdown', this._onPointerDown);
      this._element.removeEventListener('pointermove', this._onPointerMove);
      this._element.removeEventListener('pointerup', this._onPointerUp);
      this._element.removeEventListener('pointercancel', this._onPointerCancel);
      this._element.removeEventListener('wheel', this._onWheel);
    }
    this._activePointerId = null;
    this._angularVelocity = 0;
    this._dragVelocity = 0;
    this._pendingDragDelta = 0;
    this._reportedVelocity = 0;
    this._element = null;
  }
}
