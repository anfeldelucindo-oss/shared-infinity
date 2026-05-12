// Project-level fractal and rendering configuration.
const CENTER = {
  re: -0.7453,
  im: 0.1127,
};

const INITIAL_SPAN = 3.2;
const GLOBAL_EPOCH_MS = Date.UTC(2020, 0, 1, 0, 0, 0);
const ZOOM_RATE_PER_DAY = 0.00085;
const MIN_SPAN = 2e-6;
const AUTO_AVOID_INTERIOR = {
  enabled: true,
  minEscapeRatio: 0.11,
  relaxEscapeRatio: 0.2,
  zoomOutStrength: 0.65,
  relaxPerFrame: 0.99,
};
const AUTO_CENTER_EDGE = {
  enabled: true,
  targetEscapeRatio: 0.18,
  deadZone: 0.02,
  driftStrength: 0.18,
  maxStepFactor: 0.015,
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
