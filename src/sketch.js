// --- Mandelbrot global-time cinematic zoom (original center, safer envelope) ---
const DEBUG_YEARS = 100;
const DEBUG_RANGE_SECONDS = DEBUG_YEARS * 365 * 24 * 60 * 60;

let debugMode = false;
let debugTimeSlider;
let debugStartElapsedSeconds = 0;
let adaptiveMinSpan = MIN_SPAN;
let dynamicCenter = { re: CENTER.re, im: CENTER.im };
let lastEscapeRatio = 0;

function setup() {
  pixelDensity(1);

  // Square canvas avoids clipping in editor panes.
  const side = Math.min(windowWidth, windowHeight);
  createCanvas(side, side);
  noSmooth();

  debugTimeSlider = createSlider(0, DEBUG_RANGE_SECONDS, 0, 1);
  debugTimeSlider.style("width", "min(720px, calc(100vw - 32px))");
  debugTimeSlider.hide();
  positionDebugSlider();
}

function draw() {
  loadPixels();

  // Global-clock elapsed time (or simulated time in debug mode).
  const elapsedSeconds = getElapsedSeconds();
  const elapsedDays = elapsedSeconds / 86400;

  // Safer zoom envelope: exponential + floor clamp.
  const rawSpan = INITIAL_SPAN * Math.exp(-ZOOM_RATE_PER_DAY * elapsedDays);
  const span = Math.max(rawSpan, adaptiveMinSpan);

  const minRe = dynamicCenter.re - span * 0.5;
  const maxRe = dynamicCenter.re + span * 0.5;
  const minIm = dynamicCenter.im - span * 0.5;
  const maxIm = dynamicCenter.im + span * 0.5;

  // Conservative iteration ramp for stability/perf.
  const maxIter = Math.floor(140 + Math.log2(INITIAL_SPAN / span) * 11);

  const palettePhase =
    (elapsedSeconds % CINEMATIC.palettePeriodSec) / CINEMATIC.palettePeriodSec;
  const satPulse =
    CINEMATIC.saturationBase +
    CINEMATIC.saturationPulseAmp *
      Math.sin((TWO_PI * elapsedSeconds) / CINEMATIC.saturationPulsePeriodSec);

  const frameNoiseSeed = Math.floor(elapsedSeconds * 24);
  const cx = width * 0.5;
  const cy = height * 0.5;
  const radiusMax = Math.sqrt(cx * cx + cy * cy);

  let idx = 0;
  let luminanceSum = 0;
  let sampleCount = 0;
  let escapedCount = 0;
  let leftEscaped = 0;
  let rightEscaped = 0;
  let topEscaped = 0;
  let bottomEscaped = 0;

  for (let y = 0; y < height; y++) {
    const cIm = map(y, 0, height, maxIm, minIm);

    for (let x = 0; x < width; x++) {
      const cRe = map(x, 0, width, minRe, maxRe);

      let zRe = 0;
      let zIm = 0;
      let iter = 0;

      while (iter < maxIter) {
        const zRe2 = zRe * zRe;
        const zIm2 = zIm * zIm;
        if (zRe2 + zIm2 > 4) break;
        zIm = 2 * zRe * zIm + cIm;
        zRe = zRe2 - zIm2 + cRe;
        iter++;
      }

      let r;
      let g;
      let b;

      if (iter < maxIter) {
        escapedCount++;
        if (x < cx) leftEscaped++;
        else rightEscaped++;
        if (y < cy) topEscaped++;
        else bottomEscaped++;
        const mag = Math.sqrt(zRe * zRe + zIm * zIm);
        const smooth = iter + 1 - Math.log2(Math.log2(Math.max(mag, 2.0)));
        const t = smooth / maxIter;

        const hueDrift = 0.01 * elapsedDays + palettePhase;
        r = 18 + 220 * (0.5 + 0.5 * Math.sin(TWO_PI * (t + hueDrift)));
        g = 12 + 205 * (0.5 + 0.5 * Math.sin(TWO_PI * (t + 0.23 + hueDrift)));
        b = 22 + 230 * (0.5 + 0.5 * Math.sin(TWO_PI * (t + 0.46 + hueDrift)));
      } else {
        // Deep navy instead of pure black so image never appears blank.
        r = 4;
        g = 7;
        b = 16;
      }

      let outR = r;
      let outG = g;
      let outB = b;

      if (CINEMATIC_MODE) {
        const lum = 0.2126 * outR + 0.7152 * outG + 0.0722 * outB;
        outR = lum + (outR - lum) * satPulse;
        outG = lum + (outG - lum) * satPulse;
        outB = lum + (outB - lum) * satPulse;

        const dx = x - cx;
        const dy = y - cy;
        const vignetteT = Math.sqrt(dx * dx + dy * dy) / radiusMax;
        const vignette = 1.0 - CINEMATIC.vignetteStrength * Math.pow(vignetteT, 1.6);
        outR *= vignette;
        outG *= vignette;
        outB *= vignette;

        const grain =
          (hashNoise(x, y, frameNoiseSeed) - 0.5) *
          255 *
          CINEMATIC.grainStrength;
        outR += grain;
        outG += grain;
        outB += grain;
      }

      outR = constrain(outR, 0, 255);
      outG = constrain(outG, 0, 255);
      outB = constrain(outB, 0, 255);

      luminanceSum += 0.2126 * outR + 0.7152 * outG + 0.0722 * outB;
      sampleCount++;

      pixels[idx++] = outR;
      pixels[idx++] = outG;
      pixels[idx++] = outB;
      pixels[idx++] = 255;
    }
  }

  if (sampleCount > 0) {
    const escapeRatio = escapedCount / sampleCount;
    lastEscapeRatio = escapeRatio;
    updateAdaptiveZoom(escapeRatio, span);
    updateAdaptiveCenter(
      escapeRatio,
      span,
      leftEscaped,
      rightEscaped,
      topEscaped,
      bottomEscaped
    );
  }

  if (CINEMATIC_MODE && sampleCount > 0) {
    const avgLum = luminanceSum / sampleCount;
    const targetLum = 72;
    const exposure = constrain(
      Math.pow(targetLum / Math.max(avgLum, 1), 0.3) * CINEMATIC.exposureComp,
      0.82,
      1.25
    );

    for (let p = 0; p < pixels.length; p += 4) {
      pixels[p] = constrain(pixels[p] * exposure, 0, 255);
      pixels[p + 1] = constrain(pixels[p + 1] * exposure, 0, 255);
      pixels[p + 2] = constrain(pixels[p + 2] * exposure, 0, 255);
    }
  }

  updatePixels();

  if (debugMode) {
    drawDebugOverlay(elapsedSeconds, span);
  }
}

function hashNoise(x, y, t) {
  const n = Math.sin(x * 127.1 + y * 311.7 + t * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function windowResized() {
  const side = Math.min(windowWidth, windowHeight);
  resizeCanvas(side, side);
  positionDebugSlider();
}

function keyPressed() {
  if (key === "d" || key === "D") {
    debugMode = !debugMode;
    if (debugMode) {
      debugStartElapsedSeconds = Math.max(0, (Date.now() - GLOBAL_EPOCH_MS) / 1000);
      debugTimeSlider.value(0);
      debugTimeSlider.show();
      positionDebugSlider();
    } else {
      debugTimeSlider.hide();
    }
  }
}

function getElapsedSeconds() {
  if (debugMode) {
    return debugStartElapsedSeconds + Number(debugTimeSlider.value());
  }
  return Math.max(0, (Date.now() - GLOBAL_EPOCH_MS) / 1000);
}

function updateAdaptiveZoom(escapeRatio, currentSpan) {
  if (!AUTO_AVOID_INTERIOR.enabled) {
    adaptiveMinSpan = MIN_SPAN;
    return;
  }

  if (escapeRatio < AUTO_AVOID_INTERIOR.minEscapeRatio) {
    const deficit =
      (AUTO_AVOID_INTERIOR.minEscapeRatio - escapeRatio) /
      AUTO_AVOID_INTERIOR.minEscapeRatio;
    const zoomOutFactor = 1 + AUTO_AVOID_INTERIOR.zoomOutStrength * deficit;
    const targetSpan = Math.min(INITIAL_SPAN, currentSpan * zoomOutFactor);
    adaptiveMinSpan = Math.max(adaptiveMinSpan, targetSpan);
    return;
  }

  if (escapeRatio > AUTO_AVOID_INTERIOR.relaxEscapeRatio) {
    adaptiveMinSpan = Math.max(MIN_SPAN, adaptiveMinSpan * AUTO_AVOID_INTERIOR.relaxPerFrame);
  }
}

function updateAdaptiveCenter(
  escapeRatio,
  span,
  leftEscaped,
  rightEscaped,
  topEscaped,
  bottomEscaped
) {
  if (!AUTO_CENTER_EDGE.enabled) return;

  const leftRightTotal = Math.max(1, leftEscaped + rightEscaped);
  const topBottomTotal = Math.max(1, topEscaped + bottomEscaped);
  const gradX = (rightEscaped - leftEscaped) / leftRightTotal;
  const gradY = (bottomEscaped - topEscaped) / topBottomTotal;

  const ratioError = AUTO_CENTER_EDGE.targetEscapeRatio - escapeRatio;
  if (Math.abs(ratioError) < AUTO_CENTER_EDGE.deadZone) return;

  const travel = Math.min(
    AUTO_CENTER_EDGE.maxStepFactor,
    Math.abs(ratioError) * AUTO_CENTER_EDGE.driftStrength
  );

  // Move toward more escaped/color area when too dark, opposite when too bright.
  const dir = Math.sign(ratioError);
  dynamicCenter.re += span * gradX * dir * travel;
  // Positive screen Y points down, while positive imaginary axis points up.
  dynamicCenter.im -= span * gradY * dir * travel;
}

function positionDebugSlider() {
  if (!debugTimeSlider) return;
  const sliderWidth = Math.min(720, Math.max(280, windowWidth - 32));
  const x = Math.max(16, (windowWidth - sliderWidth) * 0.5);
  const y = windowHeight - 34;
  debugTimeSlider.style("width", `${sliderWidth}px`);
  debugTimeSlider.position(x, y);
}

function drawDebugOverlay(elapsedSeconds, span) {
  noStroke();
  fill(8, 12, 24, 180);
  rect(10, 10, 430, 114, 8);

  fill(235);
  textSize(14);
  text(`DEBUG: ON (press D to toggle)`, 20, 31);
  text(
    `Debug offset day: ${(Number(debugTimeSlider.value()) / 86400).toFixed(2)} / ${DEBUG_YEARS * 365}`,
    20,
    50
  );
  text(`Zoom X: ${dynamicCenter.re.toFixed(12)}`, 20, 69);
  text(`Zoom Y: ${dynamicCenter.im.toFixed(12)} | Span: ${span.toExponential(3)}`, 20, 88);
  text(`Escape ratio: ${lastEscapeRatio.toFixed(3)}`, 20, 107);
}
