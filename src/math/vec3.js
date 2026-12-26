// Math, quaternion, matrix, curl-flow, and color utilities for Mangekyo

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createRng(seed = 1337) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let r = Math.imul(state ^ (state >>> 15), 1 | state);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function quatNormalize(q) {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (len < 1e-8) {
    q[0] = 0; q[1] = 0; q[2] = 0; q[3] = 1;
    return q;
  }
  const inv = 1 / len;
  q[0] *= inv; q[1] *= inv; q[2] *= inv; q[3] *= inv;
  return q;
}

export function quatIntegrate(q, wx, wy, wz, dt) {
  // dq/dt = 0.5 * [wx, wy, wz, 0] * q
  const qx = q[0], qy = q[1], qz = q[2], qw = q[3];
  const half = 0.5 * dt;
  q[0] = qx + half * (wx * qw + wy * qz - wz * qy);
  q[1] = qy + half * (wy * qw + wz * qx - wx * qz);
  q[2] = qz + half * (wz * qw + wx * qy - wy * qx);
  q[3] = qw + half * (-wx * qx - wy * qy - wz * qz);
  return quatNormalize(q);
}

export function quatFromAxisAngle(out, ax, ay, az, angle) {
  const half = angle * 0.5;
  const s = Math.sin(half);
  const len = Math.hypot(ax, ay, az) || 1;
  out[0] = (ax / len) * s;
  out[1] = (ay / len) * s;
  out[2] = (az / len) * s;
  out[3] = Math.cos(half);
  return out;
}

export function mat4FromTrs(out, px, py, pz, q, sx, sy, sz) {
  const x = q[0], y = q[1], z = q[2], w = q[3];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;

  out[0] = (1 - (yy + zz)) * sx;
  out[1] = (xy + wz) * sx;
  out[2] = (xz - wy) * sx;
  out[3] = 0;

  out[4] = (xy - wz) * sy;
  out[5] = (1 - (xx + zz)) * sy;
  out[6] = (yz + wx) * sy;
  out[7] = 0;

  out[8] = (xz + wy) * sz;
  out[9] = (yz - wx) * sz;
  out[10] = (1 - (xx + yy)) * sz;
  out[11] = 0;

  out[12] = px;
  out[13] = py;
  out[14] = pz;
  out[15] = 1;
  return out;
}

export function mat4Ortho(out, left, right, bottom, top, near, far) {
  const rl = 1 / (right - left);
  const tb = 1 / (top - bottom);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = 2 * rl;
  out[5] = 2 * tb;
  out[10] = 2 * nf;
  out[12] = -(right + left) * rl;
  out[13] = -(top + bottom) * tb;
  out[14] = (far + near) * nf;
  out[15] = 1;
  return out;
}

// Smooth divergence-free trigonometric vortex flow for viscous oil convection
export function oilConvectionField(out, x, y, z, t) {
  const s1 = 1.9;
  const s2 = 3.1;
  const p1 = t * 0.42;
  const p2 = t * 0.27;

  // Curl of vector potential psi = (psiX, psiY, psiZ)
  const fx =
    Math.cos(y * s1 + p1) * Math.sin(z * s1 - p2) * 0.65 +
    Math.sin(y * s2 - p2 * 1.3) * 0.35;
  const fy =
    -Math.cos(x * s1 - p1 * 0.8) * Math.sin(z * s1 + p2) * 0.65 +
    Math.cos(x * s2 + p1 * 1.1) * 0.35;
  const fz =
    Math.sin(x * s1 + y * s1 + p2) * 0.28;

  out[0] = fx;
  out[1] = fy;
  out[2] = fz;
  return out;
}

export function hexToRgb01(hex) {
  const cleaned = String(hex).replace('#', '').trim();
  const full =
    cleaned.length === 3
      ? cleaned.split('').map((c) => c + c).join('')
      : cleaned.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
  ];
}

export function rgb01ToHex(r, g, b) {
  const toByte = (v) =>
    Math.round(clamp(v, 0, 1) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

// Smooth approximation of blackbody color temperature (2700K warm to 9500K cool moonlight)
export function kelvinToRgb01(kelvin) {
  const k = clamp(kelvin, 2400, 10000);
  const t = (k - 2400) / (10000 - 2400);
  // Warm candle (1.0, 0.72, 0.45) -> Neutral daylight ~6500K (1.0, 0.99, 0.98) -> Cool moonlight (0.76, 0.87, 1.0)
  if (t < 0.54) {
    const u = t / 0.54;
    return [1.0, lerp(0.73, 0.99, u), lerp(0.46, 0.98, u)];
  }
  const u = (t - 0.54) / 0.46;
  return [lerp(1.0, 0.78, u), lerp(0.99, 0.89, u), lerp(0.98, 1.0, u)];
}
