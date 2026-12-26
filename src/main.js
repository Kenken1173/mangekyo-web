import { KaleidoscopeStore } from './state/config.js';
import { KaleidoscopeEngine } from './engine/KaleidoscopeEngine.js';
import { AppUI } from './ui/AppUI.js';

function bootstrap() {
  const canvas = document.getElementById('kaleidoscope-canvas');
  const uiRoot = document.getElementById('ui-root');
  const fallbackOverlay = document.getElementById('fallback-overlay');
  const fallbackMessage = document.getElementById('fallback-message');

  if (!canvas || !uiRoot) {
    return;
  }

  const store = new KaleidoscopeStore();

  try {
    const engine = new KaleidoscopeEngine(canvas, store);
    const ui = new AppUI(uiRoot, store, engine);
    engine.start();

    window.__mangekyo = { store, engine, ui };

    window.addEventListener('beforeunload', () => {
      ui.destroy();
      engine.destroy();
    });
  } catch (err) {
    console.error('[Mangekyo] Initialization failed:', err);
    if (fallbackMessage && err instanceof Error && err.message) {
      fallbackMessage.textContent = err.message;
    }
    if (fallbackOverlay) {
      fallbackOverlay.hidden = false;
    }
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
