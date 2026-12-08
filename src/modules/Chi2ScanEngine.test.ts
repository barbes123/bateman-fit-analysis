import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ParameterState,
  PhysicsModelDefinition,
  RebinnedHistogram,
} from '../types/analysis';
import { FittingEngine } from './FittingEngine';
import {
  estimateChi2Scan,
  runChi2Scan,
} from './Chi2ScanEngine';
import type { Chi2ScanSliceInput } from './Chi2ScanEngine';
import { evaluateChiSquare, prepareChiSquareData } from './ChiSquare';

function parameter(
  name: string,
  config: Partial<ParameterState> = {}
): ParameterState {
  return {
    name,
    label: name,
    kind: 'activity',
    unit: 'counts',
    initialValue: 0,
    value: 0,
    min: 0,
    max: 4,
    fit: false,
    scan: false,
    scanStep: 2,
    ...config,
  };
}

function histogram(values: number[], error = 1): RebinnedHistogram {
  const xSeconds = values.map((_, index) => index);
  return {
    x: [...xSeconds],
    xSeconds,
    y: values,
    err: values.map(() => error),
    binWidth: 1,
    binWidthSeconds: 1,
    rebinFactor: 1,
    droppedTrailingBins: 0,
    hasPartialTrailingBin: false,
    incompleteBinPolicy: 'drop',
    uncertaintyFloor: 1,
    inFitRange: values.map(() => true),
  };
}

function constantModel(expression: (values: Record<string, number>) => number): PhysicsModelDefinition {
  return {
    id: 'test-model',
    displayName: 'Test model',
    description: 'Constant prediction for scan engine tests.',
    parameters: [],
    components: [],
    evaluate: (xValues, values) => {
      const prediction = expression(values);
      return {
        total: xValues.map(() => prediction),
        components: {},
      };
    },
  };
}

function slice(sliceId: string, values: number[]): Chi2ScanSliceInput {
  return { sliceId, label: sliceId, histogram: histogram(values) };
}

test('one-dimensional fixed scans include both endpoints and share the global minimum across slices', async () => {
  const scanParameter = parameter('p', {
    scan: true,
    min: 0,
    max: 5,
    scanStep: 2,
  });
  const result = await runChi2Scan(
    [slice('low', [1, 1]), slice('high', [5, 5])],
    constantModel((values) => values.p),
    [scanParameter],
    { optimizeMap: false }
  );

  assert.deepEqual(result.axes[0].values, [0, 2, 4, 5]);
  assert.deepEqual(result.gridShape, [4]);
  assert.equal(result.totalGridPoints, 4);
  assert.deepEqual(Array.from(result.slices[0].chi2), [2, 2, 18, 32]);
  assert.deepEqual(Array.from(result.slices[1].chi2), [50, 18, 2, 0]);
  assert.equal(result.globalMinimum?.sliceId, 'high');
  assert.equal(result.globalMinimum?.gridIndex, 3);
  assert.equal(result.globalMinimum?.chi2, 0);
  assert.equal(result.slices[0].deltaChi2[0], 2);
  assert.equal(result.slices[1].deltaChi2[3], 0);
});

test('two- and three-dimensional scans use a dimension-independent flat grid', async () => {
  const model = constantModel((values) =>
    Object.values(values).reduce((sum, value) => sum + value, 0)
  );
  const twoDimensional = [
    parameter('a', { scan: true, min: 0, max: 2, scanStep: 1 }),
    parameter('b', { scan: true, min: 0, max: 2, scanStep: 1 }),
  ];
  const twoDResult = await runChi2Scan(
    [slice('two-d', [2, 2])], model, twoDimensional, { optimizeMap: false }
  );
  assert.equal(twoDResult.dimensions, 2);
  assert.deepEqual(twoDResult.gridShape, [3, 3]);
  assert.equal(twoDResult.slices[0].chi2.length, 9);
  assert.equal(twoDResult.confidenceThresholds[0].deltaChi2, 2.3);

  const threeDimensional = [
    ...twoDimensional,
    parameter('c', { scan: true, min: 0, max: 2, scanStep: 1 }),
  ];
  const threeDResult = await runChi2Scan(
    [slice('three-d', [3, 3])], model, threeDimensional, { optimizeMap: false }
  );
  assert.equal(threeDResult.dimensions, 3);
  assert.deepEqual(threeDResult.gridShape, [3, 3, 3]);
  assert.equal(threeDResult.slices[0].chi2.length, 27);
  assert.equal(threeDResult.confidenceThresholds[0].deltaChi2, 3.53);

  const fourDimensional = [
    ...threeDimensional,
    parameter('d', { scan: true, min: 0, max: 1, scanStep: 1 }),
  ];
  const fourDResult = await runChi2Scan(
    [slice('four-d', [3, 3])], model, fourDimensional, { optimizeMap: false }
  );
  assert.equal(fourDResult.dimensions, 4);
  assert.deepEqual(fourDResult.gridShape, [3, 3, 3, 2]);
  assert.equal(fourDResult.slices[0].chi2.length, 54);
});

test('profile scans optimize nuisance parameters independently for each slice', async () => {
  const scanParameter = parameter('scan', {
    scan: true,
    min: 0,
    max: 4,
    scanStep: 2,
  });
  const nuisance = parameter('nuisance', {
    fit: true,
    min: 0,
    max: 5,
    value: 0,
    initialValue: 0,
  });
  const activeParameters = [scanParameter, nuisance];
  const before = activeParameters.map((item) => ({ ...item }));
  const result = await runChi2Scan(
    [slice('slice-a', [3, 3]), slice('slice-b', [5, 5])],
    constantModel((values) => values.scan + values.nuisance),
    activeParameters,
    { optimizeMap: true, yieldControl: async () => undefined }
  );

  assert.equal(result.mode, 'profile');
  assert.ok(result.slices[0].chi2[0] < 1e-6);
  assert.ok(result.slices[1].chi2[0] < 1e-6);
  assert.ok(Math.abs(result.slices[0].optimizedValues!.nuisance[0] - 3) < 1e-3);
  assert.ok(Math.abs(result.slices[1].optimizedValues!.nuisance[0] - 5) < 1e-3);
  assert.ok(result.globalMinimum && result.globalMinimum.chi2 < 1e-6);
  assert.deepEqual(activeParameters, before);
});

test('fixed scans leave non-scanned parameters at their active values', async () => {
  const active = [
    parameter('scan', { scan: true, min: 0, max: 0, scanStep: 1 }),
    parameter('fixed', { value: 1, initialValue: 1, fit: true }),
  ];
  const result = await runChi2Scan(
    [slice('fixed', [3, 3])],
    constantModel((values) => values.scan + values.fixed),
    active,
    { optimizeMap: false }
  );
  assert.deepEqual(Array.from(result.slices[0].chi2), [8]);
  assert.equal(active[1].value, 1);
});

test('scan progress and cancellation return a marked partial result', async () => {
  let cancelled = false;
  const progress: number[] = [];
  const result = await runChi2Scan(
    [slice('one', [0]), slice('two', [0])],
    constantModel((values) => values.p),
    [parameter('p', { scan: true, min: 0, max: 10, scanStep: 1 })],
    {
      optimizeMap: false,
      isCancelled: () => cancelled,
      yieldEveryEvaluations: 1,
      yieldControl: async () => undefined,
      onProgress: (item) => {
        progress.push(item.completedEvaluations);
        if (item.completedEvaluations === 3) cancelled = true;
      },
    }
  );

  assert.deepEqual(progress, [1, 2, 3]);
  assert.equal(result.status, 'cancelled');
  assert.equal(result.completedEvaluations, 3);
  assert.equal(result.slices[1].chi2[0], 0);
  assert.ok(Number.isNaN(result.slices[1].chi2[1]));
});

test('profile optimization observes cancellation during an optimizer run', async () => {
  let cancelled = false;
  let observedIteration = false;
  const result = await runChi2Scan(
    [slice('profile', [25, 25, 25])],
    constantModel((values) => values.scan + values.nuisance * values.nuisance),
    [
      parameter('scan', { scan: true, min: 0, max: 0, scanStep: 1 }),
      parameter('nuisance', { fit: true, min: 0, max: 10, value: 1 }),
    ],
    {
      optimizeMap: true,
      isCancelled: () => cancelled,
      yieldEveryEvaluations: 1,
      yieldControl: async () => undefined,
      onProgress: (item) => {
        if (item.optimizationIteration === 1) {
          observedIteration = true;
          cancelled = true;
        }
      },
    }
  );

  assert.equal(observedIteration, true);
  assert.equal(result.status, 'cancelled');
  assert.equal(result.completedEvaluations, 1);
});

test('estimate reports grid points times slice count and rejects invalid settings', () => {
  const params = [
    parameter('a', { scan: true, min: 0, max: 4, scanStep: 2 }),
    parameter('b', { scan: true, min: 0, max: 2, scanStep: 1 }),
  ];
  assert.deepEqual(estimateChi2Scan(params, 5), {
    dimensions: 2,
    axisPointCounts: [3, 3],
    totalGridPoints: 9,
    totalEvaluations: 45,
  });
  assert.match(estimateChi2Scan([], 5).error ?? '', /Select at least one/);
});

test('fit statistics and fit optimizer use the same uncertainty floor as scans', async () => {
  const model = constantModel((values) => values.p);
  const params = [parameter('p', { value: 0, scan: false })];
  const data = histogram([1e-5], 1e-8);
  const preview = FittingEngine.evaluatePreview(data, model, params);
  const scanChi2 = evaluateChiSquare(prepareChiSquareData(data), model, { p: 0 });
  const fitChi2 = await FittingEngine.optimizeChi2(data, model, params);
  assert.ok(Math.abs(preview.statistics.chi2 - 100) < 1e-10);
  assert.equal(preview.statistics.chi2, scanChi2);
  assert.equal(fitChi2.chi2, scanChi2);
});
