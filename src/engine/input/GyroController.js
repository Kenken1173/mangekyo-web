// Device orientation (tilt gravity) and gentle shake detection controller

import { clamp } from '../../math/vec3.js';

const DEG_TO_RAD = Math.PI / 180;
const SHAKE_COOLDOWN_MS = 700;
const SENSOR_TIMEOUT_MS = 1800;
const GRAVITY_MPS2 = 9.81;

function detectIosMotionSign() {
  if (typeof window === 'undefined') return -1;
  if (
    typeof window.DeviceOrientationEvent?.requestPermission === 'function' ||
    typeof window.DeviceMotionEvent?.requestPermission === 'function'
  ) {
    return 1;
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  return /iP(hone|ad|od)/i.test(ua) ? 1 : -1;
}

export class GyroController {
  /**
   * @param {{ onShake?: (intensity: number) => void, onUnavailable?: (message: string) => void }} [options]
   */
  constructor({ onShake, onUnavailable } = {}) {
    this._onShake = typeof onShake === 'function' ? onShake : null;
    this._onUnavailable =
      typeof onUnavailable === 'function' ? onUnavailable : null;

    this._enabled = false;
    this._hasGravityData = false;
    this._hasMotionGravity = false;
    this._orientationAttached = false;
    this._motionAttached = false;
    this._sensorTimeoutId = null;

    // Low-pass filtered normalized gravity in [-1, 1]
    this._gx = 0;
    this._gy = 0;

    // Gravity estimator from accelerationIncludingGravity (used for both tilt & shake)
    this._gravEstInit = false;
    this._gravEstX = 0;
    this._gravEstY = 0;
    this._gravEstZ = 0;
    this._motionGravitySign = detectIosMotionSign();
    this._motionSignCalibrated = false;
    this._lastShakeTime = 0;

    this._onOrientation = this._handleOrientation.bind(this);
    this._onMotion = this._handleMotion.bind(this);
  }

  static isSupported() {
    if (
      typeof window === 'undefined' ||
      (!('DeviceOrientationEvent' in window) && !('DeviceMotionEvent' in window))
    ) {
      return false;
    }
    const hasIosPermission =
      typeof window.DeviceOrientationEvent?.requestPermission === 'function' ||
      typeof window.DeviceMotionEvent?.requestPermission === 'function';
    const hasTouch =
      'ontouchstart' in window ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    return hasIosPermission || hasTouch;
  }

  _getScreenAngle() {
    if (typeof window === 'undefined') return 0;
    const rawAngle =
      typeof window.screen?.orientation?.angle === 'number'
        ? window.screen.orientation.angle
        : typeof window.orientation === 'number'
          ? window.orientation
          : 0;
    return ((Math.round(rawAngle / 90) * 90) % 360 + 360) % 360;
  }

  _applyScreenOrientation(sx, sy) {
    const screenAngle = this._getScreenAngle();
    if (screenAngle === 90) {
      return { gx: -sy, gy: sx };
    }
    if (screenAngle === 270) {
      return { gx: sy, gy: -sx };
    }
    if (screenAngle === 180) {
      return { gx: -sx, gy: -sy };
    }
    return { gx: sx, gy: sy };
  }

  _clearSensorTimeout() {
    if (this._sensorTimeoutId !== null) {
      clearTimeout(this._sensorTimeoutId);
      this._sensorTimeoutId = null;
    }
  }

  _updateGravity(sx, sy) {
    const { gx: rawGx, gy: rawGy } = this._applyScreenOrientation(sx, sy);

    // Boost moderate handheld tilts (~20-45 deg) while preserving vector direction
    const gain = 1.65;
    let targetGx = rawGx * gain;
    let targetGy = rawGy * gain;
    const len = Math.hypot(targetGx, targetGy);
    if (len > 1) {
      targetGx /= len;
      targetGy /= len;
    }

    if (!this._hasGravityData) {
      this._gx = targetGx;
      this._gy = targetGy;
      this._hasGravityData = true;
      this._clearSensorTimeout();
    } else {
      const alpha = 0.28;
      this._gx = clamp(this._gx + (targetGx - this._gx) * alpha, -1, 1);
      this._gy = clamp(this._gy + (targetGy - this._gy) * alpha, -1, 1);
    }
  }

  _handleOrientation(e) {
    if (!this._enabled) return;
    if (typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;
    if (!Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return;

    // Exact Z-X'-Y'' Euler projection of world down (0, 0, -1) into device screen plane
    const betaRad = e.beta * DEG_TO_RAD;
    const gammaRad = e.gamma * DEG_TO_RAD;
    const sx = Math.sin(gammaRad) * Math.cos(betaRad);
    const sy = -Math.sin(betaRad);

    // Cross-calibrate accelerationIncludingGravity sign when outside gimbal-lock zone
    if (
      this._gravEstInit &&
      !this._motionSignCalibrated &&
      Math.abs(e.beta) < 70 &&
      Math.hypot(sx, sy) > 0.25
    ) {
      const mx = this._gravEstX / GRAVITY_MPS2;
      const my = this._gravEstY / GRAVITY_MPS2;
      const dot = mx * sx + my * sy;
      if (Math.abs(dot) > 0.15) {
        this._motionGravitySign = dot >= 0 ? 1 : -1;
        this._motionSignCalibrated = true;
      }
    }

    // Prefer gimbal-lock-free accelerometer gravity when available; use orientation otherwise
    if (!this._hasMotionGravity) {
      this._updateGravity(sx, sy);
    }
  }

  _handleMotion(e) {
    if (!this._enabled) return;

    const accG = e.accelerationIncludingGravity;
    const hasAccG =
      accG &&
      typeof accG.x === 'number' &&
      typeof accG.y === 'number' &&
      typeof accG.z === 'number' &&
      Number.isFinite(accG.x) &&
      Number.isFinite(accG.y) &&
      Number.isFinite(accG.z);

    if (hasAccG) {
      if (!this._gravEstInit) {
        this._gravEstX = accG.x;
        this._gravEstY = accG.y;
        this._gravEstZ = accG.z;
        this._gravEstInit = true;
      } else {
        const gAlpha = 0.82;
        this._gravEstX = gAlpha * this._gravEstX + (1 - gAlpha) * accG.x;
        this._gravEstY = gAlpha * this._gravEstY + (1 - gAlpha) * accG.y;
        this._gravEstZ = gAlpha * this._gravEstZ + (1 - gAlpha) * accG.z;
      }

      const gNorm = Math.hypot(this._gravEstX, this._gravEstY, this._gravEstZ);
      if (gNorm > 2.0) {
        const sign = this._motionGravitySign;
        const sx = (this._gravEstX / gNorm) * sign;
        const sy = (this._gravEstY / gNorm) * sign;
        this._hasMotionGravity = true;
        this._updateGravity(sx, sy);
      }
    }

    if (!this._onShake) return;

    let lx = null;
    let ly = null;
    let lz = null;

    const acc = e.acceleration;
    if (
      acc &&
      typeof acc.x === 'number' &&
      typeof acc.y === 'number' &&
      typeof acc.z === 'number' &&
      Number.isFinite(acc.x) &&
      Number.isFinite(acc.y) &&
      Number.isFinite(acc.z)
    ) {
      lx = acc.x;
      ly = acc.y;
      lz = acc.z;
    } else if (hasAccG && this._gravEstInit) {
      lx = accG.x - this._gravEstX;
      ly = accG.y - this._gravEstY;
      lz = accG.z - this._gravEstZ;
    }

    if (lx === null) return;

    const magnitude = Math.hypot(lx, ly, lz);
    const threshold = 11.5; // Gentle handheld shake in m/s^2
    if (magnitude < threshold) return;

    const now = performance.now();
    if (now - this._lastShakeTime < SHAKE_COOLDOWN_MS) return;

    this._lastShakeTime = now;
    const intensity = clamp((magnitude - 9.0) / 14.0, 0.4, 1.6);
    this._onShake(intensity);
  }

  /**
   * Requests sensor permissions on iOS 13+ if required and starts listening.
   * @returns {Promise<{ ok: boolean, message: string }>}
   */
  async enable() {
    if (!GyroController.isSupported()) {
      return {
        ok: false,
        message: 'この端末は傾きセンサーに対応していません',
      };
    }

    if (this._enabled) {
      return {
        ok: true,
        message: '傾きセンサーが有効です',
      };
    }

    const hasOrientationEvent = 'DeviceOrientationEvent' in window;
    const hasMotionEvent = 'DeviceMotionEvent' in window;
    const hasOrientPerm =
      hasOrientationEvent &&
      typeof window.DeviceOrientationEvent?.requestPermission === 'function';
    const hasMotionPerm =
      hasMotionEvent &&
      typeof window.DeviceMotionEvent?.requestPermission === 'function';

    // iOS 13+ requires requestPermission() calls to be initiated synchronously
    // within the same user gesture before any await yields control.
    let orientPermPromise = null;
    if (hasOrientPerm) {
      try {
        orientPermPromise = window.DeviceOrientationEvent.requestPermission();
      } catch (err) {
        orientPermPromise = Promise.reject(err);
      }
    }

    let motionPermPromise = null;
    if (hasMotionPerm) {
      try {
        motionPermPromise = window.DeviceMotionEvent.requestPermission();
      } catch (err) {
        motionPermPromise = Promise.reject(err);
      }
    }

    let canUseOrientation = hasOrientationEvent;
    let canUseMotion = hasMotionEvent;
    let permissionError = null;

    if (orientPermPromise || motionPermPromise) {
      const [orientRes, motionRes] = await Promise.allSettled([
        orientPermPromise ?? Promise.resolve(canUseOrientation ? 'granted' : 'denied'),
        motionPermPromise ?? Promise.resolve(canUseMotion ? 'granted' : 'denied'),
      ]);

      if (orientPermPromise) {
        if (orientRes.status === 'fulfilled') {
          canUseOrientation = orientRes.value === 'granted';
        } else {
          canUseOrientation = false;
          permissionError = orientRes.reason;
        }
      }

      if (motionPermPromise) {
        if (motionRes.status === 'fulfilled') {
          canUseMotion = motionRes.value === 'granted';
        } else {
          canUseMotion = false;
          if (!permissionError) {
            permissionError = motionRes.reason;
          }
        }
      }

      if (!canUseOrientation && !canUseMotion) {
        return {
          ok: false,
          message:
            permissionError && permissionError.name !== 'NotAllowedError'
              ? '傾きセンサーの権限取得に失敗しました（HTTPS環境が必要です）'
              : '傾きセンサーのアクセスが許可されませんでした',
        };
      }
    }

    this._enabled = true;
    this._hasGravityData = false;
    this._hasMotionGravity = false;
    this._gravEstInit = false;
    this._motionGravitySign = detectIosMotionSign();
    this._motionSignCalibrated = false;
    this._gx = 0;
    this._gy = 0;

    if (canUseOrientation) {
      window.addEventListener('deviceorientation', this._onOrientation, {
        passive: true,
      });
      this._orientationAttached = true;
    } else {
      this._orientationAttached = false;
    }

    if (canUseMotion) {
      window.addEventListener('devicemotion', this._onMotion, {
        passive: true,
      });
      this._motionAttached = true;
    } else {
      this._motionAttached = false;
    }

    this._clearSensorTimeout();
    this._sensorTimeoutId = setTimeout(() => {
      this._sensorTimeoutId = null;
      if (this._enabled && !this._hasGravityData) {
        this.disable();
        this._onUnavailable?.(
          '傾きセンサーからデータを取得できませんでした（端末のモーション設定をご確認ください）'
        );
      }
    }, SENSOR_TIMEOUT_MS);

    return {
      ok: true,
      message: '傾きセンサー有効（端末を傾けるとビーズが動きます）',
    };
  }

  disable() {
    this._clearSensorTimeout();
    if (typeof window !== 'undefined') {
      if (this._orientationAttached) {
        window.removeEventListener('deviceorientation', this._onOrientation);
      }
      if (this._motionAttached) {
        window.removeEventListener('devicemotion', this._onMotion);
      }
    }
    this._enabled = false;
    this._hasGravityData = false;
    this._hasMotionGravity = false;
    this._orientationAttached = false;
    this._motionAttached = false;
    this._gravEstInit = false;
    this._motionSignCalibrated = false;
    this._gx = 0;
    this._gy = 0;
  }

  /**
   * Returns normalized screen-plane gravity when enabled and receiving events.
   * @returns {{ gx: number, gy: number } | null}
   */
  getGravity() {
    if (!this._enabled || !this._hasGravityData) {
      return null;
    }
    return { gx: this._gx, gy: this._gy };
  }

  destroy() {
    this.disable();
  }
}
