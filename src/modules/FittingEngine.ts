import {
  FitResult,
  ParameterState,
  PhysicsModelDefinition,
  RebinnedHistogram,
  TimeUnitId,
} from '../types/analysis';
import { ParameterManager } from './ParameterManager';
import { Statistics } from './Statistics';
import { UnitManager } from './UnitManager';
import {
  LeastSquaresProgress,
  LeastSquaresResult,
  minimizeBoundedLeastSquares,
} from './BoundedLeastSquares';
import {
  evaluateChiSquareResiduals,
  prepareChiSquareData,
  PreparedChiSquareData,
} from './ChiSquare';

interface OptimizeChiSquareOptions {
  isCancelled?: () => boolean;
  onProgress?: (progress: LeastSquaresProgress) => void;
  yieldControl?: () => Promise<void>;
  maxIterations?: number;
}

/**
 * FittingEngine module (Stage 1: Preview & Architecture Scaffold).
 *
 * All model evaluations and statistical Jacobian calculations run in canonical
 * seconds (`histogram.xSeconds` and canonical `parameters`), then `curveX` is
 * projected into the active display unit (`unit`) so switching display units
 * never mutates underlying physics parameters or fit results.
 */
export const FittingEngine = {
  evaluatePreview(
    histogram: RebinnedHistogram,
    model: PhysicsModelDefinition,
    parameters: ParameterState[],
    unit: TimeUnitId = 's',
    statusMessage = 'Preview uses the current parameter values.'
  ): FitResult {
    const paramRecord = ParameterManager.toRecord(parameters);

    const xMinSec =
      histogram.xSeconds.length > 0
        ? histogram.xSeconds[0] - 0.5 * histogram.binWidthSeconds
        : 0;
    const xMaxSec =
      histogram.xSeconds.length > 0
        ? histogram.xSeconds[histogram.xSeconds.length - 1] +
          0.5 * histogram.binWidthSeconds
        : 20;

    // Dense 500-point grid in canonical seconds for smooth theoretical curve rendering
    const gridCount = 500;
    const curveXSeconds = new Array<number>(gridCount);
    const curveX = new Array<number>(gridCount);
    const stepSec = (xMaxSec - xMinSec) / Math.max(1, gridCount - 1);
    for (let i = 0; i < gridCount; i++) {
      const tSec = xMinSec + i * stepSec;
      curveXSeconds[i] = tSec;
      curveX[i] = UnitManager.fromSeconds(tSec, unit);
    }

    const curveEval = model.evaluate(curveXSeconds, paramRecord);
    const binEval = model.evaluate(histogram.xSeconds, paramRecord);
    const { statistics, parameterResults } = Statistics.compute(
      histogram,
      model,
      parameters
    );

    return {
      status: 'preview',
      message: statistics.uncertaintyMessage
        ? `${statusMessage} ${statistics.uncertaintyMessage}`
        : statusMessage,
      iterations: 0,
      parameterResults,
      statistics,
      curveX,
      curveEval,
      binEval,
    };
  },

  async optimizeChi2(
    histogram: RebinnedHistogram,
    model: PhysicsModelDefinition,
    parameters: ParameterState[],
    options: OptimizeChiSquareOptions = {}
  ): Promise<LeastSquaresResult> {
    return this.optimizePreparedChi2(
      prepareChiSquareData(histogram),
      model,
      parameters,
      options
    );
  },

  async optimizePreparedChi2(
    data: PreparedChiSquareData,
    model: PhysicsModelDefinition,
    parameters: ParameterState[],
    options: OptimizeChiSquareOptions = {}
  ): Promise<LeastSquaresResult> {
    const values = ParameterManager.toRecord(parameters);
    if (data.x.length === 0) {
      return {
        values,
        chi2: Number.POSITIVE_INFINITY,
        iterations: 0,
        converged: false,
        stopped: false,
        message: 'No histogram bins are selected in the fit range.',
      };
    }
    return minimizeBoundedLeastSquares(
      parameters,
      (record) => evaluateChiSquareResiduals(data, model, record),
      options
    );
  },

  async runFit(
    histogram: RebinnedHistogram,
    model: PhysicsModelDefinition,
    parameters: ParameterState[],
    unit: TimeUnitId = 's',
    options: {
      isCancelled?: () => boolean;
      onProgress?: (progress: LeastSquaresProgress) => void;
      yieldControl?: () => Promise<void>;
      maxIterations?: number;
    } = {}
  ): Promise<FitResult> {
    const chiSquareData = prepareChiSquareData(histogram);
    const baseResult = (status: FitResult['status'], message: string, iterations = 0, values = parameters) => ({
      ...this.evaluatePreview(histogram, model, values, unit, message),
      status,
      iterations,
    });
    if (!chiSquareData.x.length) {
      return baseResult('error', 'Fit failed: no histogram bins are selected in the fit range.');
    }

    const optimized = await this.optimizePreparedChi2(
      chiSquareData,
      model,
      parameters,
      options
    );
    const fittedParameters = parameters.map((parameter) => ({
      ...parameter,
      // Fixed parameter values are deliberately copied verbatim.
      value: parameter.fit ? optimized.values[parameter.name] : parameter.value,
    }));
    const status: FitResult['status'] = optimized.stopped
      ? 'stopped'
      : optimized.converged
        ? 'converged'
        : Number.isFinite(optimized.chi2) ? 'max-iterations' : 'error';
    const message = `${optimized.message} χ² = ${optimized.chi2.toPrecision(6)} after ${optimized.iterations} iterations.`;
    return baseResult(status, message, optimized.iterations, fittedParameters);
  },
};
