import { PhysicsModelDefinition, RebinnedHistogram } from '../types/analysis';

/** Use the same minimum uncertainty in fitting, statistics, and scans. */
export const CHI_SQUARE_ERROR_FLOOR = 1e-6;

export interface PreparedChiSquareData {
  x: number[];
  y: number[];
  sigma: number[];
}

export function prepareChiSquareData(histogram: RebinnedHistogram): PreparedChiSquareData {
  const x: number[] = [];
  const y: number[] = [];
  const sigma: number[] = [];
  const length = Math.min(
    histogram.xSeconds.length,
    histogram.y.length,
    histogram.err.length,
    histogram.inFitRange.length
  );

  for (let i = 0; i < length; i++) {
    if (!histogram.inFitRange[i]) continue;
    x.push(histogram.xSeconds[i]);
    y.push(histogram.y[i]);
    sigma.push(Math.max(CHI_SQUARE_ERROR_FLOOR, histogram.err[i]));
  }

  return { x, y, sigma };
}

export function evaluateChiSquareResiduals(
  data: PreparedChiSquareData,
  model: PhysicsModelDefinition,
  parameters: Record<string, number>
): number[] {
  const modelValues = model.evaluate(data.x, parameters).total;
  return data.y.map((observed, index) =>
    ((modelValues[index] ?? Number.NaN) - observed) / data.sigma[index]
  );
}

export function chiSquareFromResiduals(residuals: number[]): number {
  let chi2 = 0;
  for (const residual of residuals) {
    if (!Number.isFinite(residual)) return Number.POSITIVE_INFINITY;
    chi2 += residual * residual;
  }
  return chi2;
}

export function evaluateChiSquare(
  data: PreparedChiSquareData,
  model: PhysicsModelDefinition,
  parameters: Record<string, number>
): number {
  return chiSquareFromResiduals(evaluateChiSquareResiduals(data, model, parameters));
}
