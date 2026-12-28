import zlib from 'node:zlib';
import { expect, test } from '@playwright/test';

/**
 * Create a small valid RGBA PNG buffer in memory (no fixture file needed).
 */
function createSamplePngBuffer(width = 32, height = 32) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function makeChunk(type, data) {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter type None
    for (let x = 0; x < width; x += 1) {
      const idx = rowStart + 1 + x * 4;
      raw[idx] = Math.round((x / (width - 1)) * 255);
      raw[idx + 1] = Math.round((y / (height - 1)) * 255);
      raw[idx + 2] = 220;
      raw[idx + 3] = 255;
    }
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function attachRuntimeGuards(page) {
  const pageErrors = [];
  const consoleErrors = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  return {
    async installCspListener() {
      await page.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', (e) => {
          window.__cspViolations.push({
            directive: e.violatedDirective,
            blockedURI: e.blockedURI,
          });
        });
      });
    },
    async assertClean() {
      const cspViolations = await page.evaluate(
        () => window.__cspViolations || []
      );
      expect(pageErrors, 'Unexpected uncaught page errors').toEqual([]);
      expect(consoleErrors, 'Unexpected console.error logs').toEqual([]);
      expect(cspViolations, 'Unexpected CSP violations').toEqual([]);
    },
  };
}

async function waitAnimationFrames(page, count = 4) {
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let remaining = n;
        const step = () => {
          remaining -= 1;
          if (remaining <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count
  );
}

async function wakeDock(page) {
  const dock = page.locator('#floating-dock');
  await page.evaluate(() => {
    window.dispatchEvent(new MouseEvent('mousemove'));
    const el = document.getElementById('floating-dock');
    if (el) {
      el.dispatchEvent(new MouseEvent('mouseenter'));
    }
  });
  await expect(dock).not.toHaveClass(/is-hidden/);
  await expect
    .poll(() =>
      dock.evaluate((el) => {
        const style = getComputedStyle(el);
        return style.pointerEvents === 'auto' && Number(style.opacity) > 0.9;
      })
    )
    .toBe(true);
}

test.describe('Mangekyo Web E2E smoke tests', () => {
  test('boots cleanly, compiles WebGL2 shaders, and renders non-blank frames without CSP or runtime errors', async ({
    page,
  }) => {
    const guards = attachRuntimeGuards(page);
    await guards.installCspListener();

    await page.goto('/');
    await expect(page.locator('#kaleidoscope-canvas')).toBeVisible();
    await expect(page.locator('#fallback-overlay')).toBeHidden();

    await waitAnimationFrames(page, 3);

    const webglHealth = await page.evaluate(() => {
      const app = window.__mangekyo;
      if (!app || !app.engine || !app.engine._renderer) {
        return { initialized: false };
      }
      const renderer = app.engine._renderer;
      const gl = renderer.gl;
      const programNames = Object.keys(renderer.programs || {});
      return {
        initialized: true,
        glError: gl.getError(),
        noErrorConst: gl.NO_ERROR,
        programCount: programNames.length,
        canvasWidth: app.engine._canvas.width,
        canvasHeight: app.engine._canvas.height,
        isRunning: app.engine._running,
      };
    });

    expect(webglHealth.initialized).toBe(true);
    expect(webglHealth.isRunning).toBe(true);
    expect(webglHealth.programCount).toBeGreaterThanOrEqual(5);
    expect(webglHealth.canvasWidth).toBeGreaterThan(0);
    expect(webglHealth.canvasHeight).toBeGreaterThan(0);
    expect(webglHealth.glError).toBe(webglHealth.noErrorConst);

    // Verify the composited WebGL2 canvas actually contains non-black rendered pixels
    const canvasPng = await page.locator('#kaleidoscope-canvas').screenshot();
    const pixelStats = await page.evaluate(async (base64Png) => {
      const img = new Image();
      img.src = `data:image/png;base64,${base64Png}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, 64, 64);
      const { data } = ctx.getImageData(0, 0, 64, 64);
      let brightPixels = 0;
      let maxLuminance = 0;
      for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (lum > 18) brightPixels += 1;
        if (lum > maxLuminance) maxLuminance = lum;
      }
      return { brightPixels, maxLuminance };
    }, canvasPng.toString('base64'));

    expect(pixelStats.brightPixels).toBeGreaterThan(20);
    expect(pixelStats.maxLuminance).toBeGreaterThan(40);

    await guards.assertClean();
  });

  test('dock controls, settings tabs, theme presets, mirror modes, and sliders update state cleanly', async ({
    page,
  }) => {
    const guards = attachRuntimeGuards(page);
    await guards.installCspListener();

    await page.goto('/');
    await waitAnimationFrames(page, 2);
    await wakeDock(page);

    // Toggle auto-rotate from the floating dock
    const autoRotateBtn = page.locator('#btn-auto-rotate');
    const initialAutoRotate = await autoRotateBtn.getAttribute('aria-pressed');
    await autoRotateBtn.click();
    await expect(autoRotateBtn).toHaveAttribute(
      'aria-pressed',
      initialAutoRotate === 'true' ? 'false' : 'true'
    );

    // Switch cell mode from dock
    await page.locator('#btn-cell-dry').click();
    await expect(page.locator('#btn-cell-dry')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(
      await page.evaluate(() => window.__mangekyo.store.getState().cellMode)
    ).toBe('dry');

    // Trigger shake
    await page.locator('#btn-shake').click();

    // Open settings panel
    await page.locator('#btn-settings').click();
    await expect(page.locator('#settings-panel')).toHaveAttribute(
      'aria-hidden',
      'false'
    );

    // Apply "Stained Glass" theme preset (3-mirror, dry)
    await page.locator('#theme-card-stained-glass').click();
    await expect(page.locator('#theme-card-stained-glass')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    const themeState = await page.evaluate(() =>
      window.__mangekyo.store.getState()
    );
    expect(themeState.themeId).toBe('stained-glass');
    expect(themeState.mirrorSystem).toBe('3-mirror');
    expect(themeState.cellMode).toBe('dry');

    // Switch to Optics tab and toggle between 2-mirror and 3-mirror options
    await page.locator('#tab-optics').click();
    await expect(page.locator('#panel-optics')).toBeVisible();

    await page.locator('#btn-mirror-2').click();
    await expect(page.locator('#mirror-two-section')).toBeVisible();
    await expect(page.locator('#mirror-three-section')).toBeHidden();
    await page.locator('#btn-mirror-points-8').click();
    await expect(page.locator('#btn-mirror-points-8')).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    await page.locator('#btn-mirror-3').click();
    await expect(page.locator('#mirror-three-section')).toBeVisible();
    await page.locator('#btn-triangle-right3060').click();
    await expect(page.locator('#btn-triangle-right3060')).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // Switch to Materials & Light tab and exercise sliders & palette randomization
    await page.locator('#tab-material').click();
    await expect(page.locator('#panel-material')).toBeVisible();

    await page.locator('#slider-bead-count').fill('48');
    await expect(page.locator('#val-bead-count')).toHaveText('48 個');

    await page.locator('#slider-light-kelvin').fill('7500');
    await expect(page.locator('#val-light-kelvin')).toHaveText('7500K');

    const prevPalette = await page.evaluate(() =>
      window.__mangekyo.store.getState().palette.join(',')
    );
    await page.locator('#btn-randomize-palette').click();
    const nextPalette = await page.evaluate(() =>
      window.__mangekyo.store.getState().palette.join(',')
    );
    expect(nextPalette).not.toBe(prevPalette);

    await waitAnimationFrames(page, 2);
    const glError = await page.evaluate(() => {
      const gl = window.__mangekyo.engine._renderer.gl;
      return gl.getError() === gl.NO_ERROR;
    });
    expect(glError).toBe(true);

    await guards.assertClean();
  });

  test('keyboard shortcuts and canvas drag rotation work without errors', async ({
    page,
  }) => {
    const guards = attachRuntimeGuards(page);
    await guards.installCspListener();

    await page.goto('/');
    await waitAnimationFrames(page, 2);

    // Space toggles auto-rotate
    const beforeSpace = await page.evaluate(
      () => window.__mangekyo.store.getState().autoRotate
    );
    await page.keyboard.press('Space');
    const afterSpace = await page.evaluate(
      () => window.__mangekyo.store.getState().autoRotate
    );
    expect(afterSpace).toBe(!beforeSpace);

    // Pause auto-rotate so drag rotation delta is isolated
    if (afterSpace) {
      await page.keyboard.press('Space');
    }

    // R triggers shake
    await page.keyboard.press('r');

    // Escape closes an open settings panel
    await wakeDock(page);
    await page.locator('#btn-settings').click();
    await expect(page.locator('#settings-panel')).toHaveAttribute(
      'aria-hidden',
      'false'
    );
    await page.keyboard.press('Escape');
    await expect(page.locator('#settings-panel')).toHaveAttribute(
      'aria-hidden',
      'true'
    );

    // Circular drag on the canvas rotates the barrel
    const canvasBox = await page.locator('#kaleidoscope-canvas').boundingBox();
    expect(canvasBox).not.toBeNull();
    const cx = canvasBox.x + canvasBox.width / 2;
    const cy = canvasBox.y + canvasBox.height / 2;
    const radius = Math.min(canvasBox.width, canvasBox.height) * 0.25;

    const angleBefore = await page.evaluate(
      () => window.__mangekyo.engine._barrelAngle
    );
    await page.mouse.move(cx + radius, cy);
    await page.mouse.down();
    await page.mouse.move(cx + radius * 0.7, cy + radius * 0.7, { steps: 5 });
    await page.mouse.move(cx, cy + radius, { steps: 5 });
    await page.mouse.up();
    await waitAnimationFrames(page, 2);

    const angleAfter = await page.evaluate(
      () => window.__mangekyo.engine._barrelAngle
    );
    expect(Math.abs(angleAfter - angleBefore)).toBeGreaterThan(0.05);

    await guards.assertClean();
  });

  test('custom image upload works in both chip and background modes and clears cleanly', async ({
    page,
  }) => {
    const guards = attachRuntimeGuards(page);
    await guards.installCspListener();

    await page.goto('/');
    await waitAnimationFrames(page, 2);

    await wakeDock(page);
    await page.locator('#btn-settings').click();
    await page.locator('#tab-material').click();

    await page.locator('#input-custom-image').setInputFiles({
      name: 'sample-glass.png',
      mimeType: 'image/png',
      buffer: createSamplePngBuffer(32, 32),
    });

    await expect(page.locator('#custom-image-preview-row')).toBeVisible();
    await expect(page.locator('#custom-image-name')).toHaveText(
      'sample-glass.png'
    );
    await expect
      .poll(() =>
        page.evaluate(
          () => Boolean(window.__mangekyo.store.getState().customImageUrl)
        )
      )
      .toBe(true);

    // Background blend mode reveals blend slider
    await page.locator('#btn-image-mode-bg').click();
    await expect(page.locator('#group-custom-image-blend')).toBeVisible();
    await waitAnimationFrames(page, 2);

    // Switch back to glass chip mode
    await page.locator('#btn-image-mode-chip').click();
    await expect(page.locator('#group-custom-image-blend')).toBeHidden();
    await waitAnimationFrames(page, 2);

    // Clear custom image
    await page.locator('#btn-clear-custom-image').click();
    await expect(page.locator('#custom-image-preview-row')).toBeHidden();
    expect(
      await page.evaluate(
        () => window.__mangekyo.store.getState().customImageUrl
      )
    ).toBeNull();

    const glOk = await page.evaluate(() => {
      const gl = window.__mangekyo.engine._renderer.gl;
      return gl.getError() === gl.NO_ERROR;
    });
    expect(glOk).toBe(true);

    await guards.assertClean();
  });

  test('shows fallback overlay cleanly when WebGL2 is unavailable', async ({
    page,
  }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message || String(err)));

    await page.addInitScript(() => {
      const originalGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function patchedGetContext(
        type,
        ...args
      ) {
        if (type === 'webgl2') {
          return null;
        }
        return originalGetContext.call(this, type, ...args);
      };
    });

    await page.goto('/');

    await expect(page.locator('#fallback-overlay')).toBeVisible();
    await expect(page.locator('#fallback-message')).toContainText(/WebGL2/i);
    expect(pageErrors).toEqual([]);
  });
});
