export interface LeastSquaresParameter {
  name: string;
  value: number;
  min: number;
  max: number;
  fit: boolean;
}

export interface LeastSquaresProgress {
  iteration: number;
  maxIterations: number;
  chi2: number;
}

export interface LeastSquaresResult {
  values: Record<string, number>;
  chi2: number;
  iterations: number;
  converged: boolean;
  stopped: boolean;
  message: string;
}

type ResidualFunction = (values: Record<string, number>) => number[];

function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (!Number.isFinite(a[pivot][col]) || Math.abs(a[pivot][col]) < 1e-18) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const divisor = a[col][col];
    for (let j = col; j <= n; j++) a[col][j] /= divisor;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = col; j <= n; j++) a[row][j] -= factor * a[col][j];
    }
  }
  const result = a.map((row) => row[n]);
  return result.every(Number.isFinite) ? result : null;
}

function chiSquare(residuals: number[]): number {
  let sum = 0;
  for (const residual of residuals) {
    if (!Number.isFinite(residual)) return Number.POSITIVE_INFINITY;
    sum += residual * residual;
  }
  return sum;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function buildNormalEquations(
  parameters: LeastSquaresParameter[],
  scales: number[],
  values: Record<string, number>,
  residuals: number[],
  residualFunction: ResidualFunction
): { normal: number[][]; gradient: number[] } | null {
  const m = parameters.length;
  const n = residuals.length;
  const jacobian = Array.from({ length: n }, () => new Array<number>(m).fill(0));
  for (let col = 0; col < m; col++) {
    const parameter = parameters[col];
    const p = values[parameter.name];
    const h = Math.max(scales[col] * 1e-4, Math.abs(p) * 1e-7, 1e-10);
    const plusValue = Math.min(parameter.max, p + h);
    const minusValue = Math.max(parameter.min, p - h);
    const span = (plusValue - minusValue) / scales[col];
    if (span <= 0) continue;
    const plus = { ...values, [parameter.name]: plusValue };
    const minus = { ...values, [parameter.name]: minusValue };
    const rPlus = residualFunction(plus);
    const rMinus = residualFunction(minus);
    if (rPlus.length !== n || rMinus.length !== n) return null;
    for (let row = 0; row < n; row++) {
      jacobian[row][col] = (rPlus[row] - rMinus[row]) / span;
    }
  }
  const normal = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  const gradient = new Array<number>(m).fill(0);
  for (let i = 0; i < m; i++) {
    for (let row = 0; row < n; row++) gradient[i] += jacobian[row][i] * residuals[row];
    for (let j = i; j < m; j++) {
      let sum = 0;
      for (let row = 0; row < n; row++) sum += jacobian[row][i] * jacobian[row][j];
      normal[i][j] = normal[j][i] = sum;
    }
  }
  if ([...gradient, ...normal.flat()].some((value) => !Number.isFinite(value))) return null;
  return { normal, gradient };
}

/** Scaled Levenberg–Marquardt with projected bound handling and adaptive damping. */
export async function minimizeBoundedLeastSquares(
  parameters: LeastSquaresParameter[],
  residualFunction: ResidualFunction,
  options: {
    maxIterations?: number;
    isCancelled?: () => boolean;
    onProgress?: (progress: LeastSquaresProgress) => void;
    yieldControl?: () => Promise<void>;
  } = {}
): Promise<LeastSquaresResult> {
  const maxIterations = options.maxIterations ?? 200;
  const allValues: Record<string, number> = {};
  for (const parameter of parameters) allValues[parameter.name] = parameter.value;
  const free = parameters.filter((parameter) => parameter.fit);
  for (const parameter of free) {
    if (!Number.isFinite(parameter.min) || !Number.isFinite(parameter.max) || parameter.min > parameter.max) {
      return { values: allValues, chi2: Infinity, iterations: 0, converged: false, stopped: false, message: `Invalid bounds for ${parameter.name}.` };
    }
    allValues[parameter.name] = clamp(parameter.value, parameter.min, parameter.max);
  }
  let residuals = residualFunction(allValues);
  let currentChi2 = chiSquare(residuals);
  if (!Number.isFinite(currentChi2)) {
    return { values: allValues, chi2: currentChi2, iterations: 0, converged: false, stopped: false, message: 'The initial model produced invalid residuals.' };
  }
  if (!free.length) {
    return { values: allValues, chi2: currentChi2, iterations: 0, converged: true, stopped: false, message: 'No free parameters; evaluated the fixed model.' };
  }
  if (residuals.length < free.length) {
    return { values: allValues, chi2: currentChi2, iterations: 0, converged: false, stopped: false, message: 'There must be at least as many selected fit bins as free parameters.' };
  }

  const scales = free.map((parameter) => Math.max(
    Math.abs(allValues[parameter.name]),
    (parameter.max - parameter.min) * 1e-3,
    1e-8
  ));
  let damping = 1e-3;
  let iterations = 0;
  let converged = false;
  let stopped = false;
  let noImprovement = 0;

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    if (options.isCancelled?.()) {
      stopped = true;
      break;
    }
    iterations = iteration + 1;
    const equations = buildNormalEquations(free, scales, allValues, residuals, residualFunction);
    if (!equations) break;
    const { normal, gradient } = equations;
    const projectedGradient = gradient.map((value, i) => {
      const parameter = free[i];
      const p = allValues[parameter.name];
      const tolerance = Math.max(1e-9, scales[i] * 1e-6);
      if (p <= parameter.min + tolerance && value > 0) return 0;
      if (p >= parameter.max - tolerance && value < 0) return 0;
      return value;
    });
    const gradientNorm = Math.max(...projectedGradient.map((value, i) => Math.abs(value) / Math.max(1, Math.sqrt(normal[i][i]))));
    if (gradientNorm < 1e-6) {
      converged = true;
      break;
    }

    let accepted = false;
    let acceptedStepNorm = 0;
    for (let attempt = 0; attempt < 18; attempt++) {
      const damped = normal.map((row, i) => row.map((value, j) =>
        value + (i === j ? damping * Math.max(normal[i][i], 1e-12) : 0)
      ));
      const step = solveLinearSystem(damped, projectedGradient.map((value) => -value));
      if (!step) {
        damping *= 10;
        continue;
      }
      for (let i = 0; i < free.length; i++) {
        const parameter = free[i];
        const p = allValues[parameter.name];
        const tolerance = Math.max(1e-9, scales[i] * 1e-6);
        if ((p <= parameter.min + tolerance && gradient[i] > 0) ||
            (p >= parameter.max - tolerance && gradient[i] < 0)) step[i] = 0;
      }
      const candidate = { ...allValues };
      for (let i = 0; i < free.length; i++) {
        const parameter = free[i];
        candidate[parameter.name] = clamp(
          allValues[parameter.name] + step[i] * scales[i],
          parameter.min,
          parameter.max
        );
      }
      const candidateResiduals = residualFunction(candidate);
      const candidateChi2 = chiSquare(candidateResiduals);
      if (candidateChi2 < currentChi2) {
        const improvement = currentChi2 - candidateChi2;
        acceptedStepNorm = Math.max(...free.map((parameter, i) =>
          Math.abs(candidate[parameter.name] - allValues[parameter.name]) / scales[i]
        ));
        Object.assign(allValues, candidate);
        residuals = candidateResiduals;
        currentChi2 = candidateChi2;
        damping = Math.max(1e-12, damping / 3);
        accepted = true;
        noImprovement = improvement <= 1e-10 * (1 + currentChi2) ? noImprovement + 1 : 0;
        if (acceptedStepNorm < 1e-7 || improvement <= 1e-8 * (1 + currentChi2) || noImprovement >= 3) converged = true;
        break;
      }
      damping = Math.min(1e18, damping * 10);
    }

    options.onProgress?.({ iteration: iterations, maxIterations, chi2: currentChi2 });
    if (converged) break;
    if (!accepted && damping >= 1e18) {
      converged = gradientNorm < 1e-5;
      break;
    }
    await (options.yieldControl?.() ?? Promise.resolve());
  }
  if (!converged && !stopped) {
    const equations = buildNormalEquations(free, scales, allValues, residuals, residualFunction);
    if (equations) {
      const projectedNorm = Math.max(...equations.gradient.map((value, i) => {
        const parameter = free[i];
        const p = allValues[parameter.name];
        const tolerance = Math.max(1e-9, scales[i] * 1e-6);
        const projected = (p <= parameter.min + tolerance && value > 0) ||
          (p >= parameter.max - tolerance && value < 0) ? 0 : value;
        return Math.abs(projected) / Math.max(1, Math.sqrt(equations.normal[i][i]));
      }));
      converged = projectedNorm < 1e-4;
    }
  }
  const message = stopped
    ? 'Fit stopped. The best parameters found so far are shown.'
    : converged
      ? 'Fit converged.'
      : `Fit did not converge within ${maxIterations} iterations.`;
  return { values: allValues, chi2: currentChi2, iterations, converged, stopped, message };
}
