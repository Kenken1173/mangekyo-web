// Main engine orchestrator uniting physics, WebGL2 rendering, input, and reactive state

import { clamp } from '../math/vec3.js';
import { PhysicsWorld } from './physics/PhysicsWorld.js';
import { WebGLRenderer } from './WebGLRenderer.js';
import { DragRotator } from './input/DragRotator.js';
import { GyroController } from './input/GyroController.js';

const MAX_CUSTOM_IMAGE_DIM = 1024;
const MAX_CUSTOM_IMAGE_BYTES = 25 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);
const ALLOWED_IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;

function shouldReconfigurePhysics(next, prev, reason) {
  if (!prev) return true;
  if (reason === 'theme') return true;
  return (
    next.themeId !== prev.themeId ||
    next.theme !== prev.theme ||
    next.palette !== prev.palette ||
    next.cellMode !== prev.cellMode ||
    next.oilViscosity !== prev.oilViscosity ||
    next.beadCount !== prev.beadCount ||
    next.customImageMode !== prev.customImageMode ||
    next.customImageUrl !== prev.customImageUrl ||
    next.iridescence !== prev.iridescence ||
    next.shapeWeights !== prev.shapeWeights ||
    next.glitterColor !== prev.glitterColor
  );
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () =>
      reject(new Error('画像ファイルの読み込みに失敗しました。'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('画像データのデコードに失敗しました。'));
    img.src = src;
  });
}

export class KaleidoscopeEngine {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {import('../state/config.js').KaleidoscopeStore} store
   * @param {{ onInteract?: () => void }} [options]
   */
  constructor(canvas, store, options = {}) {
    if (!canvas) {
      throw new Error('KaleidoscopeEngine requires a canvas element.');
    }
    if (!store) {
      throw new Error('KaleidoscopeEngine requires a store instance.');
    }

    this._canvas = canvas;
    this._store = store;
    this._onInteractCallback =
      typeof options.onInteract === 'function' ? options.onInteract : null;

    this._physics = new PhysicsWorld();
    this._renderer = new WebGLRenderer(canvas);
    this._rotator = new DragRotator(canvas, {
      onDoubleTap: () => {
        const current = this._store.getState();
        this._store.setState({ autoRotate: !current.autoRotate }, 'interaction');
        this._notifyInteract();
      },
      onInteract: () => {
        this._notifyInteract();
      },
    });
    this._gyro = new GyroController({
      onShake: (intensity) => {
        this.shake(intensity);
      },
      onUnavailable: (message) => {
        if (this._destroyed) return;
        this._physics.setGyroGravity(null);
        this._store.setState(
          { gyroEnabled: false, gyroStatus: message },
          'gyro'
        );
      },
    });

    // Runtime loop state
    this._running = false;
    this._destroyed = false;
    this._contextLost = false;
    this._rafId = null;
    this._lastFrameTime = 0;
    this._elapsedTime = 0;
    this._barrelAngle = 0;
    this._autoBlend = 1;
    this._customImageElement = null;

    // Report gyro capability into reactive store
    this._store.setState(
      { gyroSupported: GyroController.isSupported() },
      'init'
    );

    // Initial physics configuration and store subscription
    this._physics.configure(this._store.getState());
    this._unsubscribe = this._store.subscribe((next, prev, reason) => {
      if (this._destroyed) return;
      if (shouldReconfigurePhysics(next, prev, reason)) {
        this._physics.configure(next);
      }
    });

    // Bound lifecycle handlers
    this._tick = this._loop.bind(this);
    this._handleResize = this._resizeToContainer.bind(this);
    this._handleVisibilityChange = this._onVisibilityChange.bind(this);
    this._handleContextLost = this._onContextLost.bind(this);
    this._handleContextRestored = this._onContextRestored.bind(this);

    // Resize observation
    this._resizeObserver = null;
    const resizeTarget = this._canvas.parentElement || this._canvas;
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => {
        this._resizeToContainer();
      });
      this._resizeObserver.observe(resizeTarget);
    }
    window.addEventListener('resize', this._handleResize, { passive: true });
    document.addEventListener('visibilitychange', this._handleVisibilityChange);
    this._canvas.addEventListener(
      'webglcontextlost',
      this._handleContextLost,
      false
    );
    this._canvas.addEventListener(
      'webglcontextrestored',
      this._handleContextRestored,
      false
    );

    // Perform initial sizing
    this._resizeToContainer();
  }

  _notifyInteract() {
    this._onInteractCallback?.();
    if (typeof document !== 'undefined') {
      const hint = document.getElementById('interaction-hint');
      if (hint && !hint.classList.contains('is-hidden')) {
        hint.classList.add('is-hidden');
      }
    }
    if (this._canvas) {
      this._canvas.dispatchEvent(
        new CustomEvent('kaleidoscope:interact', { bubbles: true })
      );
    }
  }

  _resizeToContainer() {
    if (this._destroyed || this._contextLost) return;
    const container = this._canvas.parentElement || this._canvas;
    const rect = container.getBoundingClientRect();
    const width = Math.max(
      1,
      Math.round(rect.width || window.innerWidth || 1)
    );
    const height = Math.max(
      1,
      Math.round(rect.height || window.innerHeight || 1)
    );
    this._renderer.resize(width, height);
  }

  _onVisibilityChange() {
    if (this._destroyed) return;
    if (document.hidden) {
      this._lastFrameTime = 0;
      if (this._rafId !== null) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    } else if (this._running && !this._contextLost && this._rafId === null) {
      this._lastFrameTime = 0;
      this._rafId = requestAnimationFrame(this._tick);
    }
  }

  _onContextLost(e) {
    e.preventDefault();
    this._contextLost = true;
    this._lastFrameTime = 0;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _onContextRestored() {
    if (this._destroyed) return;
    this._contextLost = false;
    this._lastFrameTime = 0;

    try {
      if (typeof this._renderer.restore === 'function') {
        this._renderer.restore();
      } else {
        try {
          this._renderer.dispose();
        } catch {
          // Old context is already gone; ignore cleanup errors
        }
        this._renderer = new WebGLRenderer(this._canvas);
      }

      this._resizeToContainer();
      if (this._customImageElement) {
        this._renderer.setCustomImage(this._customImageElement);
      }
    } catch (err) {
      console.error('Failed to restore WebGL2 renderer:', err);
      return;
    }

    if (this._running && !document.hidden && this._rafId === null) {
      this._rafId = requestAnimationFrame(this._tick);
    }
  }

  start() {
    if (this._destroyed) return;
    this._running = true;
    if (this._contextLost || document.hidden) return;
    if (this._rafId === null) {
      this._lastFrameTime = 0;
      this._rafId = requestAnimationFrame(this._tick);
    }
  }

  stop() {
    this._running = false;
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    this._lastFrameTime = 0;
  }

  _loop(now) {
    this._rafId = null;
    if (!this._running || this._destroyed || this._contextLost || document.hidden) {
      return;
    }

    this._rafId = requestAnimationFrame(this._tick);

    const dt =
      this._lastFrameTime === 0
        ? 1 / 60
        : clamp((now - this._lastFrameTime) / 1000, 0.001, 0.05);
    this._lastFrameTime = now;
    this._elapsedTime += dt;

    const state = this._store.getState();

    // Drag + inertia angular update
    const { deltaAngle: dragDelta, angularVelocity: dragVel } =
      this._rotator.update(dt);

    // Smoothly blend auto-rotate back in once user releases drag and inertia settles
    const isDragging = this._rotator.isDragging();
    const inertiaQuiet = clamp(1 - Math.abs(dragVel) * 0.35, 0, 1);
    const targetAutoBlend = state.autoRotate && !isDragging ? inertiaQuiet : 0;
    const blendRate = targetAutoBlend > this._autoBlend ? 2.4 : 14.0;
    this._autoBlend +=
      (targetAutoBlend - this._autoBlend) * (1 - Math.exp(-dt * blendRate));

    const autoVel = (state.autoRotateSpeed ?? 0.22) * this._autoBlend;
    const totalDelta = dragDelta + autoVel * dt;
    const totalAngularVelocity = dragVel + autoVel;

    this._barrelAngle += totalDelta;

    // Feed motion & optional gyro gravity into 3D chamber physics
    this._physics.setBarrelMotion(this._barrelAngle, totalAngularVelocity);

    const gyroGravity = this._gyro.getGravity();
    if (gyroGravity) {
      this._physics.setGyroGravity(gyroGravity.gx, gyroGravity.gy);
    } else {
      this._physics.setGyroGravity(null);
    }

    this._physics.step(dt);
    this._renderer.render(
      this._physics,
      state,
      this._barrelAngle,
      this._elapsedTime
    );
  }

  /**
   * Applies a lively shake impulse to the object chamber.
   * @param {number} [intensity=1.0]
   */
  shake(intensity = 1.0) {
    if (this._destroyed) return;
    const safeIntensity = clamp(Number(intensity) || 1.0, 0.1, 3.0);
    this._physics.shake(safeIntensity);
  }

  /**
   * Toggles tilt sensor gravity on/off and updates store status.
   */
  async toggleGyro() {
    if (this._destroyed) {
      return { ok: false, enabled: false, message: '' };
    }

    const state = this._store.getState();
    if (state.gyroEnabled) {
      this._gyro.disable();
      this._physics.setGyroGravity(null);
      const message = '傾きセンサーOFF';
      this._store.setState(
        { gyroEnabled: false, gyroStatus: message },
        'gyro'
      );
      return { ok: true, enabled: false, message };
    }

    const result = await this._gyro.enable();
    if (this._destroyed) {
      this._gyro.disable();
      return { ok: false, enabled: false, message: '' };
    }

    this._store.setState(
      {
        gyroEnabled: result.ok,
        gyroStatus: result.message,
      },
      'gyro'
    );
    return {
      ok: result.ok,
      enabled: result.ok,
      message: result.message,
    };
  }

  /**
   * Loads and downscales a local image file purely client-side (max 1024px)
   * for use as custom kaleidoscope chips or optical backdrop.
   * @param {File} file
   */
  async loadCustomImage(file) {
    if (this._destroyed) return null;
    if (!file || typeof file !== 'object') {
      throw new Error('画像ファイルを選択してください。');
    }

    const mimeType = String(file.type || '').toLowerCase();
    const fileName = String(file.name || '');
    const isValidType =
      ALLOWED_IMAGE_TYPES.has(mimeType) || ALLOWED_IMAGE_EXT.test(fileName);
    if (!isValidType) {
      throw new Error('PNG / JPG / WebP / GIF 形式の画像を選択してください。');
    }

    if (typeof file.size === 'number' && file.size > MAX_CUSTOM_IMAGE_BYTES) {
      throw new Error('画像ファイルサイズが大きすぎます（最大 25MB）。');
    }

    const rawDataUrl = await readFileAsDataUrl(file);
    const rawImg = await loadImageElement(rawDataUrl);

    const srcW = rawImg.naturalWidth || rawImg.width;
    const srcH = rawImg.naturalHeight || rawImg.height;
    if (!srcW || !srcH) {
      throw new Error('画像のサイズを取得できませんでした。');
    }

    const scale = Math.min(1, MAX_CUSTOM_IMAGE_DIM / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const offscreen = document.createElement('canvas');
    offscreen.width = targetW;
    offscreen.height = targetH;
    const ctx = offscreen.getContext('2d');
    if (!ctx) {
      throw new Error('画像の縮小処理用キャンバスを初期化できませんでした。');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(rawImg, 0, 0, targetW, targetH);

    // Preserve alpha transparency for PNG/WebP/GIF; use compact JPEG for photos
    const exportMime =
      mimeType === 'image/jpeg' || mimeType === 'image/jpg'
        ? 'image/jpeg'
        : 'image/png';
    const previewUrl =
      exportMime === 'image/jpeg'
        ? offscreen.toDataURL('image/jpeg', 0.9)
        : offscreen.toDataURL('image/png');

    const scaledImg = await loadImageElement(previewUrl);
    if (this._destroyed) return null;

    const prevUrl = this._store.getState().customImageUrl;
    if (typeof prevUrl === 'string' && prevUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prevUrl);
    }

    this._customImageElement = scaledImg;
    if (!this._contextLost) {
      this._renderer.setCustomImage(scaledImg);
    }

    const displayName = fileName || 'custom-image';
    this._store.setState(
      {
        customImageUrl: previewUrl,
        customImageName: displayName,
      },
      'customImage'
    );

    // Ensure physics refreshes even if the same image URL was re-uploaded
    if (prevUrl === previewUrl) {
      this._physics.configure(this._store.getState());
    }

    return {
      ok: true,
      name: displayName,
      width: targetW,
      height: targetH,
      url: previewUrl,
    };
  }

  /**
   * Clears any loaded custom image from renderer and reactive state.
   */
  clearCustomImage() {
    if (this._destroyed) return;

    const prevUrl = this._store.getState().customImageUrl;
    if (typeof prevUrl === 'string' && prevUrl.startsWith('blob:')) {
      URL.revokeObjectURL(prevUrl);
    }

    this._customImageElement = null;
    if (!this._contextLost) {
      this._renderer.setCustomImage(null);
    }

    this._store.setState(
      {
        customImageUrl: null,
        customImageName: '',
      },
      'customImage'
    );
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this._running = false;

    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }

    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
      this._resizeObserver = null;
    }

    window.removeEventListener('resize', this._handleResize);
    document.removeEventListener(
      'visibilitychange',
      this._handleVisibilityChange
    );
    if (this._canvas) {
      this._canvas.removeEventListener(
        'webglcontextlost',
        this._handleContextLost
      );
      this._canvas.removeEventListener(
        'webglcontextrestored',
        this._handleContextRestored
      );
    }

    if (this._unsubscribe) {
      this._unsubscribe();
      this._unsubscribe = null;
    }

    const currentUrl = this._store.getState().customImageUrl;
    if (typeof currentUrl === 'string' && currentUrl.startsWith('blob:')) {
      URL.revokeObjectURL(currentUrl);
    }
    this._customImageElement = null;

    this._rotator.destroy();
    this._gyro.destroy();
    this._renderer.dispose();
  }
}
