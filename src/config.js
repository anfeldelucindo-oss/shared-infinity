// Project-level fractal and rendering configuration.
const CENTER = {
  re: -0.756901205059,
  im: 0.06685600552832986,
};

const INITIAL_SPAN = 3.2;
const GLOBAL_EPOCH_MS = Date.UTC(2020, 0, 1, 0, 0, 0);
/** Normal mode: multiply wall-clock elapsed since GLOBAL_EPOCH_MS (1 = real time). No mouse. */
const TIME_SPEED = 120;

/**
 * In debug mode: scroll time to the end, or press R to snapshot. Saved to localStorage.
 * When re / im / span are all set, JOURNEY flies here (see JOURNEY timeline).
 *
 * Fields: re / im = view center in the plane (c = re + i·im). span = square view width
 * (zoom depth). Escape ratio is not stored here—it is only a runtime health signal.
 */
const RECORDED_DESTINATION = {
  re: -0.7606099770838683,
  im: 0.08139549453416281,
  span: 3.1184157334704196e-9,
};

/**
 * Scripted flight. If RECORDED_DESTINATION is complete: stay on that (re, im) and only zoom span from originSpan → recorded span.
 * Otherwise: pan from origin to CENTER while zooming toward targetSpan.
 *
 * useRealWorldTimeline: progress by wall clock from wallStart to +wallArrivalYears (e.g. 100 years).
 * wallStartIso: ISO 8601 instant for t=0; null + useRealWorldTimeline → first page load is saved in localStorage.
 * useRealWorldTimeline false: compressed demo over durationSec seconds.
 */
const JOURNEY = {
  enabled: true,
  useRealWorldTimeline: true,
  wallStartIso: null,
  wallArrivalYears: 100,
  durationSec: 120,
  origin: { re: 0, im: 0 },
  originSpan: INITIAL_SPAN,
  /** Used only when RECORDED_DESTINATION is incomplete (null fields). */
  targetSpan: 0.00035,
};
// Exponential zoom; in debug mode (D) scrub simulated time with the mouse wheel.
const ZOOM_RATE_PER_DAY = 0.00028;
/** Debug: simulated seconds added per wheel deltaY unit (typical notch ≈ 100). ~0.2 days per notch. */
const DEBUG_SCROLL_TIME_SENSITIVITY_SEC = 17000;
/** Floor for adaptive zoom; must be ≤ deepest RECORDED_DESTINATION.span you want to honor. */
const MIN_SPAN = 1e-10;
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
