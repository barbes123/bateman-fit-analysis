import { Matrix, pseudoInverse } from 'ml-matrix';
import {
  FitParameterResult,
  FitStatisticsResult,
  ParameterState,
  PhysicsModelDefinition,
  RebinnedHistogram,
} from '../types/analysis';
import { getParameterLimitHit, ParameterManager } from './ParameterManager';

function hasWellConditionedColumns(info: number[][]): boolean {
  if (info.length === 0) return true;
  const diag = info.map((row, i) => row[i]);
  if (diag.some((v) => !Number.isFinite(v) || v <= 1e-24)) return false;
  const a = info.map((row, i) =>
    row.map((v, j) => v / Math.sqrt(diag[i] * diag[j]))
  );
  const n = a.length;
  for (let sweep = 0; sweep < 50 * n * n; sweep++) {
    let p = 0;
    let q = 0;
    let largest = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (Math.abs(a[i][j]) > largest) {
          largest = Math.abs(a[i][j]);
          p = i;
          q = j;
        }
      }
    }
    if (largest < 1e-12) break;
    const angle = 0.5 * Math.atan2(2 * a[p][q], a[q][q] - a[p][p]);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const app = c * c * a[p][p] - 2 * s * c * a[p][q] + s * s * a[q][q];
    const aqq = s * s * a[p][p] + 2 * s * c * a[p][q] + c * c * a[q][q];
    for (let k = 0; k < n; k++) {
      if (k !== p && k !== q) {
        const akp = c * a[k][p] - s * a[k][q];
        const akq = s * a[k][p] + c * a[k][q];
        a[k][p] = a[p][k] = akp;
        a[k][q] = a[q][k] = akq;
      }
    }
    a[p][p] = app;
    a[q][q] = aqq;
    a[p][q] = a[q][p] = 0;
  }
  const eigenvalues = a.map((row, i) => row[i]);
  const largest = Math.max(...eigenvalues);
  return largest > 0 && Math.min(...eigenvalues) > largest * 1e-10;
}

export const Statistics = {
  /**
   * Compute Chi-square, degrees of freedom, parameter uncertainties,
   * covariance matrix, and correlation matrix from weighted Jacobian (J^T W J)^(-1)
   * using ml-matrix.
   */
  compute(
    histogram: RebinnedHistogram,
    model: PhysicsModelDefinition,
    parameters: ParameterState[]
  ): { statistics: FitStatisticsResult; parameterResults: FitParameterResult[] } {
    const xFit: number[] = [];
    const yFit: number[] = [];
    const errFit: number[] = [];

    for (let i = 0; i < histogram.xSeconds.length; i++) {
      if (histogram.inFitRange[i]) {
        xFit.push(histogram.xSeconds[i]);
        yFit.push(histogram.y[i]);
        errFit.push(Math.max(1e-6, histogram.err[i]));
      }
    }

    const paramRecord = ParameterManager.toRecord(parameters);
    const modelVals = model.evaluate(xFit, paramRecord).total;

    let chi2 = 0;
    for (let i = 0; i < xFit.length; i++) {
      const r = (yFit[i] - modelVals[i]) / errFit[i];
      chi2 += r * r;
    }

    const freeParams = parameters.filter((p) => p.fit);
    const nData = xFit.length;
    const nFree = freeParams.length;
    const dof = Math.max(0, nData - nFree);
    const reducedChi2 = dof > 0 ? chi2 / dof : 0;

    let covarianceMatrix: number[][] = [];
    let correlationMatrix: number[][] = [];
    const freeUncertainties = new Map<string, number>();
    let uncertaintiesReliable = nFree === 0;
    let uncertaintyMessage: string | null = null;
    const boundParameters = freeParams.filter((parameter) => getParameterLimitHit(parameter));

    if (nFree > 0 && nData >= nFree) {
      // Build weighted Jacobian matrix J (nData x nFree) via central finite differences
      const jRows: number[][] = Array.from({ length: nData }, () =>
        new Array<number>(nFree).fill(0)
      );

      for (let col = 0; col < nFree; col++) {
        const p = freeParams[col];
        const eps = Math.max(1e-6, Math.abs(p.value) * 1e-5);
        const plusValue = Math.min(p.max, p.value + eps);
        const minusValue = Math.max(p.min, p.value - eps);
        const delta = plusValue - minusValue;
        const plusParams = { ...paramRecord, [p.name]: plusValue };
        const minusParams = { ...paramRecord, [p.name]: minusValue };
        const yPlus = model.evaluate(xFit, plusParams).total;
        const yMinus = model.evaluate(xFit, minusParams).total;

        for (let row = 0; row < nData; row++) {
          const deriv = delta > 0 ? (yPlus[row] - yMinus[row]) / delta : 0;
          jRows[row][col] = deriv / errFit[row];
        }
      }

      try {
        const J = new Matrix(jRows);
        const info = J.transpose().mmul(J);
        const jacobianReliable = hasWellConditionedColumns(info.to2DArray());
        uncertaintiesReliable = jacobianReliable && boundParameters.length === 0;
        const cov = pseudoInverse(info);
        // Scale covariance by reduced chi-square if > 1 (or standard 1.0 for Poisson errors)
        covarianceMatrix = cov.to2DArray();

        correlationMatrix = Array.from({ length: nFree }, (_, i) =>
          Array.from({ length: nFree }, (__, j) => {
            const denom = Math.sqrt(
              Math.max(1e-24, covarianceMatrix[i][i] * covarianceMatrix[j][j])
            );
            const val = covarianceMatrix[i][j] / denom;
            return Math.max(-1, Math.min(1, val));
          })
        );

        for (let i = 0; i < nFree; i++) {
          const sigma = Math.sqrt(Math.max(0, covarianceMatrix[i][i]));
          const parameter = freeParams[i];
          if (jacobianReliable && !getParameterLimitHit(parameter) && Number.isFinite(sigma)) {
            freeUncertainties.set(parameter.name, sigma);
          }
        }
        if (!jacobianReliable) {
          uncertaintyMessage = 'Uncertainties are unreliable: the fitted parameters are not independently identifiable from these data.';
        } else if (boundParameters.length > 0) {
          const labels = boundParameters.map((parameter) => {
            const limit = getParameterLimitHit(parameter);
            return `${parameter.label} (${limit} limit)`;
          });
          uncertaintyMessage = `Uncertainty is unavailable for ${labels.join(', ')}; other free-parameter uncertainties are shown where calculable.`;
        }
      } catch {
        covarianceMatrix = Array.from({ length: nFree }, () =>
          new Array<number>(nFree).fill(0)
        );
        correlationMatrix = Array.from({ length: nFree }, (_, i) =>
          Array.from({ length: nFree }, (__, j) => (i === j ? 1 : 0))
        );
        uncertaintiesReliable = false;
        uncertaintyMessage = 'Uncertainties could not be calculated from the fit Jacobian.';
      }
    } else if (nFree > 0) {
      uncertaintiesReliable = false;
      uncertaintyMessage = 'Uncertainties are unavailable: there are fewer fit bins than free parameters.';
    }

    const parameterResults: FitParameterResult[] = parameters.map((p) => ({
      name: p.name,
      label: p.label,
      kind: p.kind,
      initialValue: p.initialValue,
      value: p.value,
      uncertainty: p.fit ? (freeUncertainties.get(p.name) ?? null) : null,
      fixed: !p.fit,
      limitHit: getParameterLimitHit(p),
    }));

    return {
      statistics: {
        chi2,
        dof,
        reducedChi2,
        dataPoints: nData,
        freeParameters: nFree,
        parameterNames: freeParams.map((p) => p.name),
        covarianceMatrix,
        correlationMatrix,
        uncertaintiesReliable,
        uncertaintyMessage,
      },
      parameterResults,
    };
  },
};
