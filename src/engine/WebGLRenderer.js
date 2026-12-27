// WebGL2 multi-pass optical kaleidoscope renderer:
// Pass 1: Frosted cell backlight + 3D backlit optical glass beads + oil glitter -> Cell FBO
// Pass 2: 2-mirror / 3-mirror Coxeter kaleidoscope reflections -> Mirror FBO
// Pass 3: Soft-knee Bloom extract + separable Gaussian blur + ACES eyepiece composite -> Screen

import {
  clamp,
  hexToRgb01,
  kelvinToRgb01,
  mat4FromTrs,
  mat4Ortho,
} from '../math/vec3.js';
import { buildAllGeometries } from './scene/GeometryBuilder.js';
import {
  BACKLIGHT_FRAG,
  BACKLIGHT_VERT,
  BEAD_FRAG,
  BEAD_VERT,
  GLITTER_FRAG,
  GLITTER_VERT,
} from './shaders/cellShaders.js';
import {
  BLOOM_EXTRACT_FRAG,
  BLUR_FRAG,
  COMPOSITE_FRAG,
  KALEIDOSCOPE_FRAG,
  QUAD_VERT,
} from './shaders/kaleidoscopeShaders.js';

const MAX_RENDER_DIM = 4096;

const TRIANGLE_TYPE_TO_ID = {
  equilateral: 0,
  isosceles: 1,
  right3060: 2,
};

export class WebGLRenderer {
  constructor(canvas) {
    if (!canvas) {
      throw new Error('WebGLRenderer requires a valid canvas element');
    }

    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      throw new Error('WebGL2 context could not be initialized');
    }
    this.gl = gl;
    this._disposed = false;

    // Detect HDR float render target support with automatic RGBA8 fallback
    const floatExt = gl.getExtension('EXT_color_buffer_float');
    this.useFloatFbo = Boolean(floatExt);

    // Compile all multi-pass shader programs
    this.programs = {
      backlight: this._createProgram('backlight', BACKLIGHT_VERT, BACKLIGHT_FRAG, [
        'uBackdropColor',
        'uLightColor',
        'uLightBrightness',
        'uTime',
        'uHasBgImage',
        'uBgTex',
        'uBgBlend',
        'uBgAngle',
        'uBgAspect',
      ]),
      bead: this._createProgram('bead', BEAD_VERT, BEAD_FRAG, [
        'uProjection',
        'uModel',
        'uColor',
        'uOpacity',
        'uRoughness',
        'uIor',
        'uIridescence',
        'uLightColor',
        'uLightBrightness',
        'uTime',
        'uIsPhotoChip',
        'uUvRect',
        'uPhotoTex',
        'uPassFace',
      ]),
      glitter: this._createProgram('glitter', GLITTER_VERT, GLITTER_FRAG, [
        'uProjection',
        'uTime',
        'uPointScale',
        'uOilAmount',
        'uGlitterColor',
        'uLightColor',
        'uLightBrightness',
      ]),
      kaleidoscope: this._createProgram('kaleidoscope', QUAD_VERT, KALEIDOSCOPE_FRAG, [
        'uCellTex',
        'uMirrorSystem',
        'uMirrorPoints',
        'uTriangleType',
        'uReflectance',
        'uBarrelDepth',
        'uSeamVisibility',
        'uMirrorTint',
        'uBarrelAngle',
        'uTime',
        'uResolution',
      ]),
      bloomExtract: this._createProgram('bloomExtract', QUAD_VERT, BLOOM_EXTRACT_FRAG, [
        'uSceneTex',
        'uThreshold',
        'uKnee',
      ]),
      blur: this._createProgram('blur', QUAD_VERT, BLUR_FRAG, [
        'uTex',
        'uDirection',
      ]),
      composite: this._createProgram('composite', QUAD_VERT, COMPOSITE_FRAG, [
        'uSceneTex',
        'uBloomTex',
        'uBloomIntensity',
        'uResolution',
        'uTime',
      ]),
    };

    // Build GPU VAOs for all procedural glass geometries & fullscreen quad
    this.meshes = {};
    const geometries = buildAllGeometries();
    for (const [name, geom] of Object.entries(geometries)) {
      this.meshes[name] = this._createMeshVao(geom);
    }

    // Dynamic VAO / VBO for oil glitter & micro-bubble point sprites
    this._glitterCapacity = 256;
    this._glitterData = new Float32Array(this._glitterCapacity * 6);
    this._glitterVao = gl.createVertexArray();
    this._glitterVbo = gl.createBuffer();
    gl.bindVertexArray(this._glitterVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._glitterVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this._glitterData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    gl.bindVertexArray(null);

    // 1x1 fallback white texture to keep sampler slots always valid
    this._dummyTex = this._createDummyTexture();
    this.customImageTex = null;
    this.customImageAspect = 1.0;

    // Determine safe upper bound for renderbuffer/texture dimensions
    const glMaxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const glMaxRbo = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    const glMaxViewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    const hwMax = Math.min(
      Number.isFinite(glMaxTex) && glMaxTex > 0 ? glMaxTex : MAX_RENDER_DIM,
      Number.isFinite(glMaxRbo) && glMaxRbo > 0 ? glMaxRbo : MAX_RENDER_DIM,
      glMaxViewport && Number.isFinite(glMaxViewport[0]) && glMaxViewport[0] > 0
        ? glMaxViewport[0]
        : MAX_RENDER_DIM,
      glMaxViewport && Number.isFinite(glMaxViewport[1]) && glMaxViewport[1] > 0
        ? glMaxViewport[1]
        : MAX_RENDER_DIM
    );
    this.maxRenderDim = Math.max(2, Math.min(MAX_RENDER_DIM, hwMax));

    // Pass 1 cell FBO (1024 desktop / 640 mobile) with depth renderbuffer
    const isCompact =
      typeof window !== 'undefined' &&
      Math.min(window.innerWidth, window.innerHeight) < 700;
    this.cellSize = Math.min(isCompact ? 640 : 1024, this.maxRenderDim);
    this.cellFbo = this._createFramebuffer(this.cellSize, this.cellSize, true);

    // Screen-sized Pass 2 mirror FBO and half-res Bloom ping-pong FBOs
    this.width = 0;
    this.height = 0;
    this.bloomWidth = 0;
    this.bloomHeight = 0;
    this.mirrorFbo = null;
    this.bloomFboA = null;
    this.bloomFboB = null;

    // Reusable scratch matrices & buffers (avoid per-frame allocations)
    this._projMatrix = new Float32Array(16);
    this._modelMatrix = new Float32Array(16);
    this._sortedBodies = [];
    this._oilAmount = 1.0;

    // Initial size allocation from canvas dimensions
    const initW = canvas.clientWidth || canvas.width || 800;
    const initH = canvas.clientHeight || canvas.height || 600;
    this.resize(initW, initH);
  }

  resize(cssWidth, cssHeight) {
    if (this._disposed) return;

    const safeCssW = Number.isFinite(cssWidth) && cssWidth > 0 ? cssWidth : 1;
    const safeCssH = Number.isFinite(cssHeight) && cssHeight > 0 ? cssHeight : 1;
    const dpr =
      typeof window !== 'undefined'
        ? Math.min(window.devicePixelRatio || 1, 2.0)
        : 1.0;

    let w = Math.max(2, Math.round(safeCssW * dpr));
    let h = Math.max(2, Math.round(safeCssH * dpr));

    const maxDim = this.maxRenderDim;
    if (w > maxDim || h > maxDim) {
      const scale = maxDim / Math.max(w, h);
      w = Math.max(2, Math.round(w * scale));
      h = Math.max(2, Math.round(h * scale));
    }

    if (w === this.width && h === this.height && this.mirrorFbo) {
      return;
    }

    const nextBloomWidth = Math.max(2, Math.floor(w * 0.5));
    const nextBloomHeight = Math.max(2, Math.floor(h * 0.5));

    let nextMirrorFbo = null;
    let nextBloomFboA = null;
    let nextBloomFboB = null;
    try {
      nextMirrorFbo = this._createFramebuffer(w, h, false);
      nextBloomFboA = this._createFramebuffer(nextBloomWidth, nextBloomHeight, false);
      nextBloomFboB = this._createFramebuffer(nextBloomWidth, nextBloomHeight, false);
    } catch (err) {
      this._deleteFramebuffer(nextMirrorFbo);
      this._deleteFramebuffer(nextBloomFboA);
      this._deleteFramebuffer(nextBloomFboB);
      console.error('[WebGLRenderer] Failed to reallocate framebuffers:', err);
      return;
    }

    const prevMirrorFbo = this.mirrorFbo;
    const prevBloomFboA = this.bloomFboA;
    const prevBloomFboB = this.bloomFboB;

    this.width = w;
    this.height = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.bloomWidth = nextBloomWidth;
    this.bloomHeight = nextBloomHeight;
    this.mirrorFbo = nextMirrorFbo;
    this.bloomFboA = nextBloomFboA;
    this.bloomFboB = nextBloomFboB;

    this._deleteFramebuffer(prevMirrorFbo);
    this._deleteFramebuffer(prevBloomFboA);
    this._deleteFramebuffer(prevBloomFboB);
  }

  setCustomImage(imgOrNull) {
    if (this._disposed) return;
    const gl = this.gl;

    if (this.customImageTex) {
      gl.deleteTexture(this.customImageTex);
      this.customImageTex = null;
    }
    this.customImageAspect = 1.0;

    if (!imgOrNull) {
      return;
    }

    const imgW = imgOrNull.naturalWidth || imgOrNull.width || 1;
    const imgH = imgOrNull.naturalHeight || imgOrNull.height || 1;
    this.customImageAspect = imgW / Math.max(1, imgH);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imgOrNull);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D, null);

    this.customImageTex = tex;
  }

  render(physicsWorld, state, barrelAngle = 0, time = 0) {
    if (
      this._disposed ||
      !physicsWorld ||
      !state ||
      !this.mirrorFbo ||
      !this.bloomFboA ||
      !this.bloomFboB
    ) {
      return;
    }

    const gl = this.gl;

    // Smoothly transition oil glitter visibility when toggling oil / dry modes
    const targetOil = state.cellMode === 'oil' ? 1.0 : 0.0;
    this._oilAmount += (targetOil - this._oilAmount) * 0.14;
    if (Math.abs(targetOil - this._oilAmount) < 0.002) {
      this._oilAmount = targetOil;
    }

    const lightColor = kelvinToRgb01(state.lightKelvin ?? 5500);
    const lightBrightness = state.lightBrightness ?? 1.15;
    const backdropColor = hexToRgb01(state.backdropColor || '#0e0c10');
    const glitterColor = hexToRgb01(state.glitterColor || '#ffd97d');

    // -------------------------------------------------------------------------
    // PASS 1: Render frosted backlight, 3D glass beads, and oil glitter to Cell FBO
    // -------------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.cellFbo.fbo);
    gl.viewport(0, 0, this.cellSize, this.cellSize);
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1A. Frosted diffuser backlight (+ optional rotating cell background image)
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    const bgProg = this.programs.backlight;
    gl.useProgram(bgProg.program);
    gl.uniform3fv(bgProg.u.uBackdropColor, backdropColor);
    gl.uniform3fv(bgProg.u.uLightColor, lightColor);
    gl.uniform1f(bgProg.u.uLightBrightness, lightBrightness);
    gl.uniform1f(bgProg.u.uTime, time);

    const hasBgImage = Boolean(this.customImageTex && state.customImageMode === 'background');
    gl.uniform1f(bgProg.u.uHasBgImage, hasBgImage ? 1.0 : 0.0);
    gl.uniform1f(bgProg.u.uBgBlend, state.customImageBlend ?? 0.72);
    gl.uniform1f(bgProg.u.uBgAngle, barrelAngle);
    gl.uniform1f(bgProg.u.uBgAspect, this.customImageAspect);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, hasBgImage ? this.customImageTex : this._dummyTex);
    gl.uniform1i(bgProg.u.uBgTex, 0);

    this._drawMesh(this.meshes.quad);

    // 1B. 3D translucent glass beads sorted back-to-front by Z
    const cellRadius = physicsWorld.cellRadius ?? 1.0;
    const cellHalfDepth = physicsWorld.cellHalfDepth ?? 0.35;
    const depthSpan = cellHalfDepth + 0.6;
    mat4Ortho(
      this._projMatrix,
      -cellRadius,
      cellRadius,
      -cellRadius,
      cellRadius,
      -depthSpan,
      depthSpan
    );

    const bodies = physicsWorld.bodies || [];
    const sorted = this._sortedBodies;
    sorted.length = bodies.length;
    for (let i = 0; i < bodies.length; i++) {
      sorted[i] = bodies[i];
    }
    sorted.sort((a, b) => a.z - b.z);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.CULL_FACE);

    const beadProg = this.programs.bead;
    gl.useProgram(beadProg.program);
    gl.uniformMatrix4fv(beadProg.u.uProjection, false, this._projMatrix);
    gl.uniform3fv(beadProg.u.uLightColor, lightColor);
    gl.uniform1f(beadProg.u.uLightBrightness, lightBrightness);
    gl.uniform1f(beadProg.u.uTime, time);

    const chipPhotoActive = Boolean(this.customImageTex && state.customImageMode === 'chip');
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, chipPhotoActive ? this.customImageTex : this._dummyTex);
    gl.uniform1i(beadProg.u.uPhotoTex, 0);

    const globalIridescence = state.iridescence ?? 0.6;
    let boundVao = null;

    for (let i = 0; i < sorted.length; i++) {
      const b = sorted[i];
      const mesh = this.meshes[b.shape] || this.meshes.gem;
      if (!mesh) continue;

      if (boundVao !== mesh.vao) {
        gl.bindVertexArray(mesh.vao);
        boundVao = mesh.vao;
      }

      let sx, sy, sz;
      if (Array.isArray(b.scale) || ArrayBuffer.isView(b.scale)) {
        sx = b.scale[0];
        sy = b.scale[1];
        sz = b.scale[2];
      } else {
        const s = typeof b.scale === 'number' ? b.scale : b.radius || 0.1;
        sx = s;
        sy = s;
        sz = s;
      }

      mat4FromTrs(this._modelMatrix, b.x, b.y, b.z, b.q, sx, sy, sz);
      gl.uniformMatrix4fv(beadProg.u.uModel, false, this._modelMatrix);

      if (typeof b.color === 'string') {
        gl.uniform3fv(beadProg.u.uColor, hexToRgb01(b.color));
      } else if (b.color) {
        gl.uniform3f(beadProg.u.uColor, b.color[0], b.color[1], b.color[2]);
      } else {
        gl.uniform3f(beadProg.u.uColor, 0.85, 0.88, 0.95);
      }

      gl.uniform1f(beadProg.u.uOpacity, b.opacity ?? 0.78);
      gl.uniform1f(beadProg.u.uRoughness, b.roughness ?? 0.14);
      gl.uniform1f(beadProg.u.uIor, b.ior ?? 1.52);

      const beadIrid =
        typeof b.iridescence === 'number'
          ? clamp(b.iridescence, 0.0, 1.5)
          : globalIridescence;
      gl.uniform1f(beadProg.u.uIridescence, beadIrid);

      const isPhotoChip = Boolean(b.isPhotoChip && chipPhotoActive);
      gl.uniform1f(beadProg.u.uIsPhotoChip, isPhotoChip ? 1.0 : 0.0);
      if (b.uvRect && b.uvRect.length >= 4) {
        gl.uniform4f(beadProg.u.uUvRect, b.uvRect[0], b.uvRect[1], b.uvRect[2], b.uvRect[3]);
      } else {
        gl.uniform4f(beadProg.u.uUvRect, 0.0, 0.0, 1.0, 1.0);
      }

      // Two-pass translucent glass draw: internal back-faces first, then glossy front-faces
      gl.uniform1f(beadProg.u.uPassFace, 0.0);
      gl.cullFace(gl.FRONT);
      gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);

      gl.uniform1f(beadProg.u.uPassFace, 1.0);
      gl.cullFace(gl.BACK);
      gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
    }

    gl.bindVertexArray(null);

    // 1C. Additive twinkling oil glitter flecks & tiny bubbles (fades cleanly to 0 in dry mode)
    const glitter = physicsWorld.glitter;
    if (this._oilAmount > 0.001 && glitter && glitter.length > 0) {
      const count = glitter.length;
      if (count > this._glitterCapacity) {
        this._glitterCapacity = Math.max(count, this._glitterCapacity * 2);
        this._glitterData = new Float32Array(this._glitterCapacity * 6);
        gl.bindBuffer(gl.ARRAY_BUFFER, this._glitterVbo);
        gl.bufferData(gl.ARRAY_BUFFER, this._glitterData.byteLength, gl.DYNAMIC_DRAW);
      }

      const buf = this._glitterData;
      for (let i = 0; i < count; i++) {
        const g = glitter[i];
        const o = i * 6;
        buf[o] = g.x;
        buf[o + 1] = g.y;
        buf[o + 2] = g.z;
        buf[o + 3] = g.size ?? 0.02;
        buf[o + 4] = g.phase ?? 0.0;
        buf[o + 5] = g.isBubble ? 1.0 : 0.0;
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, this._glitterVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, count * 6));

      gl.disable(gl.CULL_FACE);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      const glitProg = this.programs.glitter;
      gl.useProgram(glitProg.program);
      gl.uniformMatrix4fv(glitProg.u.uProjection, false, this._projMatrix);
      gl.uniform1f(glitProg.u.uTime, time);
      gl.uniform1f(glitProg.u.uPointScale, this.cellSize * 0.52);
      gl.uniform1f(glitProg.u.uOilAmount, this._oilAmount);
      gl.uniform3fv(glitProg.u.uGlitterColor, glitterColor);
      gl.uniform3fv(glitProg.u.uLightColor, lightColor);
      gl.uniform1f(glitProg.u.uLightBrightness, lightBrightness);

      gl.bindVertexArray(this._glitterVao);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.bindVertexArray(null);
    }

    gl.depthMask(true);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    // -------------------------------------------------------------------------
    // PASS 2: Mirror optics & Coxeter reflection folding -> Mirror FBO
    // -------------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.mirrorFbo.fbo);
    gl.viewport(0, 0, this.width, this.height);

    const kProg = this.programs.kaleidoscope;
    gl.useProgram(kProg.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.cellFbo.tex);
    gl.uniform1i(kProg.u.uCellTex, 0);

    const mirrorSystemId = state.mirrorSystem === '3-mirror' ? 1 : 0;
    const triangleTypeId = TRIANGLE_TYPE_TO_ID[state.triangleType] ?? 0;

    gl.uniform1i(kProg.u.uMirrorSystem, mirrorSystemId);
    gl.uniform1f(kProg.u.uMirrorPoints, state.mirrorPoints ?? 6);
    gl.uniform1i(kProg.u.uTriangleType, triangleTypeId);
    gl.uniform1f(kProg.u.uReflectance, state.reflectance ?? 0.955);
    gl.uniform1f(kProg.u.uBarrelDepth, state.barrelDepth ?? 0.28);
    gl.uniform1f(kProg.u.uSeamVisibility, state.seamVisibility ?? 0.35);
    gl.uniform1f(kProg.u.uMirrorTint, state.mirrorTint ?? 0.45);
    gl.uniform1f(kProg.u.uBarrelAngle, barrelAngle);
    gl.uniform1f(kProg.u.uTime, time);
    gl.uniform2f(kProg.u.uResolution, this.width, this.height);

    this._drawMesh(this.meshes.quad);

    // -------------------------------------------------------------------------
    // PASS 3: Soft-knee Bloom extract + Separable Gaussian Blur + ACES Composite
    // -------------------------------------------------------------------------
    const bloomIntensity = state.bloomIntensity ?? 0.45;
    if (bloomIntensity > 0.001) {
      // 3A. Extract bright highlights into half-res bloomFboA
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA.fbo);
      gl.viewport(0, 0, this.bloomWidth, this.bloomHeight);

      const exProg = this.programs.bloomExtract;
      gl.useProgram(exProg.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.mirrorFbo.tex);
      gl.uniform1i(exProg.u.uSceneTex, 0);
      gl.uniform1f(exProg.u.uThreshold, this.useFloatFbo ? 0.68 : 0.56);
      gl.uniform1f(exProg.u.uKnee, 0.35);
      this._drawMesh(this.meshes.quad);

      // 3B. Two-stage separable 9-tap Gaussian blur (tight + wide halo)
      const blurProg = this.programs.blur;
      gl.useProgram(blurProg.program);
      gl.uniform1i(blurProg.u.uTex, 0);

      const invW = 1.0 / this.bloomWidth;
      const invH = 1.0 / this.bloomHeight;

      // Stage 1: stride 1.0
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboB.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomFboA.tex);
      gl.uniform2f(blurProg.u.uDirection, invW, 0.0);
      this._drawMesh(this.meshes.quad);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomFboB.tex);
      gl.uniform2f(blurProg.u.uDirection, 0.0, invH);
      this._drawMesh(this.meshes.quad);

      // Stage 2: stride 2.0 for wide silky optical glow
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboB.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomFboA.tex);
      gl.uniform2f(blurProg.u.uDirection, invW * 2.0, 0.0);
      this._drawMesh(this.meshes.quad);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA.fbo);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomFboB.tex);
      gl.uniform2f(blurProg.u.uDirection, 0.0, invH * 2.0);
      this._drawMesh(this.meshes.quad);
    }

    // 3C. Final Composite to Default Framebuffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);

    const compProg = this.programs.composite;
    gl.useProgram(compProg.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.mirrorFbo.tex);
    gl.uniform1i(compProg.u.uSceneTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomFboA.tex);
    gl.uniform1i(compProg.u.uBloomTex, 1);

    gl.uniform1f(compProg.u.uBloomIntensity, bloomIntensity);
    gl.uniform2f(compProg.u.uResolution, this.width, this.height);
    gl.uniform1f(compProg.u.uTime, time);

    this._drawMesh(this.meshes.quad);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const gl = this.gl;

    for (const entry of Object.values(this.programs)) {
      if (entry && entry.program) {
        gl.deleteProgram(entry.program);
      }
    }
    this.programs = {};

    for (const mesh of Object.values(this.meshes)) {
      if (!mesh) continue;
      gl.deleteVertexArray(mesh.vao);
      if (mesh.posBuf) gl.deleteBuffer(mesh.posBuf);
      if (mesh.normBuf) gl.deleteBuffer(mesh.normBuf);
      if (mesh.uvBuf) gl.deleteBuffer(mesh.uvBuf);
      if (mesh.idxBuf) gl.deleteBuffer(mesh.idxBuf);
    }
    this.meshes = {};

    if (this._glitterVao) gl.deleteVertexArray(this._glitterVao);
    if (this._glitterVbo) gl.deleteBuffer(this._glitterVbo);
    this._glitterVao = null;
    this._glitterVbo = null;

    this._deleteFramebuffer(this.cellFbo);
    this._deleteFramebuffer(this.mirrorFbo);
    this._deleteFramebuffer(this.bloomFboA);
    this._deleteFramebuffer(this.bloomFboB);
    this.cellFbo = null;
    this.mirrorFbo = null;
    this.bloomFboA = null;
    this.bloomFboB = null;

    if (this.customImageTex) {
      gl.deleteTexture(this.customImageTex);
      this.customImageTex = null;
    }
    if (this._dummyTex) {
      gl.deleteTexture(this._dummyTex);
      this._dummyTex = null;
    }
  }

  // ---------------------------------------------------------------------------
  // Internal WebGL2 Resource Helpers
  // ---------------------------------------------------------------------------

  _drawMesh(mesh) {
    if (!mesh) return;
    const gl = this.gl;
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }

  _createMeshVao(geom) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const vertCount = geom.uvs ? geom.uvs.length / 2 : geom.positions.length / 3;
    const posSize = vertCount > 0 && geom.positions.length === vertCount * 2 ? 2 : 3;

    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geom.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, posSize, gl.FLOAT, false, 0, 0);

    let normBuf = null;
    if (geom.normals && geom.normals.length > 0) {
      normBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geom.normals, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    }

    let uvBuf = null;
    if (geom.uvs && geom.uvs.length > 0) {
      uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geom.uvs, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    }

    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return {
      vao,
      posBuf,
      normBuf,
      uvBuf,
      idxBuf,
      indexCount: geom.indices.length,
    };
  }

  _createFramebuffer(width, height, withDepth) {
    const gl = this.gl;
    const tryFloat = this.useFloatFbo;

    const build = (isFloat) => {
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const internalFormat = isFloat ? gl.RGBA16F : gl.RGBA8;
      const type = isFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, gl.RGBA, type, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

      let depthRbo = null;
      if (withDepth) {
        depthRbo = gl.createRenderbuffer();
        gl.bindRenderbuffer(gl.RENDERBUFFER, depthRbo);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          gl.DEPTH_ATTACHMENT,
          gl.RENDERBUFFER,
          depthRbo
        );
      }

      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);

      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(tex);
        if (depthRbo) gl.deleteRenderbuffer(depthRbo);
        return null;
      }

      return { fbo, tex, depthRbo, width, height };
    };

    if (tryFloat) {
      const floatTarget = build(true);
      if (floatTarget) return floatTarget;
      // Gracefully downgrade if driver reports EXT_color_buffer_float but FBO fails
      this.useFloatFbo = false;
    }

    const fallbackTarget = build(false);
    if (!fallbackTarget) {
      throw new Error(`Failed to create framebuffer (${width}x${height})`);
    }
    return fallbackTarget;
  }

  _deleteFramebuffer(target) {
    if (!target) return;
    const gl = this.gl;
    if (target.fbo) gl.deleteFramebuffer(target.fbo);
    if (target.tex) gl.deleteTexture(target.tex);
    if (target.depthRbo) gl.deleteRenderbuffer(target.depthRbo);
  }

  _createDummyTexture() {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([255, 255, 255, 255])
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  _compileShader(name, type, source) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
      const stage = type === gl.VERTEX_SHADER ? 'VERTEX' : 'FRAGMENT';
      const numbered = source
        .split('\n')
        .map((line, idx) => `${String(idx + 1).padStart(3, ' ')}: ${line}`)
        .join('\n');
      gl.deleteShader(shader);
      console.error(`[WebGLRenderer] ${name} (${stage}) compile failed:\n${info}\n${numbered}`);
      throw new Error(`Shader compile error in ${name} (${stage}): ${info}`);
    }
    return shader;
  }

  _createProgram(name, vertSrc, fragSrc, uniformNames) {
    const gl = this.gl;
    const vs = this._compileShader(name, gl.VERTEX_SHADER, vertSrc);
    const fs = this._compileShader(name, gl.FRAGMENT_SHADER, fragSrc);

    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program) || 'Unknown program link error';
      gl.deleteProgram(program);
      console.error(`[WebGLRenderer] Program "${name}" link failed:\n${info}`);
      throw new Error(`Program link error in ${name}: ${info}`);
    }

    const uniforms = {};
    for (const uName of uniformNames) {
      uniforms[uName] = gl.getUniformLocation(program, uName);
    }

    return { program, u: uniforms };
  }
}
