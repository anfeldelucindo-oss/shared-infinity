// Project-level fractal and rendering configuration.
const CENTER = {
  re: -0.7453,
  im: 0.1127,
};

const INITIAL_SPAN = 3.2;
const GLOBAL_EPOCH_MS = Date.UTC(2020, 0, 1, 0, 0, 0);
// Exponential zoom; in debug mode (D) scrub simulated time with the mouse wheel.
const ZOOM_RATE_PER_DAY = 0.00028;
/** Debug: simulated seconds added per wheel deltaY unit (typical notch ≈ 100). ~0.2 days per notch. */
const DEBUG_SCROLL_TIME_SENSITIVITY_SEC = 17000;
const MIN_SPAN = 2e-6;
const AUTO_AVOID_INTERIOR = {
  enabled: true,
  minEscapeRatio: 0.11,
  relaxEscapeRatio: 0.2,
  zoomOutStrength: 0.65,
  relaxPerFrame: 0.99,
};

// Every frame: aim the view at a boundary-derived target. Target and step are
// deterministic from (viewCenter, span, canvas, maxIter) and span delta (zoom step).
const BOUNDARY_AIM = {
  enabled: true,
  boundaryWeightPower: 2.65,
  minBoundaryWeightSum: 1e-9,
  // Step ~ stepFactor * zoomStepScale * distance, capped by maxStepFactor * span.
  stepFactor: 2.4,
  maxStepFactor: 0.14,
  // When the frame zooms out, span increases — still nudge toward boundary, weaker.
  zoomOutStepScale: 0.04,
  maxDriftSpanMultiple: 6.5,
  // 8 directions at fixed radius fractions of span; uses same maxIter as the frame.
  fallbackRadiusFractions: [0.12, 0.2, 0.28, 0.36],
};

/**
 * In debug mode: scroll time to the end, or press R to snapshot. Saved to localStorage.
 * Copy here for a future slow zoom toward this target (null until filled).
 */
const RECORDED_DESTINATION = {
  re: null,
  im: null,
  span: null,
};

const CINEMATIC_MODE = true;
const CINEMATIC = {
  palettePeriodSec: 180,
  saturationBase: 1.06,
  saturationPulseAmp: 0.08,
  saturationPulsePeriodSec: 120,
  exposureComp: 1.0,
  vignetteStrength: 0.22,
  grainStrength: 0.02,
};
