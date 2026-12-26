// Procedural 3D object-chamber geometries and fullscreen quad for Mangekyo

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function normalize3(v) {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-8) return [0, 0, 1];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function createFlatMeshBuilder() {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  function pushTriangle(p0, p1, p2, uv0, uv1, uv2, refCenter = null) {
    let a = p0;
    let b = p1;
    let c = p2;
    let ua = uv0;
    let ub = uv1;
    let uc = uv2;

    let n = cross(sub(b, a), sub(c, a));
    const area2 = Math.hypot(n[0], n[1], n[2]);
    if (area2 < 1e-9) {
      return;
    }

    if (refCenter) {
      const cx = (a[0] + b[0] + c[0]) / 3 - refCenter[0];
      const cy = (a[1] + b[1] + c[1]) / 3 - refCenter[1];
      const cz = (a[2] + b[2] + c[2]) / 3 - refCenter[2];
      if (n[0] * cx + n[1] * cy + n[2] * cz < 0) {
        // Flip winding to guarantee CCW outward
        const tmpP = b;
        b = c;
        c = tmpP;
        const tmpUv = ub;
        ub = uc;
        uc = tmpUv;
        n = [-n[0], -n[1], -n[2]];
      }
    }

    const inv = 1 / area2;
    const nx = n[0] * inv;
    const ny = n[1] * inv;
    const nz = n[2] * inv;

    const base = positions.length / 3;
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    indices.push(base, base + 1, base + 2);
  }

  function pushQuad(p0, p1, p2, p3, uv0, uv1, uv2, uv3, refCenter = null) {
    pushTriangle(p0, p1, p2, uv0, uv1, uv2, refCenter);
    pushTriangle(p0, p2, p3, uv0, uv2, uv3, refCenter);
  }

  function build() {
    return {
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      uvs: new Float32Array(uvs),
      indices: new Uint16Array(indices),
    };
  }

  return { pushTriangle, pushQuad, build };
}

function planarUv(p, scale = 0.5) {
  return [clamp01(p[0] * scale + 0.5), clamp01(p[1] * scale + 0.5)];
}

/**
 * Crisp 8-fold brilliant-cut faceted gemstone (flat-shaded for razor-sharp specular glints)
 */
function buildGemGeometry() {
  const mesh = createFlatMeshBuilder();
  const origin = [0, 0, 0];
  const N = 8;
  const step = (Math.PI * 2) / N;

  const zTable = 0.52;
  const rTable = 0.56;
  const zGirdleUp = 0.09;
  const zGirdleLo = -0.05;
  const rGirdle = 1.0;
  const zPavMid = -0.46;
  const rPavMid = 0.48;
  const zCulet = -0.82;

  const tableCenter = [0, 0, zTable];
  const culet = [0, 0, zCulet];

  const tableRing = [];
  const girdleUp = [];
  const girdleLo = [];
  const pavMid = [];

  for (let i = 0; i < N; i++) {
    const a0 = i * step;
    const aHalf = (i + 0.5) * step;

    tableRing.push([Math.cos(a0) * rTable, Math.sin(a0) * rTable, zTable]);
    girdleUp.push([Math.cos(aHalf) * rGirdle, Math.sin(aHalf) * rGirdle, zGirdleUp]);
    girdleLo.push([Math.cos(aHalf) * rGirdle, Math.sin(aHalf) * rGirdle, zGirdleLo]);
    pavMid.push([Math.cos(a0) * rPavMid, Math.sin(a0) * rPavMid, zPavMid]);
  }

  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;

    // Octagonal table top face
    const t0 = tableRing[i];
    const t1 = tableRing[next];
    mesh.pushTriangle(tableCenter, t0, t1, [0.5, 0.5], planarUv(t0), planarUv(t1), origin);

    // Crown facets (alternating star & bezel facets)
    const gu0 = girdleUp[i];
    const gu1 = girdleUp[next];
    mesh.pushTriangle(t0, gu0, t1, planarUv(t0), planarUv(gu0), planarUv(t1), origin);
    mesh.pushTriangle(gu0, gu1, t1, planarUv(gu0), planarUv(gu1), planarUv(t1), origin);

    // Girdle faceted band
    const gl0 = girdleLo[i];
    const gl1 = girdleLo[next];
    mesh.pushQuad(
      gl0,
      gl1,
      gu1,
      gu0,
      planarUv(gl0),
      planarUv(gl1),
      planarUv(gu1),
      planarUv(gu0),
      origin
    );

    // Upper pavilion facets
    const pm0 = pavMid[i];
    const pm1 = pavMid[next];
    mesh.pushTriangle(gl0, pm1, gl1, planarUv(gl0), planarUv(pm1), planarUv(gl1), origin);
    mesh.pushTriangle(pm0, pm1, gl0, planarUv(pm0), planarUv(pm1), planarUv(gl0), origin);

    // Lower pavilion facets to culet
    mesh.pushTriangle(pm0, culet, pm1, planarUv(pm0), [0.5, 0.5], planarUv(pm1), origin);
  }

  return mesh.build();
}

/**
 * Smoothly tessellated translucent glass ovoid/sphere bead with exact analytical normals
 */
function buildBeadGeometry() {
  const latSegs = 16;
  const lonSegs = 24;
  const rx = 1.0;
  const ry = 1.0;
  const rz = 0.9;

  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= latSegs; i++) {
    const v = i / latSegs;
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let j = 0; j <= lonSegs; j++) {
      const u = j / lonSegs;
      const theta = u * Math.PI * 2;
      const cosTheta = Math.cos(theta);
      const sinTheta = Math.sin(theta);

      const sx = sinPhi * cosTheta;
      const sy = sinPhi * sinTheta;
      const sz = cosPhi;

      positions.push(sx * rx, sy * ry, sz * rz);

      // Analytical outward unit normal for ellipsoid (sx/rx, sy/ry, sz/rz)
      const n = normalize3([sx / rx, sy / ry, sz / rz]);
      normals.push(n[0], n[1], n[2]);

      uvs.push(u, 1 - v);
    }
  }

  const stride = lonSegs + 1;
  for (let i = 0; i < latSegs; i++) {
    for (let j = 0; j < lonSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;

      if (i !== 0) {
        // CCW outward: (a, c, b) -> (c - a) x (b - a) = (+dphi) x (+dtheta) = outward
        indices.push(a, c, b);
      }
      if (i !== latSegs - 1) {
        // CCW outward: (b, c, d) -> (c - b) x (d - b) = outward
        indices.push(b, c, d);
      }
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

/**
 * Faceted hexagonal glass rod/prism elongated along X with beveled glass ends
 */
function buildRodGeometry() {
  const mesh = createFlatMeshBuilder();
  const origin = [0, 0, 0];
  const N = 6;
  const step = (Math.PI * 2) / N;

  const xTip = 1.0;
  const xBody = 0.82;
  const rBody = 0.36;
  const rTip = 0.24;

  const negTipCenter = [-xTip, 0, 0];
  const posTipCenter = [xTip, 0, 0];

  const negTip = [];
  const negBody = [];
  const posBody = [];
  const posTip = [];

  for (let i = 0; i < N; i++) {
    const a = i * step + Math.PI / 6;
    const cy = Math.cos(a);
    const sz = Math.sin(a);

    negTip.push([-xTip, cy * rTip, sz * rTip]);
    negBody.push([-xBody, cy * rBody, sz * rBody]);
    posBody.push([xBody, cy * rBody, sz * rBody]);
    posTip.push([xTip, cy * rTip, sz * rTip]);
  }

  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;
    const v0 = i / N;
    const v1 = (i + 1) / N;

    // Main elongated hexagonal barrel facet
    mesh.pushQuad(
      negBody[i],
      posBody[i],
      posBody[next],
      negBody[next],
      [0.12, v0],
      [0.88, v0],
      [0.88, v1],
      [0.12, v1],
      origin
    );

    // +X beveled chamfer facet
    mesh.pushQuad(
      posBody[i],
      posTip[i],
      posTip[next],
      posBody[next],
      [0.88, v0],
      [1.0, v0],
      [1.0, v1],
      [0.88, v1],
      origin
    );

    // -X beveled chamfer facet
    mesh.pushQuad(
      negTip[i],
      negBody[i],
      negBody[next],
      negTip[next],
      [0.0, v0],
      [0.12, v0],
      [0.12, v1],
      [0.0, v1],
      origin
    );

    // +X flat hexagonal end cap
    mesh.pushTriangle(
      posTipCenter,
      posTip[i],
      posTip[next],
      [0.5, 0.5],
      [0.5 + (posTip[i][1] / rTip) * 0.45, 0.5 + (posTip[i][2] / rTip) * 0.45],
      [0.5 + (posTip[next][1] / rTip) * 0.45, 0.5 + (posTip[next][2] / rTip) * 0.45],
      origin
    );

    // -X flat hexagonal end cap
    mesh.pushTriangle(
      negTipCenter,
      negTip[next],
      negTip[i],
      [0.5, 0.5],
      [0.5 + (negTip[next][1] / rTip) * 0.45, 0.5 + (negTip[next][2] / rTip) * 0.45],
      [0.5 + (negTip[i][1] / rTip) * 0.45, 0.5 + (negTip[i][2] / rTip) * 0.45],
      origin
    );
  }

  return mesh.build();
}

/**
 * Gently curved thin botanical petal/leaf closed shell with smooth organic curvature
 */
function buildPetalGeometry() {
  const uSegs = 12;
  const vSegs = 8;
  const cols = vSegs + 1;
  const surfaceVertCount = (uSegs + 1) * cols;

  // Build top surface (0..surfaceVertCount-1) and bottom surface (surfaceVertCount..2*surfaceVertCount-1)
  const totalVerts = surfaceVertCount * 2;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = [];

  for (let iu = 0; iu <= uSegs; iu++) {
    const u = iu / uSegs;
    // Keep very slight non-zero width at endpoints to ensure clean finite tangents
    const sinU = Math.sin(Math.PI * u);
    const widthProfile =
      0.68 * Math.pow(Math.sin(Math.PI * Math.pow(clamp01(u), 0.78)), 0.85);
    const x = -0.95 + 1.9 * u;
    const archZ = 0.14 * sinU;

    for (let iv = 0; iv <= vSegs; iv++) {
      const v01 = iv / vSegs;
      const v = v01 * 2 - 1; // -1 .. +1
      const y = v * widthProfile;

      // Subtle transverse cup so the petal catches light organically
      const cupZ = -0.075 * v * v * sinU;
      const zCenter = archZ + cupZ;

      // Lens-shaped thickness tapering smoothly to 0 along petal edges
      const edgeTaper = Math.sqrt(Math.max(0, 1 - v * v));
      const halfThick = 0.042 * sinU * edgeTaper;

      const idxTop = iu * cols + iv;
      const idxBot = surfaceVertCount + idxTop;

      positions[idxTop * 3] = x;
      positions[idxTop * 3 + 1] = y;
      positions[idxTop * 3 + 2] = zCenter + halfThick;

      positions[idxBot * 3] = x;
      positions[idxBot * 3 + 1] = y;
      positions[idxBot * 3 + 2] = zCenter - halfThick;

      uvs[idxTop * 2] = u;
      uvs[idxTop * 2 + 1] = v01;
      uvs[idxBot * 2] = u;
      uvs[idxBot * 2 + 1] = v01;
    }
  }

  function addFaceAndAccumulate(i0, i1, i2, expectSignZ) {
    const ax = positions[i0 * 3];
    const ay = positions[i0 * 3 + 1];
    const az = positions[i0 * 3 + 2];
    const bx = positions[i1 * 3];
    const by = positions[i1 * 3 + 1];
    const bz = positions[i1 * 3 + 2];
    const cx = positions[i2 * 3];
    const cy = positions[i2 * 3 + 1];
    const cz = positions[i2 * 3 + 2];

    const e1x = bx - ax;
    const e1y = by - ay;
    const e1z = bz - az;
    const e2x = cx - ax;
    const e2y = cy - ay;
    const e2z = cz - az;

    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;

    const area2 = Math.hypot(nx, ny, nz);
    if (area2 < 1e-8) {
      return;
    }

    if (nz * expectSignZ < 0) {
      const tmp = i1;
      i1 = i2;
      i2 = tmp;
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    indices.push(i0, i1, i2);

    // Area-weighted smooth normal accumulation
    normals[i0 * 3] += nx;
    normals[i0 * 3 + 1] += ny;
    normals[i0 * 3 + 2] += nz;
    normals[i1 * 3] += nx;
    normals[i1 * 3 + 1] += ny;
    normals[i1 * 3 + 2] += nz;
    normals[i2 * 3] += nx;
    normals[i2 * 3 + 1] += ny;
    normals[i2 * 3 + 2] += nz;
  }

  for (let iu = 0; iu < uSegs; iu++) {
    for (let iv = 0; iv < vSegs; iv++) {
      const t00 = iu * cols + iv;
      const t10 = (iu + 1) * cols + iv;
      const t01 = t00 + 1;
      const t11 = t10 + 1;

      // Top surface (+Z outward): (+du) x (+dv) = +Z
      addFaceAndAccumulate(t00, t10, t11, +1);
      addFaceAndAccumulate(t00, t11, t01, +1);

      // Bottom surface (-Z outward): reversed winding
      const b00 = surfaceVertCount + t00;
      const b10 = surfaceVertCount + t10;
      const b01 = surfaceVertCount + t01;
      const b11 = surfaceVertCount + t11;
      addFaceAndAccumulate(b00, b11, b10, -1);
      addFaceAndAccumulate(b00, b01, b11, -1);
    }
  }

  // Normalize accumulated vertex normals with safe fallbacks for tip/base vertices
  for (let i = 0; i < totalVerts; i++) {
    const nx = normals[i * 3];
    const ny = normals[i * 3 + 1];
    const nz = normals[i * 3 + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-8) {
      normals[i * 3] = nx / len;
      normals[i * 3 + 1] = ny / len;
      normals[i * 3 + 2] = nz / len;
    } else {
      normals[i * 3] = 0;
      normals[i * 3 + 1] = 0;
      normals[i * 3 + 2] = i < surfaceVertCount ? 1 : -1;
    }
  }

  return {
    positions,
    normals,
    uvs,
    indices: new Uint16Array(indices),
  };
}

/**
 * Thin beveled hexagonal glass chip with flat top & bottom faces carrying clean [0..1] UVs
 * ideal for displaying cropped uploaded photos as tumbling stained-glass shards.
 */
function buildChipGeometry() {
  const mesh = createFlatMeshBuilder();
  const origin = [0, 0, 0];

  // Subtle hand-cut convex hexagonal contour
  const angles = [0.06, 1.04, 2.10, 3.13, 4.19, 5.21];
  const radii = [0.98, 0.92, 1.0, 0.94, 0.96, 0.91];
  const N = angles.length;

  const zFace = 0.11;
  const zBevel = 0.048;
  const faceInset = 0.86;
  const uvSpan = faceInset * 1.0; // max radius on flat face <= 0.86

  const topCenter = [0, 0, zFace];
  const botCenter = [0, 0, -zFace];

  const topFace = [];
  const topRim = [];
  const botRim = [];
  const botFace = [];

  for (let i = 0; i < N; i++) {
    const c = Math.cos(angles[i]);
    const s = Math.sin(angles[i]);
    const rOuter = radii[i];
    const rInner = rOuter * faceInset;

    topFace.push([c * rInner, s * rInner, zFace]);
    topRim.push([c * rOuter, s * rOuter, zBevel]);
    botRim.push([c * rOuter, s * rOuter, -zBevel]);
    botFace.push([c * rInner, s * rInner, -zFace]);
  }

  function topUv(p) {
    return [
      clamp01(p[0] / (2 * uvSpan) + 0.5),
      clamp01(p[1] / (2 * uvSpan) + 0.5),
    ];
  }

  function botUv(p) {
    // Mirror U on the back face so flipping the glass chip displays the photo cleanly
    return [
      clamp01(0.5 - p[0] / (2 * uvSpan)),
      clamp01(p[1] / (2 * uvSpan) + 0.5),
    ];
  }

  function bevelUv(p) {
    return [
      clamp01(p[0] * 0.5 + 0.5),
      clamp01(p[1] * 0.5 + 0.5),
    ];
  }

  for (let i = 0; i < N; i++) {
    const next = (i + 1) % N;

    // Flat top face (+Z normal) with clean [0..1] UVs
    mesh.pushTriangle(
      topCenter,
      topFace[i],
      topFace[next],
      [0.5, 0.5],
      topUv(topFace[i]),
      topUv(topFace[next]),
      origin
    );

    // Flat bottom face (-Z normal) with clean [0..1] UVs
    mesh.pushTriangle(
      botCenter,
      botFace[next],
      botFace[i],
      [0.5, 0.5],
      botUv(botFace[next]),
      botUv(botFace[i]),
      origin
    );

    // Upper 45-degree beveled glass facet
    mesh.pushQuad(
      topFace[i],
      topRim[i],
      topRim[next],
      topFace[next],
      topUv(topFace[i]),
      bevelUv(topRim[i]),
      bevelUv(topRim[next]),
      topUv(topFace[next]),
      origin
    );

    // Vertical outer glass edge band
    mesh.pushQuad(
      topRim[i],
      botRim[i],
      botRim[next],
      topRim[next],
      bevelUv(topRim[i]),
      bevelUv(botRim[i]),
      bevelUv(botRim[next]),
      bevelUv(topRim[next]),
      origin
    );

    // Lower 45-degree beveled glass facet
    mesh.pushQuad(
      botRim[i],
      botFace[i],
      botFace[next],
      botRim[next],
      bevelUv(botRim[i]),
      botUv(botFace[i]),
      botUv(botFace[next]),
      bevelUv(botRim[next]),
      origin
    );
  }

  return mesh.build();
}

/**
 * Fullscreen clip-space 2-triangle quad (2D clip positions [-1..1], UVs [0..1])
 */
function buildFullscreenQuad() {
  return {
    positions: new Float32Array([
      -1, -1,
       1, -1,
       1,  1,
      -1,  1,
    ]),
    uvs: new Float32Array([
      0, 0,
      1, 0,
      1, 1,
      0, 1,
    ]),
    indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
  };
}

export function buildAllGeometries() {
  return {
    gem: buildGemGeometry(),
    bead: buildBeadGeometry(),
    rod: buildRodGeometry(),
    petal: buildPetalGeometry(),
    chip: buildChipGeometry(),
    quad: buildFullscreenQuad(),
  };
}
