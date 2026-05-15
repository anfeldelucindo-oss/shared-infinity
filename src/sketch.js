// --- Mandelbrot global-time zoom: debug path = wheel time + cursor-centered zoom; normal = boundary aim. ---
const DEBUG_YEARS = 1000;
const DEBUG_RANGE_SECONDS = DEBUG_YEARS * 365 * 24 * 60 * 60;

const LS_KEY_RECORDED_DESTINATION = "shared-infinity-recorded-destination-v1";
const LS_KEY_JOURNEY_WALL_START = "mandelbrot-journey-wall-start-v1";

let debugMode = false;
let debugStartElapsedSeconds = 0;
/** Simulated extra seconds in debug (0 … DEBUG_RANGE_SECONDS), driven by mouse wheel. */
let debugScrollOffsetSeconds = 0;
let adaptiveMinSpan = MIN_SPAN;
let lastEscapeRatio = 0;
let viewCenter = { re: CENTER.re, im: CENTER.im };
/** Previous frame span — drives zoom-step-scaled boundary aim. */
let prevSpan = NaN;
/** Last payload written when debug scrub reaches the end (for overlay + localStorage). */
let recordedDestinationSnapshot = null;

let journeyWallStartMs = 0;
let journeyPostEnd = false;
let journeyEndWallMs = 0;
/** Wall seconds from journeyWallStartMs to arrival (set when t first reaches 1). */
let journeyArrivalElapsedSec = 0;

function setup() {
  pixelDensity(1);

  // Square canvas avoids clipping in editor panes.
  const side = Math.min(windowWidth, windowHeight);
  createCanvas(side, side);
  noSmooth();

  journeyPostEnd = false;
  journeyArrivalElapsedSec = 0;
  if (typeof JOURNEY !== "undefined" && JOURNEY.enabled) {
    if (JOURNEY.useRealWorldTimeline) {
      let startMs;
      if (JOURNEY.wallStartIso && String(JOURNEY.wallStartIso).trim()) {
        const parsed = Date.parse(String(JOURNEY.wallStartIso).trim());
        startMs = Number.isFinite(parsed) ? parsed : Date.now();
      } else {
        try {
          const raw = localStorage.getItem(LS_KEY_JOURNEY_WALL_START);
          if (raw != null) {
            const n = Number(raw);
            startMs = Number.isFinite(n) ? n : Date.now();
          } else {
            startMs = Date.now();
            localStorage.setItem(LS_KEY_JOURNEY_WALL_START, String(startMs));
          }
        } catch (e) {
          startMs = Date.now();
        }
      }
      journeyWallStartMs = startMs;
    } else {
      journeyWallStartMs = Date.now();
    }

    if (recordedDestinationComplete()) {
      const d = getJourneyDestination();
      viewCenter.re = d.re;
      viewCenter.im = d.im;
    } else {
      viewCenter.re = JOURNEY.origin.re;
      viewCenter.im = JOURNEY.origin.im;
    }
  }

  recordedDestinationSnapshot = loadRecordedDestinationFromStorage();

  const snippetTa = document.getElementById("debug-overlay-snippet");
  if (snippetTa) {
    snippetTa.addEventListener("focus", () => snippetTa.select());
  }
}

function draw() {
  loadPixels();

  const now = Date.now();
  const journeyActive =
    typeof JOURNEY !== "undefined" && JOURNEY.enabled && !debugMode;
  const journeyDurMs =
    journeyActive && typeof JOURNEY !== "undefined"
      ? JOURNEY.useRealWorldTimeline
        ? Math.max(JOURNEY.wallArrivalYears ?? 100, 1e-12) * 365.25 * 86400 * 1000
        : Math.max(JOURNEY.durationSec ?? 120, 1e-6) * 1000
      : 1;
  const journeyTravelT = journeyActive
    ? constrain((now - journeyWallStartMs) / journeyDurMs, 0, 1)
    : 1;
  if (journeyActive && journeyTravelT >= 1 && !journeyPostEnd) {
    journeyEndWallMs = now;
    journeyPostEnd = true;
    journeyArrivalElapsedSec = (journeyEndWallMs - journeyWallStartMs) / 1000;
    const dest = getJourneyDestination();
    viewCenter.re = dest.re;
    viewCenter.im = dest.im;
  }

  const journeyInMotion = journeyActive && journeyTravelT < 1;

  // Global-clock elapsed time (or scripted journey / debug).
  const elapsedSeconds = getElapsedSeconds();
  const elapsedDays = elapsedSeconds / 86400;

  let rawSpan;
  if (journeyInMotion) {
    const e = easeInOutCubic(journeyTravelT);
    const dest = getJourneyDestination();
    rawSpan = Math.exp(
      lerp(Math.log(JOURNEY.originSpan), Math.log(dest.span), e)
    );
    if (recordedDestinationComplete()) {
      viewCenter.re = dest.re;
      viewCenter.im = dest.im;
    } else {
      viewCenter.re = lerp(JOURNEY.origin.re, dest.re, e);
      viewCenter.im = lerp(JOURNEY.origin.im, dest.im, e);
    }
  } else if (journeyActive && journeyPostEnd) {
    const dest = getJourneyDestination();
    const u = Math.max(0, elapsedSeconds - journeyArrivalElapsedSec);
    rawSpan =
      dest.span * Math.exp(-ZOOM_RATE_PER_DAY * (u / 86400));
  } else {
    rawSpan = INITIAL_SPAN * Math.exp(-ZOOM_RATE_PER_DAY * elapsedDays);
  }

  const span = debugMode ? rawSpan : Math.max(rawSpan, adaptiveMinSpan);

  if (
    debugMode &&
    Number.isFinite(prevSpan) &&
    prevSpan > 0 &&
    Math.abs(span - prevSpan) > prevSpan * 1e-15
  ) {
    recenterViewForSpanChange(prevSpan, span);
  }

  const minRe = viewCenter.re - span * 0.5;
  const maxRe = viewCenter.re + span * 0.5;
  const minIm = viewCenter.im - span * 0.5;
  const maxIm = viewCenter.im + span * 0.5;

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
  let boundarySumRe = 0;
  let boundarySumIm = 0;
  let boundarySumW = 0;

  const aimEnabled = BOUNDARY_AIM.enabled && !debugMode && !journeyInMotion;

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
        if (aimEnabled) {
          const tIter = iter / maxIter;
          const w =
            tIter > 0
              ? Math.pow(tIter, BOUNDARY_AIM.boundaryWeightPower)
              : 0;
          boundarySumRe += cRe * w;
          boundarySumIm += cIm * w;
          boundarySumW += w;
        }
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
    if (!journeyInMotion && !debugMode) {
      updateAdaptiveZoom(escapeRatio, span);
    }

    let zoomStepScale = 0;
    if (Number.isFinite(prevSpan) && prevSpan > 0) {
      const rel = (prevSpan - span) / prevSpan;
      zoomStepScale =
        rel > 0 ? rel : BOUNDARY_AIM.zoomOutStepScale * Math.min(1, Math.abs(rel));
    }

    if (aimEnabled && Number.isFinite(prevSpan) && zoomStepScale > 0) {
      const target = deterministicBoundaryTarget(
        span,
        maxIter,
        boundarySumRe,
        boundarySumIm,
        boundarySumW
      );
      if (target) {
        applyBoundaryAim(span, zoomStepScale, target.re, target.im);
      }
    }
  }

  prevSpan = span;

  if (debugMode && sampleCount > 0) {
    const off = debugScrollOffsetSeconds;
    if (off >= DEBUG_RANGE_SECONDS - 1) {
      persistRecordedDestination(viewCenter.re, viewCenter.im, span, off);
    }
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
    syncDebugHtmlOverlay(span);
  } else {
    hideDebugHtmlOverlay();
  }
}

/** Escape iteration count for c; returns maxIter if bounded. */
function mandelEscapeIter(cRe, cIm, maxIter) {
  let zRe = 0;
  let zIm = 0;
  let iter = 0;
  while (iter < maxIter) {
    const zRe2 = zRe * zRe;
    const zIm2 = zIm * zIm;
    if (zRe2 + zIm2 > 4) return iter;
    zIm = 2 * zRe * zIm + cIm;
    zRe = zRe2 - zIm2 + cRe;
    iter++;
  }
  return maxIter;
}

/**
 * Deterministic angle in [0, 2π) from (viewCenter, span) — no wall clock.
 */
function deterministicProbeAngle(viewCenter, span) {
  const s =
    Math.sin(
      viewCenter.re * 912.071 +
        viewCenter.im * 418.263 +
        (span > 0 ? INITIAL_SPAN / span : 0) * 0.017
    ) * 43758.5453123;
  return TWO_PI * (s - Math.floor(s));
}

/**
 * When the image is nearly all interior, pick the escaped sample closest to the
 * boundary (highest iter) along a fixed family of rays — still deterministic.
 */
function fallbackBoundaryFromProbes(viewCenter, span, maxIter) {
  const base = deterministicProbeAngle(viewCenter, span);
  let bestRe = NaN;
  let bestIm = NaN;
  let bestIter = -1;
  const fracs = BOUNDARY_AIM.fallbackRadiusFractions;
  for (let k = 0; k < 8; k++) {
    const ang = base + (k * TWO_PI) / 8;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    for (let fi = 0; fi < fracs.length; fi++) {
      const r = span * fracs[fi];
      const cRe = viewCenter.re + r * ca;
      const cIm = viewCenter.im + r * sa;
      const it = mandelEscapeIter(cRe, cIm, maxIter);
      if (it < maxIter && it > bestIter) {
        bestIter = it;
        bestRe = cRe;
        bestIm = cIm;
      }
    }
  }
  if (bestIter < 0) return null;
  return { re: bestRe, im: bestIm };
}

function deterministicBoundaryTarget(
  span,
  maxIter,
  boundarySumRe,
  boundarySumIm,
  boundarySumW
) {
  if (boundarySumW >= BOUNDARY_AIM.minBoundaryWeightSum) {
    return {
      re: boundarySumRe / boundarySumW,
      im: boundarySumIm / boundarySumW,
    };
  }
  return fallbackBoundaryFromProbes(viewCenter, span, maxIter);
}

function recordedDestinationComplete() {
  const r = RECORDED_DESTINATION;
  if (!r) return false;
  return (
    typeof r.re === "number" &&
    Number.isFinite(r.re) &&
    typeof r.im === "number" &&
    Number.isFinite(r.im) &&
    typeof r.span === "number" &&
    Number.isFinite(r.span) &&
    r.span > 0
  );
}

/** End of JOURNEY: recorded framing if set, otherwise CENTER + JOURNEY.targetSpan. */
function getJourneyDestination() {
  if (recordedDestinationComplete()) {
    return {
      re: RECORDED_DESTINATION.re,
      im: RECORDED_DESTINATION.im,
      span: RECORDED_DESTINATION.span,
    };
  }
  const fallbackSpan =
    typeof JOURNEY !== "undefined" && typeof JOURNEY.targetSpan === "number"
      ? JOURNEY.targetSpan
      : 0.00035;
  return { re: CENTER.re, im: CENTER.im, span: fallbackSpan };
}

/** Drift clamp anchor: recorded destination when present, else CENTER. */
function getAnchorCenter() {
  if (recordedDestinationComplete()) {
    return { re: RECORDED_DESTINATION.re, im: RECORDED_DESTINATION.im };
  }
  return { re: CENTER.re, im: CENTER.im };
}

function clampViewCenterDrift(span) {
  const anchor = getAnchorCenter();
  const maxD = BOUNDARY_AIM.maxDriftSpanMultiple * span;
  let dx = viewCenter.re - anchor.re;
  let dy = viewCenter.im - anchor.im;
  const d = Math.hypot(dx, dy);
  if (d > maxD && d > 0) {
    const s = maxD / d;
    dx *= s;
    dy *= s;
    viewCenter.re = anchor.re + dx;
    viewCenter.im = anchor.im + dy;
  }
}

function applyBoundaryAim(span, zoomStepScale, targetRe, targetIm) {
  if (zoomStepScale <= 0) return;
  const vx = targetRe - viewCenter.re;
  const vy = targetIm - viewCenter.im;
  const dist = Math.hypot(vx, vy);
  if (dist < span * 1e-10) return;

  const rawStep = BOUNDARY_AIM.stepFactor * zoomStepScale * dist;
  const step = Math.min(BOUNDARY_AIM.maxStepFactor * span, rawStep);
  const ux = vx / dist;
  const uy = vy / dist;
  viewCenter.re += ux * step;
  viewCenter.im += uy * step;
  clampViewCenterDrift(span);
}

/**
 * Keep the complex point under the mouse fixed when span changes (zoom follows cursor).
 */
function recenterViewForSpanChange(spanOld, spanNew) {
  const w = Math.max(width, 1);
  const h = Math.max(height, 1);
  const mx = constrain(mouseX, 0, w - 1);
  const my = constrain(mouseY, 0, h - 1);

  const minRe0 = viewCenter.re - spanOld * 0.5;
  const maxRe0 = viewCenter.re + spanOld * 0.5;
  const minIm0 = viewCenter.im - spanOld * 0.5;
  const maxIm0 = viewCenter.im + spanOld * 0.5;
  const cRe = map(mx, 0, w, minRe0, maxRe0);
  const cIm = map(my, 0, h, maxIm0, minIm0);

  viewCenter.re = cRe + spanNew * 0.5 - (mx / w) * spanNew;
  viewCenter.im = cIm - spanNew * 0.5 + (my / h) * spanNew;
}

function loadRecordedDestinationFromStorage() {
  try {
    const raw = localStorage.getItem(LS_KEY_RECORDED_DESTINATION);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (
      typeof o.re === "number" &&
      Number.isFinite(o.re) &&
      typeof o.im === "number" &&
      Number.isFinite(o.im) &&
      typeof o.span === "number" &&
      Number.isFinite(o.span)
    ) {
      return o;
    }
  } catch (e) {
    /* ignore */
  }
  return null;
}

function persistRecordedDestination(re, im, span, debugOffsetSec) {
  const payload = {
    re,
    im,
    span,
    debugOffsetSec,
    debugYears: DEBUG_YEARS,
    recordedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(LS_KEY_RECORDED_DESTINATION, JSON.stringify(payload));
    recordedDestinationSnapshot = payload;
  } catch (e) {
    recordedDestinationSnapshot = payload;
  }
  console.log(
    "[shared-infinity] recorded destination → paste into RECORDED_DESTINATION in config.js:",
    { re, im, span }
  );
}

function hashNoise(x, y, t) {
  const n = Math.sin(x * 127.1 + y * 311.7 + t * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

function windowResized() {
  const side = Math.min(windowWidth, windowHeight);
  resizeCanvas(side, side);
}

function mouseWheel(event) {
  if (!debugMode) return;
  if (mouseX < 0 || mouseX > width || mouseY < 0 || mouseY > height) return;

  const delta =
    typeof event.deltaY === "number"
      ? event.deltaY
      : (event.delta || 0);
  // Scroll down (positive deltaY) → forward in simulated time → zoom in.
  const next = constrain(
    debugScrollOffsetSeconds + delta * DEBUG_SCROLL_TIME_SENSITIVITY_SEC,
    0,
    DEBUG_RANGE_SECONDS
  );
  debugScrollOffsetSeconds = next;
  return false;
}

function keyPressed() {
  if (key === "d" || key === "D") {
    debugMode = !debugMode;
    adaptiveMinSpan = MIN_SPAN;
    if (debugMode) {
      debugStartElapsedSeconds = Math.max(0, (Date.now() - GLOBAL_EPOCH_MS) / 1000);
      debugScrollOffsetSeconds = 0;
      prevSpan = NaN;
      viewCenter.re = CENTER.re;
      viewCenter.im = CENTER.im;
    }
  } else if (debugMode && (key === "r" || key === "R")) {
    const es = getElapsedSeconds();
    const rawSpan = INITIAL_SPAN * Math.exp(-(ZOOM_RATE_PER_DAY * es) / 86400);
    const s = rawSpan;
    persistRecordedDestination(viewCenter.re, viewCenter.im, s, debugScrollOffsetSeconds);
  }
}

function getElapsedSeconds() {
  if (debugMode) {
    return debugStartElapsedSeconds + debugScrollOffsetSeconds;
  }
  if (typeof JOURNEY !== "undefined" && JOURNEY.enabled) {
    if (!journeyPostEnd) {
      return Math.max(0, (Date.now() - journeyWallStartMs) / 1000);
    }
    return (
      journeyArrivalElapsedSec +
      (Math.max(0, Date.now() - journeyEndWallMs) / 1000) * TIME_SPEED
    );
  }
  const realSec = Math.max(0, (Date.now() - GLOBAL_EPOCH_MS) / 1000);
  return realSec * TIME_SPEED;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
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

function hideDebugHtmlOverlay() {
  const root = document.getElementById("debug-overlay");
  if (!root) return;
  root.classList.add("hidden");
  root.setAttribute("aria-hidden", "true");
}

function formatRecordedDestinationSnippet(re, im, spanVal) {
  return `re: ${re},\nim: ${im},\nspan: ${spanVal},`;
}

function syncDebugHtmlOverlay(span) {
  const root = document.getElementById("debug-overlay");
  const statusEl = document.getElementById("debug-status");
  const ta = document.getElementById("debug-overlay-snippet");
  if (!root || !statusEl || !ta) return;

  root.classList.remove("hidden");
  root.setAttribute("aria-hidden", "false");

  const rec = recordedDestinationSnapshot;
  const liveSnippet = formatRecordedDestinationSnippet(
    viewCenter.re,
    viewCenter.im,
    span
  );

  const statusLines = [
    "Wheel on canvas = simulated time · zoom pivots under cursor",
    `Sim offset: ${(debugScrollOffsetSeconds / 86400).toFixed(1)} d / ${DEBUG_YEARS * 365} d max`,
    `View re: ${viewCenter.re.toFixed(12)}`,
    `View im: ${viewCenter.im.toFixed(12)}`,
    `Span: ${span.toExponential(3)}`,
    `Escape ratio: ${lastEscapeRatio.toFixed(3)} (diagnostic only)`,
    "",
    "Copy box = live framing (updates every frame while you scroll / move the cursor).",
  ];
  if (rec) {
    statusLines.push(
      "",
      "Last saved snapshot (R or localStorage), for reference only:",
      `  re: ${rec.re},`,
      `  im: ${rec.im},`,
      `  span: ${rec.span}`
    );
  }
  statusEl.textContent = statusLines.join("\n");

  if (ta.value !== liveSnippet) {
    ta.value = liveSnippet;
  }
}
