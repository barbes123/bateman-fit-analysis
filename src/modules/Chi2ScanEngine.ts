import {
  Chi2ScanAxis,
  Chi2ScanEstimate,
  Chi2ScanProgress,
  Chi2ScanResult,
  ParameterState,
  PhysicsModelDefinition,
  RebinnedHistogram,
} from '../types/analysis';
import { FittingEngine } from './FittingEngine';
import { ParameterManager } from './ParameterManager';
import {
  evaluateChiSquare,
  prepareChiSquareData,
  PreparedChiSquareData,
} from './ChiSquare';

export const CHI2_CONFIDENCE_THRESHOLDS: Record<
  number,
  Array<{ sigma: 1 | 2 | 3; deltaChi2: number }>
> = {
  1: [
    { sigma: 1, deltaChi2: 1.0 },
    { sigma: 2, deltaChi2: 4.0 },
    { sigma: 3, deltaChi2: 9.0 },
  ],
  2: [
    { sigma: 1, deltaChi2: 2.3 },
    { sigma: 2, deltaChi2: 6.18 },
    { sigma: 3, deltaChi2: 11.83 },
  ],
  3: [
    { sigma: 1, deltaChi2: 3.53 },
    { sigma: 2, deltaChi2: 8.02 },
    { sigma: 3, deltaChi2: 14.16 },
  ],
};

export interface Chi2ScanSliceInput {
  sliceId: string;
  label: string;
  histogram: RebinnedHistogram;
}

export interface RunChi2ScanOptions {
  optimizeMap: boolean;
  isCancelled?: () => boolean;
  onProgress?: (progress: Chi2ScanProgress) => void;
  yieldControl?: () => Promise<void>;
  yieldEveryEvaluations?: number;
  maxIterations?: number;
}

function axisPointCount(parameter: ParameterState): number {
  const { min, max, scanStep } = parameter;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
    throw new Error(`Invalid scan range for ${parameter.label}.`);
  }
  if (!Number.isFinite(scanStep) || scanStep <= 0) {
    throw new Error(`Scan step for ${parameter.label} must be a positive finite number.`);
  }
  if (min === max) return 1;

  const quotient = (max - min) / scanStep;
  if (!Number.isFinite(quotient) || quotient > Number.MAX_SAFE_INTEGER - 1) {
    throw new Error(`Scan grid for ${parameter.label} is too large to represent safely.`);
  }
  const nearestInteger = Math.round(quotient);
  const dividesRange = Math.abs(quotient - nearestInteger) <=
    1e-10 * Math.max(1, Math.abs(quotient));
  const regularIntervals = dividesRange ? nearestInteger : Math.floor(quotient);
  return regularIntervals + 1 + (dividesRange ? 0 : 1);
}

function axisValues(parameter: ParameterState): number[] {
  const count = axisPointCount(parameter);
  if (count === 1) return [parameter.min];

  const quotient = (parameter.max - parameter.min) / parameter.scanStep;
  const nearestInteger = Math.round(quotient);
  const dividesRange = Math.abs(quotient - nearestInteger) <=
    1e-10 * Math.max(1, Math.abs(quotient));
  const regularIntervals = dividesRange ? nearestInteger : Math.floor(quotient);
  const values = new Array<number>(count);
  for (let i = 0; i <= regularIntervals; i++) {
    values[i] = parameter.min + i * parameter.scanStep;
  }
  // Keep the configured step for regular intervals and append the exact endpoint
  // as a shorter final interval when the range is not evenly divisible.
  values[count - 1] = parameter.max;
  return values;
}

function selectedParameters(parameters: ParameterState[]): ParameterState[] {
  const selected = parameters.filter((parameter) => parameter.scan);
  if (selected.length === 0) {
    throw new Error('Select at least one parameter for the χ² scan.');
  }
  return selected;
}

export function estimateChi2Scan(
  parameters: ParameterState[],
  sliceCount: number
): Chi2ScanEstimate {
  try {
    if (sliceCount === 0) throw new Error('No map histograms are available to scan.');
    const selected = selectedParameters(parameters);
    const axisPointCounts = selected.map(axisPointCount);
    const totalGridPoints = axisPointCounts.reduce((product, count) => product * count, 1);
    if (!Number.isSafeInteger(totalGridPoints)) {
      throw new Error('The total scan grid is too large to represent safely.');
    }
    if (!Number.isSafeInteger(sliceCount) || sliceCount < 0) {
      throw new Error('The number of map slices is invalid.');
    }
    const totalEvaluations = totalGridPoints * sliceCount;
    if (!Number.isSafeInteger(totalEvaluations)) {
      throw new Error('The total number of slice evaluations is too large to represent safely.');
    }
    return {
      dimensions: selected.length,
      axisPointCounts,
      totalGridPoints,
      totalEvaluations,
    };
  } catch (error) {
    return {
      dimensions: 0,
      axisPointCounts: [],
      totalGridPoints: 0,
      totalEvaluations: 0,
      error: error instanceof Error ? error.message : 'Invalid χ² scan settings.',
    };
  }
}

function decodeGridIndex(index: number, shape: number[]): number[] {
  const coordinates = new Array<number>(shape.length);
  let remainder = index;
  for (let dimension = shape.length - 1; dimension >= 0; dimension--) {
    coordinates[dimension] = remainder % shape[dimension];
    remainder = Math.floor(remainder / shape[dimension]);
  }
  return coordinates;
}

function makeAxes(parameters: ParameterState[]): { axes: Chi2ScanAxis[]; values: number[][] } {
  const selected = selectedParameters(parameters);
  const values = selected.map(axisValues);
  return {
    axes: selected.map((parameter, index) => ({
      name: parameter.name,
      label: parameter.label,
      kind: parameter.kind,
      unit: parameter.unit,
      values: values[index],
    })),
    values,
  };
}

function* gridIndices(shape: number[]): Generator<number[]> {
  const total = shape.reduce((product, count) => product * count, 1);
  for (let index = 0; index < total; index++) yield decodeGridIndex(index, shape);
}

function createSliceResult(
  slice: Chi2ScanSliceInput,
  totalGridPoints: number,
  profileParameterNames: string[]
) {
  const optimizedValues = Object.fromEntries(
    profileParameterNames.map((name) => [name, new Float64Array(totalGridPoints).fill(Number.NaN)])
  );
  return {
    sliceId: slice.sliceId,
    label: slice.label,
    chi2: new Float64Array(totalGridPoints).fill(Number.NaN),
    deltaChi2: new Float64Array(totalGridPoints).fill(Number.NaN),
    ...(profileParameterNames.length > 0 ? { optimizedValues } : {}),
  };
}

export async function runChi2Scan(
  slices: Chi2ScanSliceInput[],
  model: PhysicsModelDefinition,
  parameters: ParameterState[],
  options: RunChi2ScanOptions
): Promise<Chi2ScanResult> {
  if (slices.length === 0) throw new Error('No map histograms are available to scan.');

  const { axes, values: axisValuesByParameter } = makeAxes(parameters);
  const selectedNames = new Set(axes.map((axis) => axis.name));
  const selectedByName = new Map(axes.map((axis, index) => [axis.name, index]));
  const shape = axes.map((axis) => axis.values.length);
  const totalGridPoints = shape.reduce((product, count) => product * count, 1);
  const totalEvaluations = totalGridPoints * slices.length;
  if (!Number.isSafeInteger(totalGridPoints) || !Number.isSafeInteger(totalEvaluations)) {
    throw new Error('The χ² scan grid is too large to represent safely.');
  }

  const profileParameterNames = options.optimizeMap
    ? parameters.filter((parameter) => parameter.fit && !selectedNames.has(parameter.name))
      .map((parameter) => parameter.name)
    : [];
  const sliceResults = slices.map((slice) =>
    createSliceResult(slice, totalGridPoints, profileParameterNames)
  );
  // Rebinning and fit-range masking have already happened in MapManager. Prepare
  // the weighted data once per histogram, not once per grid point.
  const preparedData: PreparedChiSquareData[] = slices.map((slice) =>
    prepareChiSquareData(slice.histogram)
  );
  if (preparedData.every((data) => data.x.length === 0)) {
    throw new Error('No map histograms contain bins in the selected fit range.');
  }

  let completedEvaluations = 0;
  let minimumChi2 = Number.POSITIVE_INFINITY;
  let minimumSliceIndex = -1;
  let minimumGridIndex = -1;
  const yieldEvery = Math.max(1, options.yieldEveryEvaluations ?? 8);

  const indicesIterator = gridIndices(shape);
  for (let gridIndex = 0; gridIndex < totalGridPoints; gridIndex++) {
    if (options.isCancelled?.()) break;
    const coordinates = indicesIterator.next().value as number[];
    const gridParameters = new Map<string, number>();
    axes.forEach((axis, dimension) => {
      gridParameters.set(axis.name, axisValuesByParameter[dimension][coordinates[dimension]]);
    });

    for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex++) {
      if (options.isCancelled?.()) break;
      const pointParameters = parameters.map((parameter) => {
        const dimension = selectedByName.get(parameter.name);
        if (dimension === undefined) return { ...parameter };
        return {
          ...parameter,
          value: gridParameters.get(parameter.name)!,
          fit: false,
        };
      });
      const parameterRecord = ParameterManager.toRecord(pointParameters);
      let chi2: number;
      let optimized: Record<string, number> | undefined;

      if (options.optimizeMap) {
        const fit = await FittingEngine.optimizePreparedChi2(
          preparedData[sliceIndex],
          model,
          pointParameters,
          {
            isCancelled: options.isCancelled,
            onProgress: (progress) => options.onProgress?.({
              completedEvaluations,
              totalEvaluations,
              gridIndex,
              sliceIndex,
              optimizationIteration: progress.iteration,
              maxIterations: progress.maxIterations,
              chi2: progress.chi2,
            }),
            yieldControl: options.yieldControl,
            maxIterations: options.maxIterations,
          }
        );
        chi2 = fit.chi2;
        optimized = fit.values;
      } else {
        chi2 = preparedData[sliceIndex].x.length > 0
          ? evaluateChiSquare(preparedData[sliceIndex], model, parameterRecord)
          : Number.POSITIVE_INFINITY;
      }

      const sliceResult = sliceResults[sliceIndex];
      sliceResult.chi2[gridIndex] = chi2;
      if (sliceResult.optimizedValues && optimized) {
        for (const name of profileParameterNames) {
          sliceResult.optimizedValues[name][gridIndex] = optimized[name] ?? Number.NaN;
        }
      }
      if (chi2 < minimumChi2) {
        minimumChi2 = chi2;
        minimumSliceIndex = sliceIndex;
        minimumGridIndex = gridIndex;
      }

      completedEvaluations++;
      options.onProgress?.({
        completedEvaluations,
        totalEvaluations,
        gridIndex,
        sliceIndex,
      });
      if (completedEvaluations % yieldEvery === 0) {
        await (options.yieldControl?.() ?? Promise.resolve());
      }
    }
    if (options.isCancelled?.()) break;
  }

  const status = options.isCancelled?.() ? 'cancelled' : 'complete';
  const globalMinimum = minimumSliceIndex >= 0
    ? (() => {
        const pointCoordinates = decodeGridIndex(minimumGridIndex, shape);
        const parameterValues = Object.fromEntries(axes.map((axis, dimension) => [
          axis.name,
          axis.values[pointCoordinates[dimension]],
        ]));
        const selectedSliceResult = sliceResults[minimumSliceIndex];
        const optimizedValues = selectedSliceResult.optimizedValues
          ? Object.fromEntries(profileParameterNames.map((name) => [
              name,
              selectedSliceResult.optimizedValues![name][minimumGridIndex],
            ]))
          : undefined;
        return {
          chi2: minimumChi2,
          sliceIndex: minimumSliceIndex,
          sliceId: slices[minimumSliceIndex].sliceId,
          gridIndex: minimumGridIndex,
          parameterValues,
          ...(optimizedValues ? { optimizedValues } : {}),
        };
      })()
    : null;

  for (const slice of sliceResults) {
    for (let index = 0; index < slice.chi2.length; index++) {
      const chi2 = slice.chi2[index];
      if (Number.isFinite(chi2) && globalMinimum) {
        slice.deltaChi2[index] = chi2 - globalMinimum.chi2;
      }
    }
  }

  const thresholds = CHI2_CONFIDENCE_THRESHOLDS[axes.length] ?? [];
  return {
    mode: options.optimizeMap ? 'profile' : 'fixed',
    axes,
    dimensions: axes.length,
    gridShape: shape,
    slices: sliceResults,
    globalMinimum,
    confidenceThresholds: thresholds.map((threshold) => ({ ...threshold })),
    totalGridPoints,
    totalEvaluations,
    completedEvaluations,
    status,
  };
}
