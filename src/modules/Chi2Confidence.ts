export type ConfidenceSigma = 1 | 2 | 3;

export interface Chi2ConfidenceThreshold {
  sigma: ConfidenceSigma;
  deltaChi2: number;
  confidenceLevel: number;
}

// Two-sided Gaussian-equivalent confidence levels for conventional 1σ, 2σ, 3σ.
const GAUSSIAN_CONFIDENCE_LEVELS: Record<ConfidenceSigma, number> = {
  1: 0.6826894921370859,
  2: 0.9544997361036416,
  3: 0.9973002039367398,
};

function logGamma(z: number): number {
  const coefficients = [
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const shifted = z - 1;
  let sum = 0.99999999999980993;
  for (let i = 0; i < coefficients.length; i++) sum += coefficients[i] / (shifted + i + 1);
  const t = shifted + coefficients.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(sum);
}

/** Regularized lower incomplete gamma P(a, x), the chi-square CDF after substitution. */
function regularizedGammaP(a: number, x: number): number {
  if (x <= 0) return 0;
  const logScale = -x + a * Math.log(x) - logGamma(a);
  const epsilon = 1e-14;
  const maxIterations = 10_000;

  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    let denominator = a;
    for (let i = 1; i <= maxIterations; i++) {
      denominator += 1;
      term *= x / denominator;
      sum += term;
      if (Math.abs(term) <= Math.abs(sum) * epsilon) break;
    }
    return Math.max(0, Math.min(1, sum * Math.exp(logScale)));
  }

  // Continued fraction for Q(a, x), then P = 1 - Q.
  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / Math.max(Math.abs(b), tiny) * Math.sign(b || 1);
  let fraction = d;
  for (let i = 1; i <= maxIterations; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const step = d * c;
    fraction *= step;
    if (Math.abs(step - 1) <= epsilon) break;
  }
  const q = Math.exp(logScale) * fraction;
  return Math.max(0, Math.min(1, 1 - q));
}

export function chiSquareConfidenceLevel(deltaChi2: number, degreesOfFreedom: number): number {
  if (!Number.isFinite(deltaChi2) || deltaChi2 < 0 || !Number.isInteger(degreesOfFreedom) || degreesOfFreedom < 1) {
    return Number.NaN;
  }
  return regularizedGammaP(degreesOfFreedom / 2, deltaChi2 / 2);
}

function chiSquareQuantile(confidenceLevel: number, degreesOfFreedom: number): number {
  let lower = 0;
  let upper = Math.max(1, degreesOfFreedom);
  while (chiSquareConfidenceLevel(upper, degreesOfFreedom) < confidenceLevel) upper *= 2;
  for (let i = 0; i < 100; i++) {
    const midpoint = (lower + upper) / 2;
    if (chiSquareConfidenceLevel(midpoint, degreesOfFreedom) < confidenceLevel) lower = midpoint;
    else upper = midpoint;
  }
  return (lower + upper) / 2;
}

/** Shared thresholds and the confidence levels represented by their stored Δχ² values. */
export function getChi2ConfidenceThresholds(degreesOfFreedom: number): Chi2ConfidenceThreshold[] {
  if (!Number.isInteger(degreesOfFreedom) || degreesOfFreedom < 1 || degreesOfFreedom > 9) return [];
  return ([1, 2, 3] as const).map((sigma) => {
    // Keep the established two-decimal threshold presentation while deriving it
    // from the exact Gaussian-equivalent confidence quantile for this dimension.
    const deltaChi2 = Number(chiSquareQuantile(GAUSSIAN_CONFIDENCE_LEVELS[sigma], degreesOfFreedom).toFixed(2));
    return {
      sigma,
      deltaChi2,
      confidenceLevel: chiSquareConfidenceLevel(deltaChi2, degreesOfFreedom),
    };
  });
}
