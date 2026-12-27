// 3D rigid-body & glitter physics simulation inside a cylindrical kaleidoscope object chamber

import {
  clamp,
  createRng,
  hexToRgb01,
  lerp,
  oilConvectionField,
  quatFromAxisAngle,
  quatIntegrate,
  quatNormalize,
} from '../../math/vec3.js';

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 4;
const GLITTER_COUNT = 96;
const PHOTO_CHIP_RATIO = 0.32;

const DEFAULT_PALETTE = ['#059669', '#d97706', '#2563eb', '#e11d48', '#fbbf24'];
const DEFAULT_SHAPE_WEIGHTS = { gem: 0.4, bead: 0.25, rod: 0.2, petal: 0.15 };

const SHAPE_PROFILES = {
  gem: {
    scaleX: [0.98, 1.14],
    scaleY: [0.96, 1.12],
    scaleZ: [0.76, 0.94],
    opacity: [0.78, 0.92],
    roughness: [0.06, 0.14],
    ior: [1.62, 1.82],
    buoyancy: [1.02, 1.24],
    density: 1.25,
  },
  bead: {
    scaleX: [0.94, 1.10],
    scaleY: [0.84, 1.02],
    scaleZ: [0.72, 0.90],
    opacity: [0.64, 0.84],
    roughness: [0.08, 0.18],
    ior: [1.48, 1.56],
    buoyancy: [0.92, 1.14],
    density: 1.05,
  },
  rod: {
    scaleX: [1.24, 1.46],
    scaleY: [0.88, 1.08],
    scaleZ: [0.88, 1.08],
    opacity: [0.70, 0.88],
    roughness: [0.07, 0.15],
    ior: [1.52, 1.62],
    buoyancy: [0.96, 1.18],
    density: 1.12,
  },
  petal: {
    scaleX: [1.14, 1.34],
    scaleY: [1.02, 1.22],
    scaleZ: [0.78, 0.96],
    opacity: [0.58, 0.78],
    roughness: [0.22, 0.36],
    ior: [1.36, 1.44],
    buoyancy: [0.72, 0.94],
    density: 0.78,
  },
  chip: {
    scaleX: [1.06, 1.26],
    scaleY: [0.98, 1.18],
    scaleZ: [0.78, 0.96],
    opacity: [0.90, 0.96],
    roughness: [0.08, 0.15],
    ior: [1.50, 1.56],
    buoyancy: [0.86, 1.08],
    density: 1.0,
  },
};

function pickShapeFromSeed(seed, weights) {
  const g = Math.max(0, Number(weights?.gem) || 0);
  const b = Math.max(0, Number(weights?.bead) || 0);
  const r = Math.max(0, Number(weights?.rod) || 0);
  const p = Math.max(0, Number(weights?.petal) || 0);
  const total = g + b + r + p;
  if (total <= 1e-6) {
    return 'gem';
  }
  const t = seed * total;
  if (t < g) return 'gem';
  if (t < g + b) return 'bead';
  if (t < g + b + r) return 'rod';
  return 'petal';
}

export class PhysicsWorld {
  constructor(initialState = null) {
    this.cellRadius = 1.0;
    this.cellHalfDepth = 0.24;

    this.bodies = [];
    this.glitter = [];

    this.cellMode = 'oil';
    this.oilViscosity = 0.62;
    this.iridescence = 0.65;
    this.hasPhotoChips = false;

    this.barrelAngle = 0;
    this.barrelAngularVelocity = 0;
    this._gyroGravity = null;

    this.time = 0;
    this._accumulator = 0;
    this._nextId = 1;
    this._rng = createRng(20261225);

    this._palette = [...DEFAULT_PALETTE];
    this._paletteRgb = this._palette.map((hex) => hexToRgb01(hex));
    this._paletteKey = this._palette.join(',');

    this._shapeWeights = { ...DEFAULT_SHAPE_WEIGHTS };
    this._shapeWeightsKey = this._serializeShapeWeights(this._shapeWeights);
    this._customImageUrl = null;

    this._flowTmp = new Float32Array(3);

    this._initGlitter();

    if (initialState) {
      this.configure(initialState);
    }
  }

  _serializeShapeWeights(w) {
    const g = Number(w?.gem) || 0;
    const b = Number(w?.bead) || 0;
    const r = Number(w?.rod) || 0;
    const p = Number(w?.petal) || 0;
    return `${g.toFixed(4)}|${b.toFixed(4)}|${r.toFixed(4)}|${p.toFixed(4)}`;
  }

  _initGlitter() {
    this.glitter.length = 0;
    const rng = this._rng;
    for (let i = 0; i < GLITTER_COUNT; i++) {
      const r = Math.sqrt(rng()) * (this.cellRadius - 0.04);
      const angle = rng() * Math.PI * 2;
      const isBubble = i % 3 === 0;
      this.glitter.push({
        x: Math.cos(angle) * r,
        y: Math.sin(angle) * r,
        z: (rng() * 2 - 1) * (this.cellHalfDepth - 0.03),
        vx: (rng() - 0.5) * 0.05,
        vy: (rng() - 0.5) * 0.05,
        vz: (rng() - 0.5) * 0.02,
        size: isBubble ? lerp(0.010, 0.026, rng()) : lerp(0.012, 0.032, rng()),
        phase: rng() * Math.PI * 2,
        isBubble,
      });
    }
  }

  configure(state) {
    if (!state || typeof state !== 'object') {
      return;
    }

    // Mode & fluid parameters update seamlessly without resetting positions
    if (state.cellMode === 'oil' || state.cellMode === 'dry') {
      this.cellMode = state.cellMode;
    }
    if (state.oilViscosity !== undefined && Number.isFinite(Number(state.oilViscosity))) {
      this.oilViscosity = clamp(Number(state.oilViscosity), 0.1, 1.2);
    }

    const iridescenceChanged =
      state.iridescence !== undefined &&
      Number.isFinite(Number(state.iridescence)) &&
      Math.abs(Number(state.iridescence) - this.iridescence) > 1e-4;
    if (state.iridescence !== undefined && Number.isFinite(Number(state.iridescence))) {
      this.iridescence = clamp(Number(state.iridescence), 0, 1);
    }

    // Palette changes
    let paletteChanged = false;
    if (Array.isArray(state.palette) && state.palette.length > 0) {
      const nextKey = state.palette.join(',');
      if (nextKey !== this._paletteKey) {
        this._palette = [...state.palette];
        this._paletteRgb = this._palette.map((hex) => hexToRgb01(hex));
        this._paletteKey = nextKey;
        paletteChanged = true;
      }
    }

    // Shape weights changes
    let shapeWeightsChanged = false;
    if (state.shapeWeights && typeof state.shapeWeights === 'object') {
      const nextKey = this._serializeShapeWeights(state.shapeWeights);
      if (nextKey !== this._shapeWeightsKey) {
        this._shapeWeights = {
          gem: Number(state.shapeWeights.gem) || 0,
          bead: Number(state.shapeWeights.bead) || 0,
          rod: Number(state.shapeWeights.rod) || 0,
          petal: Number(state.shapeWeights.petal) || 0,
        };
        this._shapeWeightsKey = nextKey;
        shapeWeightsChanged = true;
      }
    }

    // Photo chip toggle
    const nextHasPhotoChips = Boolean(
      state.customImageUrl && state.customImageMode === 'chip'
    );
    const photoChipsToggled = nextHasPhotoChips !== this.hasPhotoChips;
    const imageUrlChanged =
      nextHasPhotoChips && state.customImageUrl !== this._customImageUrl;
    this.hasPhotoChips = nextHasPhotoChips;
    this._customImageUrl = state.customImageUrl || null;

    // Bead count adjustment without resetting existing bodies
    let countChanged = false;
    if (state.beadCount !== undefined && Number.isFinite(Number(state.beadCount))) {
      const targetCount = clamp(Math.round(Number(state.beadCount)), 4, 240);
      if (targetCount !== this.bodies.length) {
        this._resizeBodies(targetCount);
        countChanged = true;
      }
    }

    // Reassign non-chip shapes smoothly if theme shape weights changed
    if (shapeWeightsChanged) {
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        b._baseShape = pickShapeFromSeed(b._shapeSeed, this._shapeWeights);
        if (!b.isPhotoChip) {
          this._applyShapeProperties(b, b._baseShape);
        }
      }
    }

    // Update photo chip assignment when toggled, resized, or new image loaded
    if (photoChipsToggled || (this.hasPhotoChips && (countChanged || imageUrlChanged))) {
      this._syncPhotoChips(imageUrlChanged);
    }

    // Update colors smoothly when palette changes
    if (paletteChanged) {
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        if (!b.isPhotoChip) {
          this._applyPaletteColor(b);
        }
      }
    }

    // Update iridescence smoothly when changed
    if (iridescenceChanged) {
      for (let i = 0; i < this.bodies.length; i++) {
        const b = this.bodies[i];
        b.iridescence = this._computeIridescence(b);
      }
    }
  }

  _resizeBodies(targetCount) {
    const prevCount = this.bodies.length;
    if (targetCount < prevCount) {
      this.bodies.length = targetCount;
      return;
    }

    const isInitialPopulate = prevCount === 0;
    const addCount = targetCount - prevCount;

    for (let k = 0; k < addCount; k++) {
      const body = this._createBody(isInitialPopulate ? k : -1, targetCount);
      this.bodies.push(body);
    }

    // On initial spawn, run a quick overlap relaxation pass so frame 1 is lush and clean
    if (isInitialPopulate) {
      this._relaxInitialOverlap(12);
    }
  }

  _createBody(initialIndex, totalCount) {
    const rng = this._rng;
    const id = this._nextId++;

    // Richly varied radii ~0.075 to 0.165 so beads layer richly across the optical triangle
    const sizeRoll = rng();
    const radius = lerp(0.075, 0.165, Math.pow(sizeRoll, 1.12));

    const maxR = Math.max(0.05, this.cellRadius - radius);
    const maxZ = Math.max(0.01, this.cellHalfDepth - radius * 0.55);

    let x = 0;
    let y = 0;
    let z = (rng() * 2 - 1) * maxZ;

    if (initialIndex >= 0 && totalCount > 0) {
      // Golden-angle spiral distribution with jitter for lush immediate coverage
      const goldenAngle = 2.399963229728653;
      const frac = (initialIndex + 0.5) / totalCount;
      const radial = Math.sqrt(frac) * maxR * 0.92;
      const theta = initialIndex * goldenAngle + (rng() - 0.5) * 0.45;
      x = Math.cos(theta) * radial + (rng() - 0.5) * 0.06;
      y = Math.sin(theta) * radial + (rng() - 0.5) * 0.06;
      const rNow = Math.hypot(x, y);
      if (rNow > maxR) {
        const inv = maxR / rNow;
        x *= inv;
        y *= inv;
      }
    } else {
      // Incremental add: pick the least-overlapping candidate spot among 12 trials
      let bestScore = -Infinity;
      for (let attempt = 0; attempt < 12; attempt++) {
        const radial = Math.sqrt(rng()) * maxR * 0.95;
        const theta = rng() * Math.PI * 2;
        const cx = Math.cos(theta) * radial;
        const cy = Math.sin(theta) * radial;
        const cz = (rng() * 2 - 1) * maxZ;

        let minClearance = Infinity;
        for (let i = 0; i < this.bodies.length; i++) {
          const other = this.bodies[i];
          const d = Math.hypot(cx - other.x, cy - other.y, cz - other.z) - (radius + other.radius);
          if (d < minClearance) minClearance = d;
        }
        if (minClearance > bestScore) {
          bestScore = minClearance;
          x = cx;
          y = cy;
          z = cz;
        }
      }
    }

    // Random 3D unit quaternion
    const q = new Float32Array(4);
    const ax = rng() * 2 - 1;
    const ay = rng() * 2 - 1;
    const az = rng() * 2 - 1;
    quatFromAxisAngle(q, ax, ay, az, rng() * Math.PI * 2);
    quatNormalize(q);

    const shapeSeed = rng();
    const baseShape = pickShapeFromSeed(shapeSeed, this._shapeWeights);

    const body = {
      id,
      shape: baseShape,
      x,
      y,
      z,
      vx: (rng() - 0.5) * 0.08,
      vy: (rng() - 0.5) * 0.08,
      vz: (rng() - 0.5) * 0.03,
      q,
      wx: (rng() - 0.5) * 0.6,
      wy: (rng() - 0.5) * 0.6,
      wz: (rng() - 0.5) * 0.8,
      radius,
      scale: [radius, radius, radius],
      color: [1, 1, 1],
      opacity: 0.8,
      roughness: 0.12,
      ior: 1.52,
      iridescence: this.iridescence,
      isPhotoChip: false,
      uvRect: [0, 0, 1, 1],

      // Internal stable attributes for seamless reconfiguration
      _baseShape: baseShape,
      _shapeSeed: shapeSeed,
      _chipRank: rng(),
      _paletteSlot: Math.floor(rng() * 1000),
      _colorJitter: [
        (rng() - 0.5) * 0.11,
        (rng() - 0.5) * 0.11,
        (rng() - 0.5) * 0.11,
      ],
      _lumScale: lerp(0.90, 1.12, rng()),
      _scaleJitter: [rng(), rng(), rng()],
      _matJitter: [rng(), rng(), rng()],
      _iridFactor: lerp(0.65, 1.25, rng()),
      _buoyancy: 1.0,
      _invMass: 1.0,
      _invInertia: 1.0,
    };

    this._applyShapeProperties(body, baseShape);
    this._applyPaletteColor(body);
    body.iridescence = this._computeIridescence(body);

    return body;
  }

  _applyShapeProperties(body, shapeName) {
    const profile = SHAPE_PROFILES[shapeName] || SHAPE_PROFILES.gem;
    const r = body.radius;
    const [jx, jy, jz] = body._scaleJitter;
    const [m0, m1, m2] = body._matJitter;

    body.shape = shapeName;
    body.scale = [
      r * lerp(profile.scaleX[0], profile.scaleX[1], jx),
      r * lerp(profile.scaleY[0], profile.scaleY[1], jy),
      r * lerp(profile.scaleZ[0], profile.scaleZ[1], jz),
    ];
    body.opacity = lerp(profile.opacity[0], profile.opacity[1], m0);
    body.roughness = lerp(profile.roughness[0], profile.roughness[1], m1);
    body.ior = lerp(profile.ior[0], profile.ior[1], m2);
    body._buoyancy = lerp(profile.buoyancy[0], profile.buoyancy[1], m0);

    // Mass scales with volume (~r^3) normalized around r=0.11
    const normR = r / 0.11;
    const mass = Math.max(0.18, normR * normR * normR * profile.density);
    body._invMass = 1 / mass;
    const inertia = Math.max(0.0008, 0.4 * mass * r * r);
    body._invInertia = 1 / inertia;
  }

  _applyPaletteColor(body) {
    const palette = this._paletteRgb;
    const base = palette[body._paletteSlot % palette.length] || [0.9, 0.9, 0.9];
    const [jr, jg, jb] = body._colorJitter;
    const lum = body._lumScale;

    body.color = [
      clamp(base[0] * lum + jr, 0.03, 1.0),
      clamp(base[1] * lum + jg, 0.03, 1.0),
      clamp(base[2] * lum + jb, 0.03, 1.0),
    ];
  }

  _computeIridescence(body) {
    const factor = body.isPhotoChip ? 0.32 : body._iridFactor;
    return clamp(this.iridescence * factor, 0, 1);
  }

  _createRandomUvRect() {
    const rng = this._rng;
    const w = lerp(0.24, 0.46, rng());
    const h = clamp(w * lerp(0.86, 1.16, rng()), 0.24, 0.46);
    const u0 = rng() * (1 - w);
    const v0 = rng() * (1 - h);
    return [u0, v0, u0 + w, v0 + h];
  }

  _syncPhotoChips(refreshUvRects = false) {
    const n = this.bodies.length;
    if (n === 0) return;

    if (!this.hasPhotoChips) {
      for (let i = 0; i < n; i++) {
        const b = this.bodies[i];
        if (b.isPhotoChip || b.shape === 'chip') {
          b.isPhotoChip = false;
          b.uvRect = [0, 0, 1, 1];
          this._applyShapeProperties(b, b._baseShape);
          this._applyPaletteColor(b);
          b.iridescence = this._computeIridescence(b);
        }
      }
      return;
    }

    // Select ~32% of bodies smoothly using their stable _chipRank
    const targetChips = Math.max(1, Math.round(n * PHOTO_CHIP_RATIO));
    const sortedIndices = new Array(n);
    for (let i = 0; i < n; i++) sortedIndices[i] = i;
    sortedIndices.sort((a, b) => this.bodies[a]._chipRank - this.bodies[b]._chipRank);

    const chipSet = new Set();
    for (let i = 0; i < targetChips; i++) {
      chipSet.add(sortedIndices[i]);
    }

    for (let i = 0; i < n; i++) {
      const b = this.bodies[i];
      const shouldBeChip = chipSet.has(i);
      if (shouldBeChip) {
        const wasChip = b.isPhotoChip;
        b.isPhotoChip = true;
        if (!wasChip) {
          this._applyShapeProperties(b, 'chip');
          // Bright neutral crystal glass tint so uploaded photo colors read vividly
          b.color = [0.97, 0.98, 1.0];
          b.uvRect = this._createRandomUvRect();
        } else if (refreshUvRects) {
          b.uvRect = this._createRandomUvRect();
        }
        b.iridescence = this._computeIridescence(b);
      } else if (b.isPhotoChip || b.shape === 'chip') {
        b.isPhotoChip = false;
        b.uvRect = [0, 0, 1, 1];
        this._applyShapeProperties(b, b._baseShape);
        this._applyPaletteColor(b);
        b.iridescence = this._computeIridescence(b);
      }
    }
  }

  _relaxInitialOverlap(iterations) {
    const bodies = this.bodies;
    const n = bodies.length;
    for (let iter = 0; iter < iterations; iter++) {
      for (let i = 0; i < n; i++) {
        const a = bodies[i];
        for (let j = i + 1; j < n; j++) {
          const b = bodies[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dz = b.z - a.z;
          const minDist = a.radius + b.radius;
          const distSq = dx * dx + dy * dy + dz * dz;
          if (distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            let nx = 1;
            let ny = 0;
            let nz = 0;
            if (dist > 1e-6) {
              nx = dx / dist;
              ny = dy / dist;
              nz = dz / dist;
            }
            const push = (minDist - dist) * 0.45;
            a.x -= nx * push;
            a.y -= ny * push;
            a.z -= nz * push * 0.6;
            b.x += nx * push;
            b.y += ny * push;
            b.z += nz * push * 0.6;
          }
        }
      }
      for (let i = 0; i < n; i++) {
        const b = bodies[i];
        const maxR = Math.max(0.02, this.cellRadius - b.radius);
        const r = Math.hypot(b.x, b.y);
        if (r > maxR) {
          const s = maxR / r;
          b.x *= s;
          b.y *= s;
        }
        const maxZ = Math.max(0.01, this.cellHalfDepth - b.radius * 0.55);
        b.z = clamp(b.z, -maxZ, maxZ);
      }
    }
  }

  setBarrelMotion(angle, angularVelocity = 0) {
    if (Number.isFinite(angle)) {
      this.barrelAngle = angle;
    }
    if (Number.isFinite(angularVelocity)) {
      this.barrelAngularVelocity = clamp(angularVelocity, -10, 10);
    }
  }

  setGyroGravity(gx, gy) {
    if (gx === null || gx === undefined) {
      this._gyroGravity = null;
      return;
    }

    let x;
    let y;
    if (typeof gx === 'object') {
      x = Number(gx.gx ?? gx.x);
      y = Number(gx.gy ?? gx.y);
    } else {
      x = Number(gx);
      y = Number(gy);
    }

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      this._gyroGravity = null;
      return;
    }

    const len = Math.hypot(x, y);
    if (len > 1.0) {
      this._gyroGravity = { gx: x / len, gy: y / len };
    } else {
      this._gyroGravity = { gx: x, gy: y };
    }
  }

  shake(intensity = 1.0) {
    const power = clamp(Number(intensity) || 1.0, 0.15, 3.0);
    const rng = this._rng;

    // Local "up" vector opposite current rotated gravity
    const { gx, gy } = this._getLocalGravity();
    const gLen = Math.hypot(gx, gy);
    const upX = gLen > 1e-4 ? -gx / gLen : 0;
    const upY = gLen > 1e-4 ? -gy / gLen : 1;

    const swirlDir = rng() < 0.5 ? 1 : -1;
    const modeScale = this.cellMode === 'oil' ? 1.35 : 1.0;

    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i];
      const r = Math.hypot(b.x, b.y);
      let tx;
      let ty;
      let rx;
      let ry;
      if (r > 1e-4) {
        rx = b.x / r;
        ry = b.y / r;
        tx = -ry * swirlDir;
        ty = rx * swirlDir;
      } else {
        const a = rng() * Math.PI * 2;
        rx = Math.cos(a);
        ry = Math.sin(a);
        tx = -ry;
        ty = rx;
      }

      const swirlSpeed = lerp(1.2, 2.5, rng()) * power * modeScale;
      const upwardSpeed = lerp(0.9, 2.0, rng()) * power * modeScale;
      const radialScatter = (rng() - 0.55) * 1.1 * power * modeScale;

      b.vx += tx * swirlSpeed + upX * upwardSpeed + rx * radialScatter;
      b.vy += ty * swirlSpeed + upY * upwardSpeed + ry * radialScatter;
      b.vz += (rng() - 0.5) * 0.9 * power * modeScale;

      const spinScale = (this.cellMode === 'oil' ? 5.0 : 8.0) * power;
      b.wx += (rng() - 0.5) * spinScale;
      b.wy += (rng() - 0.5) * spinScale;
      b.wz += ((rng() - 0.5) + 0.35 * swirlDir) * spinScale;
    }

    for (let i = 0; i < this.glitter.length; i++) {
      const g = this.glitter[i];
      const r = Math.hypot(g.x, g.y);
      const tx = r > 1e-4 ? (-g.y / r) * swirlDir : Math.cos(g.phase);
      const ty = r > 1e-4 ? (g.x / r) * swirlDir : Math.sin(g.phase);
      const boost = lerp(0.9, 2.2, rng()) * power * modeScale;

      g.vx += tx * boost + upX * boost * 0.55 + (rng() - 0.5) * 0.6 * power;
      g.vy += ty * boost + upY * boost * 0.55 + (rng() - 0.5) * 0.6 * power;
      g.vz += (rng() - 0.5) * 0.55 * power;
    }
  }

  _getLocalGravity() {
    const baseGx = this._gyroGravity ? this._gyroGravity.gx : 0;
    const baseGy = this._gyroGravity ? this._gyroGravity.gy : -1;

    // Rotate world gravity by -barrelAngle into chamber-local frame
    const ca = Math.cos(-this.barrelAngle);
    const sa = Math.sin(-this.barrelAngle);
    return {
      gx: baseGx * ca - baseGy * sa,
      gy: baseGx * sa + baseGy * ca,
    };
  }

  step(dt) {
    if (!Number.isFinite(dt) || dt <= 0) {
      return;
    }
    const clampedDt = dt > MAX_FRAME_DT ? MAX_FRAME_DT : dt;
    this._accumulator += clampedDt;

    let steps = 0;
    while (this._accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      this._stepFixed(FIXED_DT);
      this._accumulator -= FIXED_DT;
      steps++;
    }
  }

  _stepFixed(dt) {
    this.time += dt;

    const isOil = this.cellMode === 'oil';
    const visc = this.oilViscosity;
    const omega = this.barrelAngularVelocity;

    const hasGyro = Boolean(this._gyroGravity);
    const { gx, gy } = this._getLocalGravity();
    const gravityMag = isOil
      ? hasGyro
        ? 2.2 + (1.0 - visc) * 1.0
        : 0.55
      : hasGyro
        ? 4.6
        : 3.4;

    const linearDamping = isOil ? 2.6 + visc * 4.2 : 0.18;
    const angularDamping = isOil ? 2.2 + visc * 3.8 : 0.42;
    const restitution = isOil ? 0.05 : 0.34;
    const contactFriction = isOil ? 0.14 : 0.36;

    const linDecay = Math.exp(-linearDamping * dt);
    const angDecay = Math.exp(-angularDamping * dt);

    const baseConvection = isOil ? 0.46 + (1.0 - visc) * 0.34 : 0;
    const convectionStrength = hasGyro ? baseConvection * 0.55 : baseConvection;
    const flow = this._flowTmp;
    const bodies = this.bodies;
    const n = bodies.length;

    // 1. Apply forces & integrate velocities
    for (let i = 0; i < n; i++) {
      const b = bodies[i];
      const buoy = isOil ? b._buoyancy : 1.0;

      // Gravity
      b.vx += gx * gravityMag * buoy * dt;
      b.vy += gy * gravityMag * buoy * dt;

      const r = Math.hypot(b.x, b.y);
      const maxR = Math.max(0.02, this.cellRadius - b.radius);

      if (isOil) {
        // Smooth 3D oil convection swirl + subtle curl torque
        oilConvectionField(flow, b.x, b.y, b.z, this.time);
        b.vx += flow[0] * convectionStrength * dt;
        b.vy += flow[1] * convectionStrength * dt;
        b.vz += flow[2] * convectionStrength * 0.65 * dt;

        // Gentle fluid torque so faceted gems glint smoothly as they drift
        b.wx += flow[1] * 0.35 * dt;
        b.wy -= flow[0] * 0.35 * dt;
        b.wz += (flow[0] * b.y - flow[1] * b.x) * 0.55 * dt;

        // Viscous boundary drag from barrel rotation
        if (Math.abs(omega) > 1e-4 && r > 1e-4) {
          const wallFrac = clamp(r / maxR, 0, 1);
          const nx = b.x / r;
          const ny = b.y / r;
          const tx = -ny;
          const ty = nx;
          const dragStrength = (0.55 + visc * 0.9) * wallFrac * wallFrac;
          b.vx += tx * omega * dragStrength * dt;
          b.vy += ty * omega * dragStrength * dt;
          b.wz += omega * 0.45 * wallFrac * dt;
        }
      } else {
        // Dry mode: inner-wall ridges lift beads during barrel rotation so they ride up and cascade
        if (Math.abs(omega) > 0.01 && r > maxR - 0.14 && r > 1e-4) {
          const nx = b.x / r;
          const ny = b.y / r;
          const tx = -ny;
          const ty = nx;
          const wallProximity = clamp(1 - (maxR - r) / 0.14, 0, 1);
          const theta = Math.atan2(b.y, b.x);
          const ridge = 0.62 + 0.38 * Math.sin(theta * 10.0);

          // Tangential carry along barrel turn direction + slight inward peel at ridges
          const liftAccel = omega * ridge * wallProximity * 3.8;
          b.vx += tx * liftAccel * dt;
          b.vy += ty * liftAccel * dt;

          // Subtle ridge bump inward when beads are carried near the top of the drum
          const risingDot = (tx * gx + ty * gy) * Math.sign(omega);
          if (risingDot < 0.15) {
            const inwardBump = Math.abs(omega) * ridge * wallProximity * 0.65;
            b.vx -= nx * inwardBump * dt;
            b.vy -= ny * inwardBump * dt;
          }

          b.wz += omega * wallProximity * ridge * 2.2 * dt;
        }
      }

      // Exponential linear & angular damping
      b.vx *= linDecay;
      b.vy *= linDecay;
      b.vz *= linDecay;
      b.wx *= angDecay;
      b.wy *= angDecay;
      b.wz *= angDecay;

      // Integrate positions
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
    }

    // 2. Pairwise 3D sphere-approx collisions (impulse + tangential spin transfer + separation)
    for (let i = 0; i < n; i++) {
      const a = bodies[i];
      for (let j = i + 1; j < n; j++) {
        const b = bodies[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const minDist = a.radius + b.radius;
        const distSq = dx * dx + dy * dy + dz * dz;

        if (distSq >= minDist * minDist) {
          continue;
        }

        const dist = Math.sqrt(distSq);
        let nx;
        let ny;
        let nz;
        if (dist > 1e-6) {
          const invD = 1 / dist;
          nx = dx * invD;
          ny = dy * invD;
          nz = dz * invD;
        } else {
          // Deterministic separation fallback
          const ang = (a.id * 1.618 + b.id * 2.718) % (Math.PI * 2);
          nx = Math.cos(ang);
          ny = Math.sin(ang);
          nz = 0;
        }

        const invMassSum = a._invMass + b._invMass;
        const overlap = minDist - dist;

        // Positional separation weighted by inverse mass
        const sep = overlap * 0.85 / invMassSum;
        a.x -= nx * sep * a._invMass;
        a.y -= ny * sep * a._invMass;
        a.z -= nz * sep * a._invMass;
        b.x += nx * sep * b._invMass;
        b.y += ny * sep * b._invMass;
        b.z += nz * sep * b._invMass;

        // Relative velocity at contact point (including surface spin w x r)
        const rax = nx * a.radius;
        const ray = ny * a.radius;
        const raz = nz * a.radius;
        const rbx = -nx * b.radius;
        const rby = -ny * b.radius;
        const rbz = -nz * b.radius;

        const vax = a.vx + (a.wy * raz - a.wz * ray);
        const vay = a.vy + (a.wz * rax - a.wx * raz);
        const vaz = a.vz + (a.wx * ray - a.wy * rax);

        const vbx = b.vx + (b.wy * rbz - b.wz * rby);
        const vby = b.vy + (b.wz * rbx - b.wx * rbz);
        const vbz = b.vz + (b.wx * rby - b.wy * rbx);

        const rvx = vbx - vax;
        const rvy = vby - vay;
        const rvz = vbz - vaz;

        const vn = rvx * nx + rvy * ny + rvz * nz;
        if (vn >= 0) {
          continue;
        }

        // Suppress bounce micro-jitter on very low-speed resting contacts
        const effRestitution = Math.abs(vn) < 0.14 ? 0 : restitution;
        const jn = (-(1 + effRestitution) * vn) / invMassSum;

        const jnx = jn * nx;
        const jny = jn * ny;
        const jnz = jn * nz;

        a.vx -= jnx * a._invMass;
        a.vy -= jny * a._invMass;
        a.vz -= jnz * a._invMass;
        b.vx += jnx * b._invMass;
        b.vy += jny * b._invMass;
        b.vz += jnz * b._invMass;

        // Tangential impulse & friction-coupled spin transfer
        const tvx = rvx - vn * nx;
        const tvy = rvy - vn * ny;
        const tvz = rvz - vn * nz;
        const tSpeed = Math.hypot(tvx, tvy, tvz);

        if (tSpeed > 1e-5) {
          const tx = tvx / tSpeed;
          const ty = tvy / tSpeed;
          const tz = tvz / tSpeed;

          const jtRaw = -tSpeed / (invMassSum * 1.35);
          const maxJt = jn * contactFriction;
          const jt = clamp(jtRaw, -maxJt, maxJt);

          const jtx = jt * tx;
          const jty = jt * ty;
          const jtz = jt * tz;

          a.vx -= jtx * a._invMass;
          a.vy -= jty * a._invMass;
          a.vz -= jtz * a._invMass;
          b.vx += jtx * b._invMass;
          b.vy += jty * b._invMass;
          b.vz += jtz * b._invMass;

          // Angular impulse: tau = r x J_t
          const spinCoupling = isOil ? 0.25 : 0.45;
          const aScale = a._invInertia * spinCoupling;
          a.wx -= (ray * jtz - raz * jty) * aScale;
          a.wy -= (raz * jtx - rax * jtz) * aScale;
          a.wz -= (rax * jty - ray * jtx) * aScale;

          const bScale = b._invInertia * spinCoupling;
          b.wx += (rby * jtz - rbz * jty) * bScale;
          b.wy += (rbz * jtx - rbx * jtz) * bScale;
          b.wz += (rbx * jty - rby * jtx) * bScale;
        }
      }
    }

    // 3. Cylindrical wall & front/back glass plate constraints + quaternion integration
    for (let i = 0; i < n; i++) {
      const b = bodies[i];

      // Cylindrical outer wall: r <= cellRadius - body.radius
      const maxR = Math.max(0.02, this.cellRadius - b.radius);
      const r = Math.hypot(b.x, b.y);
      if (r > maxR && r > 1e-6) {
        const nx = b.x / r;
        const ny = b.y / r;
        b.x = nx * maxR;
        b.y = ny * maxR;

        const vr = b.vx * nx + b.vy * ny;
        if (vr > 0) {
          const effE = vr < 0.14 ? 0 : restitution;
          b.vx -= (1 + effE) * vr * nx;
          b.vy -= (1 + effE) * vr * ny;
        }

        // Tangential wall friction & rolling spin coupling
        const tx = -ny;
        const ty = nx;
        const vt = b.vx * tx + b.vy * ty;
        const wallSlip = isOil ? 0.92 : 0.84;
        const dvT = vt * (wallSlip - 1);
        b.vx += dvT * tx;
        b.vy += dvT * ty;

        // Rolling against outer cylinder wall couples tangential velocity to wz
        const rollRate = -vt / Math.max(0.04, b.radius);
        b.wz = lerp(b.wz, rollRate, isOil ? 0.08 : 0.24);
      }

      // Front & back glass plates: |z| <= cellHalfDepth - body.radius * 0.55
      const maxZ = Math.max(0.01, this.cellHalfDepth - b.radius * 0.55);
      if (b.z > maxZ) {
        b.z = maxZ;
        if (b.vz > 0) {
          b.vz = -b.vz * (b.vz < 0.12 ? 0 : restitution);
        }
        // Subtle glass friction coupling into wx/wy
        const plateDrag = isOil ? 0.96 : 0.92;
        b.vx *= plateDrag;
        b.vy *= plateDrag;
        b.wx += (b.vy / Math.max(0.05, b.radius)) * 0.04;
        b.wy -= (b.vx / Math.max(0.05, b.radius)) * 0.04;
      } else if (b.z < -maxZ) {
        b.z = -maxZ;
        if (b.vz < 0) {
          b.vz = -b.vz * (-b.vz < 0.12 ? 0 : restitution);
        }
        const plateDrag = isOil ? 0.96 : 0.92;
        b.vx *= plateDrag;
        b.vy *= plateDrag;
        b.wx -= (b.vy / Math.max(0.05, b.radius)) * 0.04;
        b.wy += (b.vx / Math.max(0.05, b.radius)) * 0.04;
      }

      // Clamp extreme spin & integrate orientation quaternion
      const wMag = Math.hypot(b.wx, b.wy, b.wz);
      if (wMag > 14) {
        const s = 14 / wMag;
        b.wx *= s;
        b.wy *= s;
        b.wz *= s;
      }
      quatIntegrate(b.q, b.wx, b.wy, b.wz, dt);
    }

    // 4. Update fine glitter & micro-bubble particles
    this._stepGlitter(dt, isOil, visc, omega, gx, gy, hasGyro);
  }

  _stepGlitter(dt, isOil, visc, omega, gx, gy, hasGyro = false) {
    const flow = this._flowTmp;
    const glitter = this.glitter;
    const damp = isOil ? Math.exp(-(3.1 + visc * 4.4) * dt) : Math.exp(-1.6 * dt);
    const maxR = this.cellRadius - 0.03;
    const maxZ = this.cellHalfDepth - 0.025;

    for (let i = 0; i < glitter.length; i++) {
      const g = glitter[i];

      if (isOil) {
        oilConvectionField(flow, g.x, g.y, g.z, this.time * 1.15 + g.phase * 0.06);
        const swirlGain = (0.65 + (1.0 - visc) * 0.45) * (hasGyro ? 0.65 : 1.0);
        g.vx += flow[0] * swirlGain * dt;
        g.vy += flow[1] * swirlGain * dt;
        g.vz += flow[2] * swirlGain * 0.55 * dt;

        // Micro-bubbles rise softly against gravity; glitter flecks settle gently
        const gScale = hasGyro
          ? g.isBubble
            ? -0.65
            : 0.48
          : g.isBubble
            ? -0.18
            : 0.11;
        g.vx += gx * gScale * dt;
        g.vy += gy * gScale * dt;

        // Gentle rotation-induced fluid swirl
        if (Math.abs(omega) > 1e-4) {
          const r = Math.hypot(g.x, g.y);
          if (r > 1e-4) {
            const tx = -g.y / r;
            const ty = g.x / r;
            const drag = omega * 0.42 * (r / maxR);
            g.vx += tx * drag * dt;
            g.vy += ty * drag * dt;
          }
        }
      } else {
        // Dry mode: lightweight metallic sparkles settle faster & tumble with barrel
        const gScale = g.isBubble ? 0.55 : 1.45;
        g.vx += gx * gScale * dt;
        g.vy += gy * gScale * dt;

        if (Math.abs(omega) > 0.01) {
          const r = Math.hypot(g.x, g.y);
          if (r > maxR - 0.12 && r > 1e-4) {
            const tx = -g.y / r;
            const ty = g.x / r;
            g.vx += tx * omega * 2.2 * dt;
            g.vy += ty * omega * 2.2 * dt;
          }
        }
      }

      g.vx *= damp;
      g.vy *= damp;
      g.vz *= damp;

      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.z += g.vz * dt;

      const r = Math.hypot(g.x, g.y);
      if (r > maxR && r > 1e-6) {
        const nx = g.x / r;
        const ny = g.y / r;
        g.x = nx * maxR;
        g.y = ny * maxR;
        const vr = g.vx * nx + g.vy * ny;
        if (vr > 0) {
          g.vx -= 1.25 * vr * nx;
          g.vy -= 1.25 * vr * ny;
        }
      }

      if (g.z > maxZ) {
        g.z = maxZ;
        if (g.vz > 0) g.vz = -g.vz * 0.3;
      } else if (g.z < -maxZ) {
        g.z = -maxZ;
        if (g.vz < 0) g.vz = -g.vz * 0.3;
      }

      g.phase = (g.phase + dt * (g.isBubble ? 1.5 : 2.8)) % (Math.PI * 2);
    }
  }
}
