// GLSL ES 3.00 shaders for Pass 1: Object cell backlight, 3D optical glass beads, and oil glitter

export const BACKLIGHT_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 2) in vec2 aUv;

out vec2 vUv;

void main() {
  vUv = aUv;
  gl_Position = vec4(aUv * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const BACKLIGHT_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;

uniform vec3 uBackdropColor;
uniform vec3 uLightColor;
uniform float uLightBrightness;
uniform float uTime;

// Optional cell background image blend
uniform float uHasBgImage;
uniform sampler2D uBgTex;
uniform float uBgBlend;
uniform float uBgAngle;
uniform float uBgAspect;

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r2 = dot(p, p);

  // Acid-etched frosted opal diffuser micro-grain
  float grainFine = valueNoise(vUv * 180.0);
  float grainMed = valueNoise(vUv * 42.0 + vec2(uTime * 0.015, -uTime * 0.01));
  float frosted = (grainFine * 0.65 + grainMed * 0.35) - 0.5;

  // Soft directional window illumination across the translucent cell diffuser
  vec2 lightOrigin = vec2(-0.22, 0.28);
  float hotspot = exp(-dot(p - lightOrigin, p - lightOrigin) * 1.15);
  float radial = 1.0 - smoothstep(0.0, 1.35, r2 * 0.72);
  float lightField = 0.52 + 0.34 * radial + 0.28 * hotspot + frosted * 0.06;

  // Subtle warm/cool opal scattering tint
  vec3 warmShift = mix(uLightColor, vec3(1.0, 0.94, 0.86), 0.15);
  vec3 diffuser =
    uBackdropColor * (0.62 + 0.58 * lightField) +
    warmShift * (0.042 + 0.075 * hotspot + 0.032 * radial + frosted * 0.018) * uLightBrightness;

  vec3 col = diffuser;

  // Optional custom background image rotated & aspect-cover mapped onto the circular cell
  if (uHasBgImage > 0.5) {
    float c = cos(uBgAngle);
    float s = sin(uBgAngle);
    vec2 pRot = mat2(c, -s, s, c) * p;

    // Gentle zoom (0.86) so cover UV never hits clamp borders even near corners
    vec2 scaled = pRot * 0.86;
    if (uBgAspect >= 1.0) {
      scaled.x /= uBgAspect;
    } else {
      scaled.y *= uBgAspect;
    }
    vec2 imgUv = clamp(scaled * 0.5 + 0.5, 0.002, 0.998);
    vec3 imgSample = texture(uBgTex, imgUv).rgb;

    // Diffuse the image softly through the frosted backlight
    vec3 imgLit = imgSample * mix(vec3(1.0), uLightColor, 0.42) *
      (0.68 + 0.44 * lightField) * uLightBrightness;
    imgLit += frosted * 0.025 * uLightColor;

    col = mix(col, imgLit, clamp(uBgBlend, 0.0, 1.0));
  }

  fragColor = vec4(max(col, vec3(0.0)), 1.0);
}
`;

export const BEAD_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 uProjection;
uniform mat4 uModel;

out vec3 vNormal;
out vec3 vWorldPos;
out vec2 vUv;

void main() {
  vec4 worldPos = uModel * vec4(aPosition, 1.0);
  vWorldPos = worldPos.xyz;
  mat3 normalMatrix = transpose(inverse(mat3(uModel)));
  vNormal = normalize(normalMatrix * aNormal);
  vUv = aUv;
  gl_Position = uProjection * worldPos;
}
`;

export const BEAD_FRAG = `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vWorldPos;
in vec2 vUv;

uniform vec3 uColor;
uniform float uOpacity;
uniform float uRoughness;
uniform float uIor;
uniform float uIridescence;
uniform vec3 uLightColor;
uniform float uLightBrightness;
uniform float uTime;

// Optional photo chip texture & atlas rect [u0, v0, u1, v1]
uniform float uIsPhotoChip;
uniform vec4 uUvRect;
uniform sampler2D uPhotoTex;

// 0.0 = internal back-face pass, 1.0 = front-face pass
uniform float uPassFace;

out vec4 fragColor;

vec3 thinFilmIridescence(float phase) {
  return 0.5 + 0.5 * cos(6.2831853 * (phase + vec3(0.0, 0.33, 0.67)));
}

void main() {
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) {
    N = -N;
  }
  vec3 V = vec3(0.0, 0.0, 1.0);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);

  // Schlick Fresnel derived from physical index of refraction
  float r0 = (uIor - 1.0) / (uIor + 1.0);
  float f0 = clamp(r0 * r0, 0.02, 0.25);
  float fresnel = f0 + (1.0 - f0) * pow(1.0 - NdotV, 5.0);

  // Multi-light directions (key window, rim bounce, overhead glint)
  vec3 L1 = normalize(vec3(-0.42, 0.58, 0.70));
  vec3 L2 = normalize(vec3(0.64, -0.36, 0.68));
  vec3 L3 = normalize(vec3(0.24, 0.72, 0.65));

  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);
  vec3 H3 = normalize(L3 + V);

  float rough = clamp(uRoughness, 0.04, 0.85);
  float sharpExp = mix(210.0, 20.0, rough);
  float broadExp = mix(36.0, 7.0, rough);

  float spec1 = pow(max(dot(N, H1), 0.0), sharpExp) * 1.15 +
                pow(max(dot(N, H1), 0.0), broadExp) * 0.24;
  float spec2 = pow(max(dot(N, H2), 0.0), sharpExp * 0.75) * 0.52;
  float spec3 = pow(max(dot(N, H3), 0.0), sharpExp * 1.35) * 0.48;

  // Angle-dependent dichroic thin-film interference
  float filmPhase =
    (1.0 - NdotV) * 1.45 +
    dot(N, vec3(0.45, 0.62, 0.25)) * 0.32 +
    (vWorldPos.x * 0.22 - vWorldPos.y * 0.18) +
    uTime * 0.03;
  vec3 iridColor = thinFilmIridescence(filmPhase);
  float iridFactor = clamp(uIridescence, 0.0, 1.5) * (0.24 + 0.76 * pow(1.0 - NdotV, 1.35));

  // Internal back-face pass: adds depth and total internal reflection sparkle
  if (uPassFace < 0.5) {
    if (uIsPhotoChip > 0.5) {
      vec2 chipUv = mix(uUvRect.xy, uUvRect.zw, clamp(vUv, 0.0, 1.0));
      vec3 backPhoto = texture(uPhotoTex, chipUv).rgb * uLightColor * uLightBrightness * 0.55;
      fragColor = vec4(backPhoto, clamp(uOpacity * 0.24, 0.05, 0.32));
      return;
    }

    vec3 absorb = (1.0 - clamp(uColor, 0.03, 0.99)) * 2.4;
    vec3 internalCol = exp(-absorb * 1.05) * uLightColor * uLightBrightness;
    float tirSparkle = pow(max(dot(N, H2), 0.0), sharpExp * 0.6) * 0.65;
    internalCol += (uColor * 0.5 + iridColor * iridFactor * 0.45) * tirSparkle * uLightBrightness;
    float backAlpha = clamp(uOpacity * 0.36 * (0.65 + 0.55 * (1.0 - NdotV)), 0.08, 0.52);
    fragColor = vec4(internalCol, backAlpha);
    return;
  }

  // Photo chip mode: printed glass cabochon/tile with beveled Fresnel sheen
  if (uIsPhotoChip > 0.5) {
    vec2 chipUv = mix(uUvRect.xy, uUvRect.zw, clamp(vUv, 0.0, 1.0));
    vec3 texCol = texture(uPhotoTex, chipUv).rgb;

    float rim = pow(1.0 - NdotV, 2.4);
    vec3 litPhoto = texCol * mix(vec3(1.0), uLightColor, 0.34) *
      (0.84 + 0.26 * NdotV) * uLightBrightness;

    vec3 specSheen = uLightColor * uLightBrightness * (spec1 * 0.9 + spec2 * 0.4 + spec3 * 0.35) *
      (0.45 + 0.85 * fresnel);
    vec3 bevelGlow = mix(uLightColor, iridColor, clamp(uIridescence * 0.55, 0.0, 0.6)) *
      (fresnel * 0.55 + rim * 0.22) * uLightBrightness;

    vec3 outCol = litPhoto + specSheen + bevelGlow;
    float outAlpha = clamp(mix(0.84, 0.97, fresnel) * max(uOpacity, 0.78), 0.68, 0.98);
    fragColor = vec4(outCol, outAlpha);
    return;
  }

  // Physically-inspired Beer-Lambert core transmission & saturated jewel shading
  vec3 clampedCol = clamp(uColor, 0.02, 0.99);
  vec3 absorbCoeff = (1.0 - clampedCol) * 2.15;
  float opticalThickness = mix(0.36, 1.12, NdotV);
  vec3 transmitted = exp(-absorbCoeff * opticalThickness) *
    mix(vec3(1.0), uLightColor, 0.68) * uLightBrightness;

  // Rich stained-glass chroma blended with Beer-Lambert transmission
  vec3 jewelCore = mix(clampedCol * uLightColor * uLightBrightness * 1.18, transmitted, 0.62);

  // Subtle internal caustic brightening near curved/beveled edges
  float rimFactor = pow(1.0 - NdotV, 2.1);
  float causticBand = pow(clamp(1.0 - abs(NdotV - 0.38) * 2.5, 0.0, 1.0), 2.2);
  vec3 causticGlow = (clampedCol * 0.75 + vec3(0.28)) * causticBand * uLightColor * uLightBrightness * 0.68;

  // Backlight glow through glass center + edge internal reflection
  float diffuseKey = max(dot(N, L1), 0.0) * 0.32 + max(dot(N, L2), 0.0) * 0.16;
  float backlightGlow = pow(NdotV, 1.55) * 0.42 + rimFactor * 0.36;

  // Dichroic thin-film reflection tint
  vec3 specTint = mix(uLightColor, mix(uLightColor, iridColor, 0.65), clamp(iridFactor, 0.0, 0.85));
  vec3 specular = specTint * uLightBrightness *
    (spec1 * 1.25 + spec2 * 0.55 + spec3 * 0.48) * (0.42 + 0.95 * fresnel);

  vec3 fresnelRim = mix(uLightColor, iridColor, clamp(uIridescence * 0.8, 0.0, 0.9)) *
    fresnel * uLightBrightness * 0.78;
  vec3 iridSheen = iridColor * iridFactor * (0.28 + 0.45 * causticBand) * uLightBrightness;

  vec3 finalCol =
    jewelCore * (0.72 + diffuseKey + backlightGlow) +
    causticGlow +
    iridSheen +
    fresnelRim +
    specular;

  float specEnergy = clamp((spec1 + spec2 + spec3) * 0.26, 0.0, 0.42);
  float alpha = clamp(uOpacity * mix(0.64, 1.0, fresnel) + specEnergy, 0.16, 0.98);

  fragColor = vec4(finalCol, alpha);
}
`;

export const GLITTER_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aData; // x: size, y: phase, z: isBubble (0 or 1)

uniform mat4 uProjection;
uniform float uTime;
uniform float uPointScale;
uniform float uOilAmount;

out float vPhase;
out float vIsBubble;
out float vTwinkle;

void main() {
  vPhase = aData.y;
  vIsBubble = aData.z;

  float tw = clamp(0.5 + 0.5 * sin(uTime * 3.1 + aData.y + aPosition.x * 4.0), 0.0, 1.0);
  vTwinkle = pow(tw, 1.6);

  gl_Position = uProjection * vec4(aPosition, 1.0);
  float sizeScale = vIsBubble > 0.5 ? 1.35 : (0.78 + 0.55 * vTwinkle);
  gl_PointSize = clamp(aData.x * uPointScale * sizeScale * step(0.001, uOilAmount), 0.0, 44.0);
}
`;

export const GLITTER_FRAG = `#version 300 es
precision highp float;

in float vPhase;
in float vIsBubble;
in float vTwinkle;

uniform float uTime;
uniform float uOilAmount;
uniform vec3 uGlitterColor;
uniform vec3 uLightColor;
uniform float uLightBrightness;

out vec4 fragColor;

void main() {
  if (uOilAmount <= 0.001) discard;

  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;

  if (vIsBubble > 0.5) {
    // Translucent oil micro-bubble: delicate glassy rim + offset specular dot
    float rim = smoothstep(0.56, 0.86, r) * (1.0 - smoothstep(0.86, 1.0, r));
    float specDot = exp(-dot(p - vec2(-0.30, -0.30), p - vec2(-0.30, -0.30)) * 22.0);
    float innerGlow = (1.0 - r * r) * 0.14;
    vec3 col = mix(uLightColor, vec3(0.92, 0.97, 1.0), 0.4) * uLightBrightness;
    float alpha = (rim * 0.52 + specDot * 0.75 + innerGlow) * uOilAmount * 0.65;
    fragColor = vec4(col, alpha);
    return;
  }

  // Twinkling metallic/dichroic oil glitter fleck with soft cross diffraction
  float ang = vPhase + uTime * 0.45;
  float c = cos(ang);
  float s = sin(ang);
  vec2 q = mat2(c, -s, s, c) * p;

  float core = exp(-r * r * 7.5);
  float crossA = exp(-abs(q.x) * 10.0 - abs(q.y) * 2.4) * exp(-r * 1.8);
  float crossB = exp(-abs(q.y) * 10.0 - abs(q.x) * 2.4) * exp(-r * 1.8);
  float shape = clamp(core + (crossA + crossB) * 0.52, 0.0, 1.5);

  vec3 col = mix(uGlitterColor, uLightColor, 0.35) * uLightBrightness * (0.75 + 1.15 * vTwinkle);
  float alpha = shape * (0.28 + 0.72 * vTwinkle) * uOilAmount * 0.88;
  fragColor = vec4(col, alpha);
}
`;
