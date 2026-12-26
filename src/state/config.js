// Shared configuration, mirror definitions, curated themes, and reactive store

export const MIRROR_TWO_POINTS = [3, 4, 5, 6, 8, 10];

export const MIRROR_THREE_TYPES = [
  { id: 'equilateral', label: '正三角形', detail: '60° / 60° / 60°', shaderId: 0 },
  { id: 'isosceles', label: '直角二等辺', detail: '45° / 45° / 90°', shaderId: 1 },
  { id: 'right3060', label: '30-60-90°', detail: '30° / 60° / 90°', shaderId: 2 },
];

export const THEME_PRESETS = [
  {
    id: 'stained-glass',
    name: 'ステンドグラス',
    subtitle: 'Stained Glass',
    description: 'コバルトとルビー、琥珀の透過ガラスが織りなす教会窓の輝き',
    palette: ['#1b4de4', '#e0244a', '#f59e0b', '#0fa968', '#38bdf8'],
    backdropColor: '#12151f',
    cellMode: 'dry',
    mirrorSystem: '3-mirror',
    mirrorPoints: 6,
    triangleType: 'equilateral',
    beadCount: 68,
    lightBrightness: 1.18,
    lightKelvin: 5400,
    bloomIntensity: 0.42,
    reflectance: 0.955,
    iridescence: 0.55,
    glitterColor: '#ffe7b3',
    shapeWeights: { gem: 0.34, rod: 0.32, bead: 0.18, petal: 0.16 },
  },
  {
    id: 'jewel-box',
    name: '宝石箱',
    subtitle: 'Jewel Box',
    description: '多面体カットの宝石と金箔ラメがとろりと沈む王道の曼荼羅',
    palette: ['#059669', '#d97706', '#2563eb', '#e11d48', '#fbbf24'],
    backdropColor: '#0e0c10',
    cellMode: 'oil',
    mirrorSystem: '2-mirror',
    mirrorPoints: 6,
    triangleType: 'equilateral',
    beadCount: 72,
    lightBrightness: 1.25,
    lightKelvin: 4800,
    bloomIntensity: 0.52,
    reflectance: 0.96,
    iridescence: 0.72,
    glitterColor: '#ffd97d',
    shapeWeights: { gem: 0.54, bead: 0.24, rod: 0.14, petal: 0.08 },
  },
  {
    id: 'deep-sea',
    name: '深海',
    subtitle: 'Deep Sea',
    description: 'アクアと翡翠、真珠の泡が静かに漂う透明な海底の万華鏡',
    palette: ['#0284c7', '#14b8a6', '#06b6d4', '#1d4ed8', '#bae6fd'],
    backdropColor: '#06131c',
    cellMode: 'oil',
    mirrorSystem: '3-mirror',
    mirrorPoints: 8,
    triangleType: 'right3060',
    beadCount: 64,
    lightBrightness: 1.12,
    lightKelvin: 7800,
    bloomIntensity: 0.46,
    reflectance: 0.95,
    iridescence: 0.62,
    glitterColor: '#c7f9ff',
    shapeWeights: { bead: 0.46, petal: 0.24, gem: 0.18, rod: 0.12 },
  },
  {
    id: 'botanical',
    name: '花と押し花',
    subtitle: 'Botanical',
    description: '桜・翡翠・山吹の半透明な花びらと柔らかな午後の陽光',
    palette: ['#f472b6', '#fb7185', '#34d399', '#fcd34d', '#fde68a'],
    backdropColor: '#1a1416',
    cellMode: 'oil',
    mirrorSystem: '2-mirror',
    mirrorPoints: 8,
    triangleType: 'equilateral',
    beadCount: 66,
    lightBrightness: 1.22,
    lightKelvin: 4300,
    bloomIntensity: 0.44,
    reflectance: 0.95,
    iridescence: 0.35,
    glitterColor: '#fff0d4',
    shapeWeights: { petal: 0.58, bead: 0.22, gem: 0.12, rod: 0.08 },
  },
  {
    id: 'starlight',
    name: '星空',
    subtitle: 'Starlight',
    description: '深い夜空に星屑グリッターと氷晶ガラスが煌めく幻想世界',
    palette: ['#1e3a8a', '#0284c7', '#fbbf24', '#e2e8f0', '#38bdf8'],
    backdropColor: '#050814',
    cellMode: 'oil',
    mirrorSystem: '2-mirror',
    mirrorPoints: 5,
    triangleType: 'isosceles',
    beadCount: 74,
    lightBrightness: 1.32,
    lightKelvin: 8600,
    bloomIntensity: 0.62,
    reflectance: 0.965,
    iridescence: 0.85,
    glitterColor: '#fff5cc',
    shapeWeights: { gem: 0.42, rod: 0.26, bead: 0.22, petal: 0.10 },
  },
];

export function getThemeById(id) {
  return THEME_PRESETS.find((t) => t.id === id) || THEME_PRESETS[0];
}

export function createInitialState() {
  const initialTheme = THEME_PRESETS[1]; // Jewel Box as rich dramatic default
  const isCompactDevice =
    typeof window !== 'undefined' &&
    Math.min(window.innerWidth, window.innerHeight) < 700;

  return {
    themeId: initialTheme.id,
    palette: [...initialTheme.palette],
    backdropColor: initialTheme.backdropColor,
    glitterColor: initialTheme.glitterColor,
    shapeWeights: { ...initialTheme.shapeWeights },
    iridescence: initialTheme.iridescence,

    // Chamber physics
    cellMode: initialTheme.cellMode, // 'oil' | 'dry'
    oilViscosity: 0.62, // 0.2 .. 1.0
    beadCount: isCompactDevice ? Math.min(54, initialTheme.beadCount) : initialTheme.beadCount,
    maxBeadCount: isCompactDevice ? 85 : 120,

    // Optical mirror system
    mirrorSystem: initialTheme.mirrorSystem, // '2-mirror' | '3-mirror'
    mirrorPoints: initialTheme.mirrorPoints, // 3, 4, 5, 6, 8, 10
    triangleType: initialTheme.triangleType, // 'equilateral' | 'isosceles' | 'right3060'
    reflectance: initialTheme.reflectance, // 0.86 .. 0.99
    barrelDepth: 0.28, // 0.0 .. 0.65 (3D barrel perspective distortion)
    seamVisibility: 0.35, // 0.0 .. 1.0
    mirrorTint: 0.45, // 0.0 (first-surface silver) .. 1.0 (classic green glass mirror)

    // Lighting & post-process
    lightBrightness: initialTheme.lightBrightness, // 0.5 .. 1.8
    lightKelvin: initialTheme.lightKelvin, // 2700 .. 9500
    bloomIntensity: initialTheme.bloomIntensity, // 0.0 .. 1.0

    // Motion & interaction
    autoRotate: true,
    autoRotateSpeed: 0.22, // rad/sec
    gyroSupported: false,
    gyroEnabled: false,
    gyroStatus: '', // feedback text for permission / status

    // Custom uploaded image
    customImageUrl: null,
    customImageName: '',
    customImageMode: 'chip', // 'chip' | 'background'
    customImageBlend: 0.72, // 0.15 .. 1.0 opacity/intensity in background mode
  };
}

export class KaleidoscopeStore {
  constructor(initialState = createInitialState()) {
    this._state = initialState;
    this._listeners = new Set();
  }

  getState() {
    return this._state;
  }

  setState(patch, reason = 'update') {
    const prev = this._state;
    const next = { ...prev, ...patch };
    this._state = next;
    for (const listener of this._listeners) {
      listener(next, prev, reason);
    }
  }

  applyTheme(themeId) {
    const theme = getThemeById(themeId);
    const maxCount = this._state.maxBeadCount;
    this.setState(
      {
        themeId: theme.id,
        palette: [...theme.palette],
        backdropColor: theme.backdropColor,
        glitterColor: theme.glitterColor,
        shapeWeights: { ...theme.shapeWeights },
        iridescence: theme.iridescence,
        cellMode: theme.cellMode,
        mirrorSystem: theme.mirrorSystem,
        mirrorPoints: theme.mirrorPoints,
        triangleType: theme.triangleType,
        beadCount: Math.min(theme.beadCount, maxCount),
        lightBrightness: theme.lightBrightness,
        lightKelvin: theme.lightKelvin,
        bloomIntensity: theme.bloomIntensity,
        reflectance: theme.reflectance,
      },
      'theme'
    );
  }

  randomizePalette() {
    const baseHue = Math.random() * 360;
    const offsets = [0, 38, 145, 205, 290];
    const palette = offsets.map((off, i) => {
      const h = (baseHue + off + (Math.random() - 0.5) * 24 + 360) % 360;
      const s = 68 + Math.random() * 24;
      const l = i === 4 ? 62 + Math.random() * 14 : 44 + Math.random() * 16;
      return hslToHex(h, s, l);
    });
    this.setState({ palette }, 'palette');
  }

  subscribe(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }
}

function hslToHex(h, s, l) {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const hex = (v) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}
