import {
  THEME_PRESETS,
  MIRROR_TWO_POINTS,
  MIRROR_THREE_TYPES,
} from '../state/config.js';

const DOCK_IDLE_MS = 3000;
const HINT_TIMEOUT_MS = 5000;
const TOAST_TIMEOUT_MS = 2800;

const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

const ICONS = {
  play: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="7 5 19 12 7 19 7 5" fill="currentColor" stroke="none"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none"/></svg>`,
  shake: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.2 4.8L19 10l-4.8 2.2L12 17l-2.2-4.8L5 10l4.8-2.2L12 3z"/><path d="M18.5 16.5l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1 1-2.2z" stroke-width="1.35"/></svg>`,
  gyro: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="8.5" ry="3.4" transform="rotate(-24 12 12)"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="7" x2="20" y2="7"/><circle cx="9" cy="7" r="2.2" fill="#0e0f13"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2.2" fill="#0e0f13"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="10.5" cy="17" r="2.2" fill="#0e0f13"/></svg>`,
  fullscreenEnter: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4"/></svg>`,
  fullscreenExit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h4V4M20 8h-4V4M4 16h4v4M20 16h-4v4"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  randomize: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h4.2c1.4 0 2.6.8 3.3 2l3 5c.7 1.2 1.9 2 3.3 2H21"/><path d="M18 4l3 3-3 3"/><path d="M3 17h4.2c1.4 0 2.6-.8 3.3-2l3-5c.7-1.2 1.9-2 3.3-2H21"/><path d="M18 14l3 3-3 3"/></svg>`,
  imageUpload: `<svg class="image-dropzone-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.7" cy="9.7" r="1.4"/><path d="M21 15.5l-4.6-4.4a1.2 1.2 0 0 0-1.7 0L7.5 18"/></svg>`,
};

const SLIDER_SPECS = [
  {
    key: 'reflectance',
    id: 'slider-reflectance',
    valId: 'val-reflectance',
    reason: 'optics',
    format: (v) => `${(v * 100).toFixed(1)}%`,
  },
  {
    key: 'barrelDepth',
    id: 'slider-barrel-depth',
    valId: 'val-barrel-depth',
    reason: 'optics',
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'seamVisibility',
    id: 'slider-seam-visibility',
    valId: 'val-seam-visibility',
    reason: 'optics',
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'mirrorTint',
    id: 'slider-mirror-tint',
    valId: 'val-mirror-tint',
    reason: 'optics',
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'oilViscosity',
    id: 'slider-oil-viscosity',
    valId: 'val-oil-viscosity',
    reason: 'physics',
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'autoRotateSpeed',
    id: 'slider-auto-rotate-speed',
    valId: 'val-auto-rotate-speed',
    reason: 'motion',
    format: (v) => `${v.toFixed(2)} rad/s`,
  },
  {
    key: 'beadCount',
    id: 'slider-bead-count',
    valId: 'val-bead-count',
    reason: 'beads',
    integer: true,
    format: (v) => `${Math.round(v)} 個`,
  },
  {
    key: 'lightBrightness',
    id: 'slider-light-brightness',
    valId: 'val-light-brightness',
    reason: 'lighting',
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'lightKelvin',
    id: 'slider-light-kelvin',
    valId: 'val-light-kelvin',
    reason: 'lighting',
    integer: true,
    format: (v) => `${Math.round(v)}K`,
  },
  {
    key: 'bloomIntensity',
    id: 'slider-bloom-intensity',
    valId: 'val-bloom-intensity',
    reason: 'lighting',
    format: (v) => `${Math.round(v * 100)}%`,
  },
  {
    key: 'customImageBlend',
    id: 'slider-custom-image-blend',
    valId: 'val-custom-image-blend',
    reason: 'customImage',
    format: (v) => `${Math.round(v * 100)}%`,
  },
];

export class AppUI {
  constructor(rootEl, store, engine) {
    this.rootEl = rootEl;
    this.store = store;
    this.engine = engine;

    this._panelOpen = false;
    this._activeTab = 'theme';
    this._isHoveringDock = false;
    this._isDockFocused = false;
    this._dockTimer = null;
    this._hintTimer = null;
    this._toastTimer = null;
    this._shakePulseTimer = null;
    this._abortController = new AbortController();
    this._els = {};

    this._renderInitial();
    this._cacheElements();
    this._bindEvents();

    this._unsubscribe = this.store.subscribe((next, prev, reason) => {
      this._syncState(next, prev, reason);
    });

    this._syncState(this.store.getState(), null, 'init');
    this._syncFullscreenButton();
    this._initInteractionHint();
    this._scheduleDockHide();
  }

  _renderInitial() {
    const state = this.store.getState();
    const fullscreenSupported = Boolean(
      document.fullscreenEnabled || document.webkitFullscreenEnabled
    );

    const themeCardsMarkup = THEME_PRESETS.map((theme) => {
      const cellTag = theme.cellMode === 'oil' ? 'オイル' : 'ドライ';
      const mirrorTag = theme.mirrorSystem === '2-mirror' ? '2ミラー' : '3ミラー';
      const swatches = theme.palette
        .map(
          (hex) =>
            `<span class="theme-swatch-pip" style="background-color:${hex}"></span>`
        )
        .join('');

      return `
        <button
          type="button"
          id="theme-card-${theme.id}"
          class="theme-card"
          data-theme-id="${theme.id}"
          aria-pressed="false"
        >
          <div class="theme-card-top">
            <div class="theme-card-names">
              <span class="theme-card-title">${theme.name}</span>
              <span class="theme-card-subtitle">${theme.subtitle}</span>
            </div>
            <div class="theme-card-tags">
              <span class="theme-tag">${cellTag}</span>
              <span class="theme-tag">${mirrorTag}</span>
            </div>
          </div>
          <p class="theme-card-desc">${theme.description}</p>
          <div class="theme-swatch-strip" aria-hidden="true">${swatches}</div>
        </button>
      `;
    }).join('');

    const twoMirrorChipsMarkup = MIRROR_TWO_POINTS.map(
      (pts) => `
        <button
          type="button"
          id="btn-mirror-points-${pts}"
          class="option-chip"
          data-mirror-points="${pts}"
          aria-pressed="false"
        >
          <span>${pts}</span>
          <span>ポイント</span>
        </button>
      `
    ).join('');

    const threeMirrorCardsMarkup = MIRROR_THREE_TYPES.map(
      (tri) => `
        <button
          type="button"
          id="btn-triangle-${tri.id}"
          class="triangle-card"
          data-triangle-type="${tri.id}"
          aria-pressed="false"
        >
          <span class="triangle-card-label">${tri.label}</span>
          <span class="triangle-card-detail">${tri.detail}</span>
        </button>
      `
    ).join('');

    const colorSwatchesMarkup = Array.from({ length: 5 }, (_, idx) => {
      const hex = state.palette[idx] || '#ffffff';
      return `
        <label class="swatch-picker" id="swatch-label-${idx}" style="background-color:${hex}" title="ガラス色 ${idx + 1}">
          <span class="sr-only">ガラス色 ${idx + 1}</span>
          <input
            type="color"
            id="color-swatch-${idx}"
            class="swatch-input"
            data-swatch-index="${idx}"
            value="${hex}"
            aria-label="ガラス色 ${idx + 1}"
          />
        </label>
      `;
    }).join('');

    this.rootEl.innerHTML = `
      <div id="ui-toast" class="ui-toast" role="status" aria-live="polite"></div>

      <nav id="floating-dock" class="floating-dock" aria-label="万華鏡コントロール">
        <button
          type="button"
          id="btn-auto-rotate"
          class="dock-btn"
          aria-pressed="${state.autoRotate ? 'true' : 'false'}"
          aria-label="自動回転の切り替え"
          title="自動回転 (Space)"
        >
          <span id="icon-auto-rotate" class="dock-btn-icon">${state.autoRotate ? ICONS.pause : ICONS.play}</span>
          <span class="dock-btn-label" id="label-auto-rotate">${state.autoRotate ? '一時停止' : '自動回転'}</span>
        </button>

        <span class="dock-divider" aria-hidden="true"></span>

        <div id="cell-mode-toggle" class="dock-pill-toggle" role="group" aria-label="セル方式切替">
          <button
            type="button"
            id="btn-cell-oil"
            class="dock-pill-option"
            data-cell-mode="oil"
            aria-pressed="false"
          >オイル</button>
          <button
            type="button"
            id="btn-cell-dry"
            class="dock-pill-option"
            data-cell-mode="dry"
            aria-pressed="false"
          >ドライ</button>
        </div>

        <span class="dock-divider" aria-hidden="true"></span>

        <button
          type="button"
          id="btn-shake"
          class="dock-btn"
          aria-label="シェイクしてビーズを混ぜる"
          title="シェイク (R)"
        >
          ${ICONS.shake}
          <span class="dock-btn-label">シェイク</span>
        </button>

        <button
          type="button"
          id="btn-gyro"
          class="dock-btn"
          aria-pressed="false"
          aria-label="ジャイロ連動の切り替え"
          title="ジャイロ連動"
          ${state.gyroSupported ? '' : 'hidden'}
        >
          ${ICONS.gyro}
          <span class="dock-btn-label">ジャイロ</span>
        </button>

        <button
          type="button"
          id="btn-settings"
          class="dock-btn"
          aria-expanded="false"
          aria-controls="settings-panel"
          aria-label="設定パネルを開く"
          title="カスタマイズ"
        >
          ${ICONS.settings}
          <span class="dock-btn-label">設定</span>
        </button>

        <button
          type="button"
          id="btn-fullscreen"
          class="dock-btn dock-btn-icon-only"
          aria-pressed="false"
          aria-label="全画面表示の切り替え"
          title="全画面表示"
          ${fullscreenSupported ? '' : 'hidden'}
        >
          <span id="icon-fullscreen" class="dock-btn-icon">${ICONS.fullscreenEnter}</span>
        </button>
      </nav>

      <aside
        id="settings-panel"
        class="settings-panel"
        aria-label="万華鏡カスタマイズ"
        aria-hidden="true"
      >
        <div class="panel-drag-handle" aria-hidden="true"></div>

        <header class="panel-header">
          <div class="panel-brand">
            <h2 class="panel-title">Mangekyō</h2>
            <span class="panel-subtitle">Optical Instrument</span>
          </div>
          <button
            type="button"
            id="btn-close-settings"
            class="panel-close-btn"
            aria-label="設定パネルを閉じる"
            title="閉じる (Esc)"
          >
            ${ICONS.close}
          </button>
        </header>

        <div class="panel-tabs" role="tablist" aria-label="設定カテゴリ">
          <button
            type="button"
            id="tab-theme"
            class="panel-tab is-active"
            role="tab"
            data-tab="theme"
            aria-selected="true"
            aria-controls="panel-theme"
          >テーマ</button>
          <button
            type="button"
            id="tab-optics"
            class="panel-tab"
            role="tab"
            data-tab="optics"
            aria-selected="false"
            aria-controls="panel-optics"
          >鏡・セル</button>
          <button
            type="button"
            id="tab-material"
            class="panel-tab"
            role="tab"
            data-tab="material"
            aria-selected="false"
            aria-controls="panel-material"
          >素材・光</button>
        </div>

        <div class="panel-body">
          <!-- Tab 1: Theme Presets -->
          <section
            id="panel-theme"
            class="tab-pane"
            role="tabpanel"
            aria-labelledby="tab-theme"
          >
            <div class="control-section">
              <div class="section-header">
                <h3 class="section-label">キュレーション・テーマ</h3>
                <span class="section-note">5 Presets</span>
              </div>
              <div class="theme-list">
                ${themeCardsMarkup}
              </div>
            </div>
          </section>

          <!-- Tab 2: Optics & Cell -->
          <section
            id="panel-optics"
            class="tab-pane"
            role="tabpanel"
            aria-labelledby="tab-optics"
            hidden
          >
            <div class="control-section">
              <div class="section-header">
                <h3 class="section-label">鏡システム</h3>
              </div>
              <div class="segmented-group" role="group" aria-label="鏡システム切替">
                <button
                  type="button"
                  id="btn-mirror-2"
                  class="segmented-btn"
                  data-mirror-system="2-mirror"
                  aria-pressed="false"
                >
                  <span class="segmented-btn-main">2ミラー</span>
                  <span class="segmented-btn-sub">曼荼羅</span>
                </button>
                <button
                  type="button"
                  id="btn-mirror-3"
                  class="segmented-btn"
                  data-mirror-system="3-mirror"
                  aria-pressed="false"
                >
                  <span class="segmented-btn-main">3ミラー</span>
                  <span class="segmented-btn-sub">無限模様</span>
                </button>
              </div>
            </div>

            <div id="mirror-two-section" class="control-section">
              <div class="section-header">
                <h3 class="section-label">対称ポイント数</h3>
                <span class="section-note">2ミラー角</span>
              </div>
              <div class="chip-grid" role="group" aria-label="対称ポイント数">
                ${twoMirrorChipsMarkup}
              </div>
            </div>

            <div id="mirror-three-section" class="control-section" hidden>
              <div class="section-header">
                <h3 class="section-label">三角鏡タイプ</h3>
                <span class="section-note">鏡筒断面</span>
              </div>
              <div class="triangle-grid" role="group" aria-label="三角鏡タイプ">
                ${threeMirrorCardsMarkup}
              </div>
            </div>

            <div class="control-section">
              <div class="section-header">
                <h3 class="section-label">セル方式</h3>
              </div>
              <div class="segmented-group" role="group" aria-label="セル方式">
                <button
                  type="button"
                  id="btn-panel-cell-oil"
                  class="segmented-btn"
                  data-cell-mode="oil"
                  aria-pressed="false"
                >
                  <span class="segmented-btn-main">オイルセル</span>
                  <span class="segmented-btn-sub">優雅な浮遊感</span>
                </button>
                <button
                  type="button"
                  id="btn-panel-cell-dry"
                  class="segmented-btn"
                  data-cell-mode="dry"
                  aria-pressed="false"
                >
                  <span class="segmented-btn-main">ドライセル</span>
                  <span class="segmented-btn-sub">軽快な転がり</span>
                </button>
              </div>
            </div>

            <div class="control-section">
              <div class="section-header">
                <h3 class="section-label">光学・物理調整</h3>
              </div>
              <div class="slider-stack">
                <div class="slider-group">
                  <div class="slider-header">
                    <label class="slider-label" for="slider-reflectance">反射の深み</label>
                    <span id="val-reflectance" class="slider-value"></span>
                  </div>
                  <input
                    type="range"
                    id="slider-reflectance"
                    class="slider-input"
                    min="0.86"
                    max="0.99"
                    step="0.005"
                    value="${state.reflectance}"
                  />
                </div>

                <div class="slider-group">
                  <div class="slider-header">
                    <label class="slider-label" for="slider-barrel-depth">筒の奥行きパース</label>
                    <span id="val-barrel-depth" class="slider-value"></span>
                  </div>
                  <input
                    type="range"
                    id="slider-barrel-depth"
                    class="slider-input"
                    min="0"
                    max="0.65"
                    step="0.01"
                    value="${state.barrelDepth}"
                  />
                </div>

                <div class="slider-group">
                  <div class="slider-header">
                    <label class="slider-label" for="slider-seam-visibility">鏡の継ぎ目</label>
                    <span id="val-seam-visibility" class="slider-value"></span>
                  </div>
                  <input
                    type="range"
                    id="slider-seam-visibility"
                    class="slider-input"
                    min="0"
                    max="1"
                    step="0.01"
                    value="${state.seamVisibility}"
                  />
                </div>

                <div class="slider-group">
                  <div class="slider-header">
                    <label class="slider-label" for="slider-mirror-tint">ガラス鏡の色味</label>
                    <span id="val-mirror-tint" class="slider-value"></span>
                  </div>
                  <input
                    type="range"
                    id="slider-mirror-tint"
                    class="slider-input"
                    min="0"
                    max="1"
                    step="0.01"
                    value="${state.mirrorTint}"
                  />
                  <div class="slider-scale-labels" aria-hidden="true">
                    <span>銀鏡</span>
                    <span>青板ガラス</span>
                  </div>
                </div>

                <div id="group-oil-viscosity" class="slider-group">
                  <div class="slider-header">
                    <label class="slider-label" for="slider-oil-viscosity">オイルの粘度</label>
                    <span id="val-oil-viscosity" class="slider-value"></span>
                  </div>
                  <input
                    type="range"
                    id="slider-oil-viscosity"
                    class="slider-input"
                    min="0.2"
                    max="1"
                    step="0.01"
                    value="${state.oilViscosity}"
                  />
                </div>

                <div class="slider-group">
                  <div class="slider-header">
                    <label class="slider-label" for="slider-auto-rotate-speed">自動回転速度</label>
                    <span id="val-auto-rotate-speed" class="slider-value"></span>
                  </div>
                  <input
                    type="range"
                    id="slider-auto-rotate-speed"
                    class="slider-input"
                    min="0.04"
                    max="0.8"
                    step="0.01"
                    value="${state.autoRotateSpeed}"
                  />
                </div>
              </div>
            </div>
          </section>

          <!-- Tab 3: Materials, Light & Custom Image -->
          <section
            id="panel-material"
            class="tab-pane"
            role="tabpanel"
            aria-labelledby="tab-material"
            hidden
          >
            <div class="control-section">
              <div class="section-header">
                <h3 class="section-label">ガラス配色</h3>
                <button
                  type="button"
                  id="btn-randomize-palette"
                  class="ghost-action-btn"
                  title="調和のとれたランダム配色を生成"
                >
                  ${ICONS.randomize}
                  <span>ランダム配色</span>
                </button>
              </div>
              <div class="palette-row">
                <div class="palette-swatches" role="group" aria-label="ガラス配色カラーパレット">
                  ${colorSwatchesMarkup}
                </div>
              </div>
            </div>

            <div class="control-section">
              <div class="section-header">
                <h3 class="section-label">オブジェクト・光</h3>
              </div>
              <div class="slider-stack">
                <div class="slider-group">
                  <div class="slider-header">
                    <label class="slider-label" for="slider-bead-count">ビーズ数</label>
                    <span id="val-bead-count" class="slider-value"></span>
                  </div>
                  <input
                    type="range"
                    id="slider-bead-count"
                    class="slider-input"
                    min="20"
                    max="${state.maxBeadCount}"
                    step="1"
                    value="${state.beadCount}"
                  />
                </div>

                <div class="slider-group">
                  <div class="slider-header">
                    <label class="slider-label" for="slider-light-brightness">光源の明るさ</label>
                    <span id="val-light-brightness" class="slider-value"></span>
                  </div>
                  <input
                    type="range"
                    id="slider-light-brightness"
                    class="slider-input"
                    min="0.5"
                    max="1.8"
                    step="0.02"
                    value="${state.lightBrightness}"
                  />
                </div>

                <div class="slider-group">
                  <div class="slider-header">
                    <label class="slider-label" for="slider-light-kelvin">光の色温度</label>
                    <span id="val-light-kelvin" class="slider-value"></span>
                  </div>
                  <input
                    type="range"
                    id="slider-light-kelvin"
                    class="slider-input slider-input--kelvin"
                    min="2700"
                    max="9500"
                    step="100"
                    value="${state.lightKelvin}"
                  />
                  <div class="slider-scale-labels" aria-hidden="true">
                    <span>暖色 2700K</span>
                    <span>昼光 9500K</span>
                  </div>
                </div>

                <div class="slider-group">
                  <div class="slider-header">
                    <label class="slider-label" for="slider-bloom-intensity">光の滲み・Bloom</label>
                    <span id="val-bloom-intensity" class="slider-value"></span>
                  </div>
                  <input
                    type="range"
                    id="slider-bloom-intensity"
                    class="slider-input"
                    min="0"
                    max="1"
                    step="0.02"
                    value="${state.bloomIntensity}"
                  />
                </div>
              </div>
            </div>

            <div class="control-section">
              <div class="section-header">
                <h3 class="section-label">カスタム画像取り込み</h3>
              </div>

              <div
                id="custom-image-dropzone"
                class="image-dropzone"
                role="button"
                tabindex="0"
                aria-label="カスタム画像を選択またはドロップ"
              >
                ${ICONS.imageUpload}
                <span class="image-dropzone-title">画像を選択 / ドラッグ＆ドロップ</span>
                <span class="image-dropzone-meta">PNG・JPEG・WebP ／ 端末内のみで処理・外部送信なし</span>
                <input
                  type="file"
                  id="input-custom-image"
                  class="image-file-input"
                  accept="image/png,image/jpeg,image/webp"
                />
              </div>

              <div id="custom-image-preview-row" class="image-preview-row" hidden>
                <img
                  id="custom-image-thumb"
                  class="image-preview-thumb"
                  alt="読み込み済みカスタム画像"
                />
                <div class="image-preview-info">
                  <span id="custom-image-name" class="image-preview-name"></span>
                  <span class="image-preview-badge">読み込み済み</span>
                </div>
                <button
                  type="button"
                  id="btn-clear-custom-image"
                  class="ghost-action-btn"
                >解除</button>
              </div>

              <div class="segmented-group" role="group" aria-label="カスタム画像の適用モード">
                <button
                  type="button"
                  id="btn-image-mode-chip"
                  class="segmented-btn"
                  data-image-mode="chip"
                  aria-pressed="false"
                >
                  <span class="segmented-btn-main">ガラスチップ</span>
                  <span class="segmented-btn-sub">物理片として舞う</span>
                </button>
                <button
                  type="button"
                  id="btn-image-mode-bg"
                  class="segmented-btn"
                  data-image-mode="background"
                  aria-pressed="false"
                >
                  <span class="segmented-btn-main">背景ブレンド</span>
                  <span class="segmented-btn-sub">セル背面に透過</span>
                </button>
              </div>

              <p id="custom-image-mode-desc" class="image-mode-desc"></p>

              <div id="group-custom-image-blend" class="slider-group" hidden>
                <div class="slider-header">
                  <label class="slider-label" for="slider-custom-image-blend">背景の濃さ</label>
                  <span id="val-custom-image-blend" class="slider-value"></span>
                </div>
                <input
                  type="range"
                  id="slider-custom-image-blend"
                  class="slider-input"
                  min="0.15"
                  max="1"
                  step="0.01"
                  value="${state.customImageBlend}"
                />
              </div>
            </div>
          </section>
        </div>
      </aside>
    `;
  }

  _cacheElements() {
    const q = (id) => this.rootEl.querySelector(`#${id}`);

    this._els = {
      toast: q('ui-toast'),
      dock: q('floating-dock'),
      btnAutoRotate: q('btn-auto-rotate'),
      iconAutoRotate: q('icon-auto-rotate'),
      labelAutoRotate: q('label-auto-rotate'),
      btnCellOil: q('btn-cell-oil'),
      btnCellDry: q('btn-cell-dry'),
      btnPanelCellOil: q('btn-panel-cell-oil'),
      btnPanelCellDry: q('btn-panel-cell-dry'),
      btnShake: q('btn-shake'),
      btnGyro: q('btn-gyro'),
      btnSettings: q('btn-settings'),
      btnFullscreen: q('btn-fullscreen'),
      iconFullscreen: q('icon-fullscreen'),

      panel: q('settings-panel'),
      btnCloseSettings: q('btn-close-settings'),
      tabs: Array.from(this.rootEl.querySelectorAll('.panel-tab')),
      panes: {
        theme: q('panel-theme'),
        optics: q('panel-optics'),
        material: q('panel-material'),
      },

      themeCards: Array.from(this.rootEl.querySelectorAll('.theme-card')),
      btnMirror2: q('btn-mirror-2'),
      btnMirror3: q('btn-mirror-3'),
      mirrorTwoSection: q('mirror-two-section'),
      mirrorThreeSection: q('mirror-three-section'),
      mirrorPointBtns: Array.from(
        this.rootEl.querySelectorAll('[data-mirror-points]')
      ),
      triangleBtns: Array.from(
        this.rootEl.querySelectorAll('[data-triangle-type]')
      ),
      groupOilViscosity: q('group-oil-viscosity'),

      swatchInputs: Array.from(this.rootEl.querySelectorAll('.swatch-input')),
      swatchLabels: Array.from(this.rootEl.querySelectorAll('.swatch-picker')),
      btnRandomizePalette: q('btn-randomize-palette'),

      dropzone: q('custom-image-dropzone'),
      fileInput: q('input-custom-image'),
      imagePreviewRow: q('custom-image-preview-row'),
      imageThumb: q('custom-image-thumb'),
      imageName: q('custom-image-name'),
      btnClearCustomImage: q('btn-clear-custom-image'),
      btnImageModeChip: q('btn-image-mode-chip'),
      btnImageModeBg: q('btn-image-mode-bg'),
      imageModeDesc: q('custom-image-mode-desc'),
      groupImageBlend: q('group-custom-image-blend'),

      sliders: SLIDER_SPECS.map((spec) => ({
        ...spec,
        input: q(spec.id),
        output: q(spec.valId),
      })),

      interactionHint: document.getElementById('interaction-hint'),
      stageEl: document.getElementById('stage'),
    };
  }

  _bindEvents() {
    const { signal } = this._abortController;
    const els = this._els;

    // Auto-hide wake triggers
    const onWake = () => this._wakeDock();
    window.addEventListener('mousemove', onWake, { passive: true, signal });
    window.addEventListener('pointerdown', onWake, { passive: true, signal });
    window.addEventListener('touchstart', onWake, { passive: true, signal });
    window.addEventListener('keydown', onWake, { passive: true, signal });

    // Dock hover / focus guards
    els.dock.addEventListener(
      'mouseenter',
      () => {
        this._isHoveringDock = true;
        this._clearDockTimer();
        els.dock.classList.remove('is-hidden');
      },
      { signal }
    );
    els.dock.addEventListener(
      'mouseleave',
      () => {
        this._isHoveringDock = false;
        this._scheduleDockHide();
      },
      { signal }
    );
    els.dock.addEventListener(
      'focusin',
      () => {
        this._isDockFocused = true;
        this._clearDockTimer();
        els.dock.classList.remove('is-hidden');
      },
      { signal }
    );
    els.dock.addEventListener(
      'focusout',
      (e) => {
        if (!els.dock.contains(e.relatedTarget)) {
          this._isDockFocused = false;
          this._scheduleDockHide();
        }
      },
      { signal }
    );

    // Dock primary buttons
    els.btnAutoRotate.addEventListener(
      'click',
      () => {
        const current = this.store.getState().autoRotate;
        this.store.setState({ autoRotate: !current }, 'motion');
      },
      { signal }
    );

    const bindCellButtons = (btn) => {
      btn.addEventListener(
        'click',
        () => {
          const mode = btn.dataset.cellMode;
          if (mode && this.store.getState().cellMode !== mode) {
            this.store.setState({ cellMode: mode }, 'physics');
          }
        },
        { signal }
      );
    };
    bindCellButtons(els.btnCellOil);
    bindCellButtons(els.btnCellDry);
    bindCellButtons(els.btnPanelCellOil);
    bindCellButtons(els.btnPanelCellDry);

    els.btnShake.addEventListener(
      'click',
      () => this._triggerShake(),
      { signal }
    );

    els.btnGyro.addEventListener(
      'click',
      () => {
        if (typeof this.engine?.toggleGyro === 'function') {
          Promise.resolve(this.engine.toggleGyro()).catch(() => {
            this._showToast('ジャイロセンサーを有効化できませんでした');
          });
        }
      },
      { signal }
    );

    els.btnSettings.addEventListener(
      'click',
      () => this._setPanelOpen(!this._panelOpen),
      { signal }
    );

    els.btnCloseSettings.addEventListener(
      'click',
      () => this._setPanelOpen(false),
      { signal }
    );

    els.btnFullscreen.addEventListener(
      'click',
      () => this._toggleFullscreen(),
      { signal }
    );

    document.addEventListener(
      'fullscreenchange',
      () => this._syncFullscreenButton(),
      { signal }
    );
    document.addEventListener(
      'webkitfullscreenchange',
      () => this._syncFullscreenButton(),
      { signal }
    );

    // Panel tabs
    for (const tabBtn of els.tabs) {
      tabBtn.addEventListener(
        'click',
        () => {
          const tab = tabBtn.dataset.tab;
          if (tab) this._setActiveTab(tab);
        },
        { signal }
      );
    }

    // Theme cards
    for (const card of els.themeCards) {
      card.addEventListener(
        'click',
        () => {
          const id = card.dataset.themeId;
          if (id) this.store.applyTheme(id);
        },
        { signal }
      );
    }

    // Mirror system toggle
    const onMirrorSystemClick = (btn) => {
      btn.addEventListener(
        'click',
        () => {
          const sys = btn.dataset.mirrorSystem;
          if (sys && this.store.getState().mirrorSystem !== sys) {
            this.store.setState({ mirrorSystem: sys }, 'mirror');
          }
        },
        { signal }
      );
    };
    onMirrorSystemClick(els.btnMirror2);
    onMirrorSystemClick(els.btnMirror3);

    // 2-mirror points chips
    for (const btn of els.mirrorPointBtns) {
      btn.addEventListener(
        'click',
        () => {
          const pts = Number(btn.dataset.mirrorPoints);
          if (Number.isFinite(pts)) {
            this.store.setState({ mirrorPoints: pts }, 'mirror');
          }
        },
        { signal }
      );
    }

    // 3-mirror triangle type cards
    for (const btn of els.triangleBtns) {
      btn.addEventListener(
        'click',
        () => {
          const tri = btn.dataset.triangleType;
          if (tri) {
            this.store.setState({ triangleType: tri }, 'mirror');
          }
        },
        { signal }
      );
    }

    // Sliders (surgical 60fps updates)
    for (const slider of els.sliders) {
      if (!slider.input) continue;
      slider.input.addEventListener(
        'input',
        () => {
          const raw = Number(slider.input.value);
          const value = slider.integer ? Math.round(raw) : raw;
          this._updateSliderVisual(slider, value);
          this.store.setState({ [slider.key]: value }, slider.reason);
        },
        { signal }
      );
    }

    // Color swatches
    for (const input of els.swatchInputs) {
      input.addEventListener(
        'input',
        () => {
          const idx = Number(input.dataset.swatchIndex);
          const hex = input.value;
          const label = els.swatchLabels[idx];
          if (label) label.style.backgroundColor = hex;
          const nextPalette = [...this.store.getState().palette];
          nextPalette[idx] = hex;
          this.store.setState({ palette: nextPalette }, 'palette');
        },
        { signal }
      );
    }

    els.btnRandomizePalette.addEventListener(
      'click',
      () => {
        this.store.randomizePalette();
      },
      { signal }
    );

    // Custom image upload (click, keyboard, drag-and-drop)
    els.dropzone.addEventListener(
      'click',
      (e) => {
        if (e.target === els.fileInput) return;
        els.fileInput.click();
      },
      { signal }
    );

    els.dropzone.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          els.fileInput.click();
        }
      },
      { signal }
    );

    els.fileInput.addEventListener(
      'change',
      () => {
        const file = els.fileInput.files && els.fileInput.files[0];
        if (file) {
          this._handleImageFile(file);
        }
        els.fileInput.value = '';
      },
      { signal }
    );

    const preventDrop = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    els.dropzone.addEventListener(
      'dragenter',
      (e) => {
        preventDrop(e);
        els.dropzone.classList.add('is-dragover');
      },
      { signal }
    );
    els.dropzone.addEventListener(
      'dragover',
      (e) => {
        preventDrop(e);
        els.dropzone.classList.add('is-dragover');
      },
      { signal }
    );
    els.dropzone.addEventListener(
      'dragleave',
      (e) => {
        preventDrop(e);
        if (!els.dropzone.contains(e.relatedTarget)) {
          els.dropzone.classList.remove('is-dragover');
        }
      },
      { signal }
    );
    els.dropzone.addEventListener(
      'drop',
      (e) => {
        preventDrop(e);
        els.dropzone.classList.remove('is-dragover');
        const file = e.dataTransfer?.files?.[0];
        if (file) {
          this._handleImageFile(file);
        }
      },
      { signal }
    );

    els.btnClearCustomImage.addEventListener(
      'click',
      () => {
        if (typeof this.engine?.clearCustomImage === 'function') {
          this.engine.clearCustomImage();
        } else {
          this.store.setState(
            { customImageUrl: null, customImageName: '' },
            'customImage'
          );
        }
      },
      { signal }
    );

    const onImageModeClick = (btn) => {
      btn.addEventListener(
        'click',
        () => {
          const mode = btn.dataset.imageMode;
          if (mode && this.store.getState().customImageMode !== mode) {
            this.store.setState({ customImageMode: mode }, 'customImage');
          }
        },
        { signal }
      );
    };
    onImageModeClick(els.btnImageModeChip);
    onImageModeClick(els.btnImageModeBg);

    // Keyboard shortcuts
    window.addEventListener(
      'keydown',
      (e) => this._handleKeydown(e),
      { signal }
    );
  }

  _handleKeydown(e) {
    if (e.key === 'Escape' && this._panelOpen) {
      e.preventDefault();
      this._setPanelOpen(false);
      return;
    }

    const target = e.target;
    const tag = target?.tagName;
    const isInteractive =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      tag === 'BUTTON' ||
      tag === 'A' ||
      Boolean(target?.isContentEditable) ||
      target?.getAttribute?.('role') === 'button';

    if ((e.code === 'Space' || e.key === ' ') && !isInteractive) {
      e.preventDefault();
      const current = this.store.getState().autoRotate;
      this.store.setState({ autoRotate: !current }, 'motion');
      return;
    }

    const isTextField =
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      Boolean(target?.isContentEditable);

    if (
      (e.key === 'r' || e.key === 'R') &&
      !isTextField &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey
    ) {
      e.preventDefault();
      this._triggerShake();
    }
  }

  _triggerShake() {
    this.engine?.shake?.();
    const btn = this._els.btnShake;
    if (!btn) return;
    btn.classList.remove('is-pulsing');
    // Force reflow so rapid presses replay cleanly
    void btn.offsetWidth;
    btn.classList.add('is-pulsing');
    clearTimeout(this._shakePulseTimer);
    this._shakePulseTimer = setTimeout(() => {
      btn.classList.remove('is-pulsing');
    }, 400);
  }

  _handleImageFile(file) {
    const validType =
      ALLOWED_IMAGE_TYPES.has(file.type) ||
      /\.(png|jpe?g|webp)$/i.test(file.name || '');

    if (!validType) {
      this._showToast('PNG・JPEG・WebP 形式の画像を選択してください');
      return;
    }

    if (typeof this.engine?.loadCustomImage === 'function') {
      Promise.resolve(this.engine.loadCustomImage(file)).catch(() => {
        this._showToast('画像の読み込みに失敗しました');
      });
    }
  }

  _syncState(state, prev) {
    const els = this._els;

    // 1. Auto-rotate dock button
    els.btnAutoRotate.classList.toggle('is-active', Boolean(state.autoRotate));
    els.btnAutoRotate.setAttribute(
      'aria-pressed',
      state.autoRotate ? 'true' : 'false'
    );
    if (!prev || prev.autoRotate !== state.autoRotate) {
      els.iconAutoRotate.innerHTML = state.autoRotate
        ? ICONS.pause
        : ICONS.play;
      els.labelAutoRotate.textContent = state.autoRotate
        ? '一時停止'
        : '自動回転';
    }

    // 2. Cell mode toggles (dock + panel)
    const isOil = state.cellMode === 'oil';
    els.btnCellOil.classList.toggle('is-active', isOil);
    els.btnCellOil.setAttribute('aria-pressed', isOil ? 'true' : 'false');
    els.btnCellDry.classList.toggle('is-active', !isOil);
    els.btnCellDry.setAttribute('aria-pressed', !isOil ? 'true' : 'false');

    els.btnPanelCellOil.classList.toggle('is-active', isOil);
    els.btnPanelCellOil.setAttribute('aria-pressed', isOil ? 'true' : 'false');
    els.btnPanelCellDry.classList.toggle('is-active', !isOil);
    els.btnPanelCellDry.setAttribute('aria-pressed', !isOil ? 'true' : 'false');

    // Oil viscosity slider visibility
    els.groupOilViscosity.hidden = !isOil;

    // 3. Gyro button & status toast
    els.btnGyro.hidden = !state.gyroSupported;
    els.btnGyro.classList.toggle('is-active', Boolean(state.gyroEnabled));
    els.btnGyro.setAttribute(
      'aria-pressed',
      state.gyroEnabled ? 'true' : 'false'
    );
    if (
      state.gyroStatus &&
      (!prev || prev.gyroStatus !== state.gyroStatus)
    ) {
      this._showToast(state.gyroStatus);
    }

    // 4. Theme cards active state
    for (const card of els.themeCards) {
      const active = card.dataset.themeId === state.themeId;
      card.classList.toggle('is-active', active);
      card.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    // 5. Mirror system & conditional sub-selectors
    const isTwoMirror = state.mirrorSystem === '2-mirror';
    els.btnMirror2.classList.toggle('is-active', isTwoMirror);
    els.btnMirror2.setAttribute('aria-pressed', isTwoMirror ? 'true' : 'false');
    els.btnMirror3.classList.toggle('is-active', !isTwoMirror);
    els.btnMirror3.setAttribute('aria-pressed', !isTwoMirror ? 'true' : 'false');

    els.mirrorTwoSection.hidden = !isTwoMirror;
    els.mirrorThreeSection.hidden = isTwoMirror;

    for (const btn of els.mirrorPointBtns) {
      const active = Number(btn.dataset.mirrorPoints) === state.mirrorPoints;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    for (const btn of els.triangleBtns) {
      const active = btn.dataset.triangleType === state.triangleType;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    // 6. Sliders (surgical updates without disrupting active drag)
    for (const slider of els.sliders) {
      if (!slider.input) continue;
      if (slider.key === 'beadCount') {
        const maxStr = String(state.maxBeadCount);
        if (slider.input.max !== maxStr) {
          slider.input.max = maxStr;
        }
      }
      const val = state[slider.key];
      if (typeof val !== 'number') continue;
      const currentNum = Number(slider.input.value);
      if (Math.abs(currentNum - val) > 1e-6) {
        slider.input.value = String(val);
      }
      this._updateSliderVisual(slider, val);
    }

    // 7. Palette swatches (surgical updates)
    const palette = state.palette || [];
    for (let i = 0; i < els.swatchInputs.length; i++) {
      const hex = palette[i];
      if (!hex) continue;
      const input = els.swatchInputs[i];
      const label = els.swatchLabels[i];
      if (label) {
        label.style.backgroundColor = hex;
      }
      if (input.value.toLowerCase() !== hex.toLowerCase()) {
        input.value = hex;
      }
    }

    // 8. Custom image preview & mode controls
    const hasImage = Boolean(state.customImageUrl);
    els.imagePreviewRow.hidden = !hasImage;
    if (hasImage) {
      if (els.imageThumb.getAttribute('src') !== state.customImageUrl) {
        els.imageThumb.src = state.customImageUrl;
      }
      els.imageName.textContent = state.customImageName || 'カスタム画像';
    } else if (els.imageThumb.hasAttribute('src')) {
      els.imageThumb.removeAttribute('src');
      els.imageName.textContent = '';
    }

    const isChipMode = state.customImageMode !== 'background';
    els.btnImageModeChip.classList.toggle('is-active', isChipMode);
    els.btnImageModeChip.setAttribute(
      'aria-pressed',
      isChipMode ? 'true' : 'false'
    );
    els.btnImageModeBg.classList.toggle('is-active', !isChipMode);
    els.btnImageModeBg.setAttribute(
      'aria-pressed',
      !isChipMode ? 'true' : 'false'
    );

    els.imageModeDesc.textContent = isChipMode
      ? '画像がガラス片となって物理空間を舞います。'
      : 'セル背面に透過レイヤーとして画像を重ねます。';

    els.groupImageBlend.hidden = !(hasImage && !isChipMode);
  }

  _updateSliderVisual(slider, value) {
    if (slider.output) {
      slider.output.textContent = slider.format(value);
    }
    const min = Number(slider.input.min);
    const max = Number(slider.input.max);
    const pct =
      max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
    slider.input.style.setProperty('--slider-pct', `${pct.toFixed(2)}%`);
  }

  _setPanelOpen(open) {
    this._panelOpen = Boolean(open);
    const els = this._els;

    if (!this._panelOpen && els.panel.contains(document.activeElement)) {
      els.btnSettings.focus({ preventScroll: true });
    }

    els.panel.classList.toggle('is-open', this._panelOpen);
    els.panel.setAttribute('aria-hidden', this._panelOpen ? 'false' : 'true');
    this.rootEl.classList.toggle('is-panel-open', this._panelOpen);

    els.btnSettings.classList.toggle('is-active', this._panelOpen);
    els.btnSettings.setAttribute(
      'aria-expanded',
      this._panelOpen ? 'true' : 'false'
    );

    if (this._panelOpen) {
      this._clearDockTimer();
      els.dock.classList.remove('is-hidden');
    } else {
      this._scheduleDockHide();
    }
  }

  _setActiveTab(tabName) {
    if (!this._els.panes[tabName]) return;
    this._activeTab = tabName;

    for (const tabBtn of this._els.tabs) {
      const isSelected = tabBtn.dataset.tab === tabName;
      tabBtn.classList.toggle('is-active', isSelected);
      tabBtn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
    }

    for (const [name, pane] of Object.entries(this._els.panes)) {
      pane.hidden = name !== tabName;
    }
  }

  _wakeDock() {
    this._els.dock.classList.remove('is-hidden');
    this._scheduleDockHide();
  }

  _clearDockTimer() {
    if (this._dockTimer !== null) {
      clearTimeout(this._dockTimer);
      this._dockTimer = null;
    }
  }

  _scheduleDockHide() {
    this._clearDockTimer();
    if (this._panelOpen || this._isHoveringDock || this._isDockFocused) {
      return;
    }
    this._dockTimer = setTimeout(() => {
      if (!this._panelOpen && !this._isHoveringDock && !this._isDockFocused) {
        this._els.dock.classList.add('is-hidden');
      }
    }, DOCK_IDLE_MS);
  }

  _initInteractionHint() {
    const hint = this._els.interactionHint;
    if (!hint) return;

    const hideHint = () => {
      hint.classList.add('is-hidden');
      if (this._hintTimer !== null) {
        clearTimeout(this._hintTimer);
        this._hintTimer = null;
      }
    };

    this._hintTimer = setTimeout(hideHint, HINT_TIMEOUT_MS);

    const target = this._els.stageEl || window;
    target.addEventListener('pointerdown', hideHint, {
      once: true,
      passive: true,
      signal: this._abortController.signal,
    });
  }

  _toggleFullscreen() {
    const isFs = Boolean(
      document.fullscreenElement || document.webkitFullscreenElement
    );
    if (!isFs) {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (typeof req === 'function') {
        Promise.resolve(req.call(el)).catch(() => {
          this._showToast('全画面表示に切り替えできませんでした');
        });
      }
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (typeof exit === 'function') {
        Promise.resolve(exit.call(document)).catch(() => {});
      }
    }
  }

  _syncFullscreenButton() {
    const btn = this._els.btnFullscreen;
    if (!btn || btn.hidden) return;
    const isFs = Boolean(
      document.fullscreenElement || document.webkitFullscreenElement
    );
    btn.classList.toggle('is-active', isFs);
    btn.setAttribute('aria-pressed', isFs ? 'true' : 'false');
    btn.setAttribute(
      'aria-label',
      isFs ? '全画面表示を終了' : '全画面表示に切り替え'
    );
    this._els.iconFullscreen.innerHTML = isFs
      ? ICONS.fullscreenExit
      : ICONS.fullscreenEnter;
  }

  _showToast(message) {
    const toast = this._els.toast;
    if (!toast || !message) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    if (this._toastTimer !== null) {
      clearTimeout(this._toastTimer);
    }
    this._toastTimer = setTimeout(() => {
      toast.classList.remove('is-visible');
      this._toastTimer = null;
    }, TOAST_TIMEOUT_MS);
  }

  destroy() {
    if (typeof this._unsubscribe === 'function') {
      this._unsubscribe();
      this._unsubscribe = null;
    }
    this._clearDockTimer();
    if (this._hintTimer !== null) {
      clearTimeout(this._hintTimer);
      this._hintTimer = null;
    }
    if (this._toastTimer !== null) {
      clearTimeout(this._toastTimer);
      this._toastTimer = null;
    }
    if (this._shakePulseTimer !== null) {
      clearTimeout(this._shakePulseTimer);
      this._shakePulseTimer = null;
    }
    this._abortController.abort();
    if (this.rootEl) {
      this.rootEl.classList.remove('is-panel-open');
      this.rootEl.innerHTML = '';
    }
  }
}
