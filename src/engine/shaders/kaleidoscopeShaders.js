// GLSL ES 3.00 shaders for Pass 2 (2-mirror & 3-mirror Coxeter kaleidoscope optics)
// and Pass 3 (soft-knee bloom extraction, separable 9-tap Gaussian blur, ACES composite)

export const QUAD_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 2) in vec2 aUv;

out vec2 vUv;

void main() {
  vUv = aUv;
  gl_Position = vec4(aUv * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const KALEIDOSCOPE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uCellTex;
uniform int uMirrorSystem;      // 0 = 2-mirror V-system, 1 = 3-mirror Coxeter triangle
uniform float uMirrorPoints;    // 3, 4, 5, 6, 8, 10 (for 2-mirror)
uniform int uTriangleType;      // 0 = 60-60-60, 1 = 45-45-90, 2 = 30-60-90 (for 3-mirror)
uniform float uReflectance;     // 0.86 .. 0.99
uniform float uBarrelDepth;     // 0.0 .. 0.65
uniform float uSeamVisibility;  // 0.0 .. 1.0
uniform float uMirrorTint;      // 0.0 .. 1.0
uniform float uBarrelAngle;     // radians
uniform float uTime;
uniform vec2 uResolution;

out vec4 fragColor;

const float PI = 3.14159265359;
const float EYEPIECE_RADIUS = 0.94;

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

void main() {
  // Aspect-corrected normalized coordinates where length(p) == 1.0 is the eyepiece rim
  float minDim = max(min(uResolution.x, uResolution.y), 1.0);
  vec2 pEye = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim * EYEPIECE_RADIUS);
  float rOrig = length(pEye);

  // Subtle barrel perspective distortion simulating peering down a 3D mirrored cylinder
  float rDist = rOrig * (1.0 + uBarrelDepth * rOrig * rOrig * 0.45);
  vec2 q = (rOrig > 1e-6) ? pEye * (rDist / rOrig) : vec2(0.0);

  // Rotate optical barrel frame with user/auto rotation
  vec2 qRot = rot2(-uBarrelAngle) * q;

  vec2 cellUv = vec2(0.5);
  int bounces = 0;
  float minSeamDist = 1.0;
  float velvetMask = 1.0;
  float velvetFalloff = 0.0;

  if (uMirrorSystem == 0) {
    // 2-Mirror V-system: exact dihedral polar folding with seamless bounce parity
    float points = max(uMirrorPoints, 3.0);
    float sectorAngle = PI / points;
    float theta = atan(qRot.y, qRot.x);

    // Center sector 0 on [-0.5*sectorAngle, +0.5*sectorAngle] so ±PI seam has matching bounce count
    float k = floor((theta + 0.5 * sectorAngle) / sectorAngle);
    float localTheta = theta - k * sectorAngle;
    if (mod(abs(k), 2.0) > 0.5) {
      localTheta = -localTheta;
    }

    bounces = int(abs(k) + 0.5);

    // Perpendicular Euclidean distance to the nearest V-mirror plane
    float dTheta = max(0.0, 0.5 * sectorAngle - abs(localTheta));
    minSeamDist = rDist * sin(dTheta);

    // 3rd non-reflective matte black velvet wall framing the floating circular mandala
    float chamberEdge = 0.80;
    float edgeFw = max(fwidth(rDist) * 1.5, 0.004);
    velvetMask = 1.0 - smoothstep(chamberEdge - edgeFw, chamberEdge + edgeFw, rDist);
    velvetFalloff = max(0.0, rDist - chamberEdge);

    // Map folded wedge into the vibrant core/lower-center area of uCellTex
    float rn = rDist / chamberEdge;
    float rnClamped = (rn <= 1.0) ? rn : max(0.0, 1.0 - (rn - 1.0) * 0.65);
    vec2 folded = vec2(cos(localTheta), sin(localTheta)) * rnClamped;
    cellUv = vec2(0.5 + folded.y * 0.66, 0.17 + folded.x * 0.66);
  } else {
    // 3-Mirror system: exact iterative half-plane reflection for Coxeter Euclidean triangles
    vec2 n0, n1, n2;
    float d0, d1, d2;
    vec2 triCenter;
    float circumR;

    if (uTriangleType == 0) {
      // 60-60-60 equilateral triangle centered at origin (incenter == centroid)
      float rIn = 0.21;
      n0 = vec2(0.0, 1.0);
      n1 = vec2(-0.86602540, -0.5);
      n2 = vec2(0.86602540, -0.5);
      d0 = rIn;
      d1 = rIn;
      d2 = rIn;
      triCenter = vec2(0.0);
      circumR = 2.0 * rIn;
    } else if (uTriangleType == 1) {
      // 45-45-90 right isosceles triangle (incenter at origin)
      float rIn = 0.175;
      n0 = vec2(-1.0, 0.0);
      n1 = vec2(0.0, -1.0);
      n2 = vec2(0.70710678, 0.70710678);
      d0 = rIn;
      d1 = rIn;
      d2 = rIn;
      triCenter = vec2(0.70710678 * rIn, 0.70710678 * rIn);
      circumR = 2.41421356 * rIn;
    } else {
      // 30-60-90 right triangle (incenter at origin)
      float rIn = 0.155;
      n0 = vec2(-1.0, 0.0);
      n1 = vec2(0.0, -1.0);
      n2 = vec2(0.5, 0.86602540);
      d0 = rIn;
      d1 = rIn;
      d2 = rIn;
      triCenter = vec2(1.36602540 * rIn, 0.36602540 * rIn);
      circumR = 2.73205081 * rIn;
    }

    vec2 p = qRot;
    for (int iter = 0; iter < 32; iter++) {
      bool reflected = false;
      float s0 = dot(p, n0) - d0;
      if (s0 > 0.0) {
        p -= 2.0 * s0 * n0;
        bounces++;
        reflected = true;
      }
      float s1 = dot(p, n1) - d1;
      if (s1 > 0.0) {
        p -= 2.0 * s1 * n1;
        bounces++;
        reflected = true;
      }
      float s2 = dot(p, n2) - d2;
      if (s2 > 0.0) {
        p -= 2.0 * s2 * n2;
        bounces++;
        reflected = true;
      }
      if (!reflected) break;
    }

    // Distance to nearest mirror wall is preserved under isometric reflections
    float dist0 = d0 - dot(p, n0);
    float dist1 = d1 - dot(p, n1);
    float dist2 = d2 - dot(p, n2);
    minSeamDist = max(0.0, min(dist0, min(dist1, dist2)));

    // Map fundamental triangle richly inside the active illuminated region of the circular cell
    cellUv = vec2(0.5, 0.47) + (p - triCenter) * (0.40 / circumR);
  }

  cellUv = clamp(cellUv, vec2(0.08), vec2(0.92));
  vec3 cellSample = texture(uCellTex, cellUv).rgb;

  // Physical mirror reflectance loss & soda-lime mirror glass green tint per bounce
  float fBounces = float(bounces);
  float atten = pow(clamp(uReflectance, 0.70, 0.999), fBounces);
  vec3 tint = mix(
    vec3(1.0),
    pow(vec3(0.975, 0.998, 0.986), vec3(fBounces)),
    clamp(uMirrorTint, 0.0, 1.0)
  );

  // Subtle anti-aliased dark mirror join hairline
  float seamVis = clamp(uSeamVisibility, 0.0, 1.0);
  float seamFw = max(fwidth(minSeamDist), 0.0012);
  float seamWidth = mix(0.0006, 0.0038, seamVis);
  float seamMask = smoothstep(0.0, seamWidth + seamFw * 1.35, minSeamDist);
  float seamFactor = mix(1.0, mix(0.30, 1.0, seamMask), seamVis);

  // Optical depth darkening toward outer barrel perimeter
  float tubeFalloff = 1.0 - smoothstep(0.52, 1.15, rOrig) * 0.22;

  vec3 col = cellSample * atten * tint * seamFactor * tubeFalloff;

  // Apply matte black velvet wall & subtle secondary tube glow in 2-mirror mode
  if (uMirrorSystem == 0) {
    float velvetNoise = (hash21(gl_FragCoord.xy * 0.5) - 0.5) * 0.005;
    vec3 velvetBase = vec3(0.011, 0.012, 0.017) + velvetNoise;
    vec3 tubeGlow = cellSample * atten * tint * 0.058 * exp(-velvetFalloff * 6.8);
    col = mix(velvetBase + tubeGlow, col, velvetMask);
  }

  // Keep exterior cleanly dark before bloom extraction so no exterior bleed occurs
  float outerClip = 1.0 - smoothstep(0.995, 1.03, rOrig);
  col *= outerClip;

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

export const BLOOM_EXTRACT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uSceneTex;
uniform float uThreshold;
uniform float uKnee;

out vec4 fragColor;

void main() {
  vec3 col = texture(uSceneTex, vUv).rgb;
  float brightness = max(col.r, max(col.g, col.b));

  // Soft-knee bright pass for smooth specular & backlit glass halos
  float knee = max(uKnee, 0.001);
  float soft = clamp(brightness - uThreshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee + 1e-5);
  float contrib = max(soft, brightness - uThreshold) / max(brightness, 1e-5);

  fragColor = vec4(col * clamp(contrib, 0.0, 4.0), 1.0);
}
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uTex;
uniform vec2 uDirection; // (texelX * stride, 0) or (0, texelY * stride)

out vec4 fragColor;

void main() {
  // 9-tap separable Gaussian blur
  vec3 sum = texture(uTex, vUv).rgb * 0.2270270;
  sum += texture(uTex, vUv + uDirection * 1.0).rgb * 0.1945946;
  sum += texture(uTex, vUv - uDirection * 1.0).rgb * 0.1945946;
  sum += texture(uTex, vUv + uDirection * 2.0).rgb * 0.1216216;
  sum += texture(uTex, vUv - uDirection * 2.0).rgb * 0.1216216;
  sum += texture(uTex, vUv + uDirection * 3.0).rgb * 0.0540541;
  sum += texture(uTex, vUv - uDirection * 3.0).rgb * 0.0540541;
  sum += texture(uTex, vUv + uDirection * 4.0).rgb * 0.0162162;
  sum += texture(uTex, vUv - uDirection * 4.0).rgb * 0.0162162;

  fragColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform float uBloomIntensity;
uniform vec2 uResolution;
uniform float uTime;

out vec4 fragColor;

const float EYEPIECE_RADIUS = 0.94;
const vec3 OBSIDIAN_BG = vec3(0.0196078, 0.0235294, 0.0313725); // #050608

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

// High-frequency interleaved gradient noise dither to eliminate 8-bit banding
float ignDither(vec2 pixelCoord) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(pixelCoord, magic.xy))) - 0.5;
}

void main() {
  float minDim = max(min(uResolution.x, uResolution.y), 1.0);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / (0.5 * minDim);
  float r = length(p);
  float rn = r / EYEPIECE_RADIUS;

  // Subtle radial chromatic aberration near the outer eyepiece lens rim
  vec2 dir = (r > 1e-5) ? (p / r) : vec2(0.0);
  vec2 uvPerUnit = (0.5 * minDim) / max(uResolution, vec2(1.0));
  float caAmount = 0.0045 * smoothstep(0.32, 1.02, rn) * rn;
  vec2 caOffset = dir * caAmount * uvPerUnit;

  vec3 sceneCol;
  sceneCol.r = texture(uSceneTex, clamp(vUv + caOffset, 0.0, 1.0)).r;
  sceneCol.g = texture(uSceneTex, vUv).g;
  sceneCol.b = texture(uSceneTex, clamp(vUv - caOffset, 0.0, 1.0)).b;

  vec3 bloomCol = texture(uBloomTex, vUv).rgb * max(uBloomIntensity, 0.0);
  vec3 hdr = sceneCol + bloomCol;

  // Realistic eyepiece optical barrel shadow vignette
  float vignette = 1.0 - smoothstep(0.72, 1.02, rn) * 0.42;
  hdr *= vignette;

  // ACES Filmic tone mapping with gentle optical exposure
  vec3 mapped = acesToneMap(hdr * 1.06);

  // Subtle machined dark eyepiece inner bevel ring glint
  float rimDelta = (rn - 1.003) * 58.0;
  float rimGlow = exp(-(rimDelta * rimDelta));
  float rimDirectional = 0.45 + 0.55 * clamp(dot(dir, normalize(vec2(-0.55, 0.83))), -0.4, 1.0);
  vec3 bezelRing = vec3(0.11, 0.12, 0.15) * rimGlow * rimDirectional;

  // Smooth circular eyepiece mask transitioning to deep obsidian exterior
  float aa = max(fwidth(rn), 0.0025);
  float eyepieceMask = 1.0 - smoothstep(1.0 - aa * 1.4, 1.0 + aa * 1.4, rn);

  // Faint optical halo just outside the eyepiece rim from bright bloom
  vec3 exterior = OBSIDIAN_BG + bloomCol * 0.08 * exp(-max(rn - 1.0, 0.0) * 14.0);
  vec3 finalCol = mix(exterior, mapped, eyepieceMask) + bezelRing;

  // High-frequency dither (±0.75/255) for silky dark gradients
  finalCol += ignDither(gl_FragCoord.xy + fract(uTime) * 0.0) * (1.2 / 255.0);

  fragColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
}
`;
