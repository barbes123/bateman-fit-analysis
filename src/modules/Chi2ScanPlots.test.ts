import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Chi2ScanResult } from '../types/analysis';
import { chiSquareConfidenceLevel } from './Chi2Confidence';
import {
  buildChi2Scan1DFigure,
  buildChi2Scan2DFigure,
  buildChi2Scan3DFigure,
  getChi2ScanConfidenceIntervals,
} from './PlotManager';

function result(dimensions: number, gridShape: number[]): Chi2ScanResult {
  const axes = Array.from({ length: dimensions }, (_, index) => ({
    name: `p${index + 1}`,
    label: `Parameter ${index + 1}`,
    kind: 'activity' as const,
    unit: 'counts',
    values: Array.from({ length: gridShape[index] }, (_, value) => value),
  }));
  const total = gridShape.reduce((product, count) => product * count, 1);
  const chi2 = dimensions === 1
    ? new Float64Array([4, 1, 0, 1, 4])
    : Float64Array.from({ length: total }, (_, index) => index);
  const global = dimensions === 1 ? 2 : 0;
  const deltaChi2 = Float64Array.from(chi2, (value) => value - chi2[global]);
  return {
    mode: 'fixed', axes, dimensions, gridShape,
    chi2,
    deltaChi2,
    globalMinimum: {
      chi2: chi2[global], gridIndex: global,
      parameterValues: Object.fromEntries(axes.map((axis, index) => [
        axis.name,
        axis.values[index === 0 && dimensions === 1 ? global : 0],
      ])),
    },
    confidenceThresholds: (dimensions === 1
      ? [
          { sigma: 1, deltaChi2: 1 },
          { sigma: 2, deltaChi2: 4 },
          { sigma: 3, deltaChi2: 9 },
        ]
      : dimensions === 2
        ? [
            { sigma: 1, deltaChi2: 2.3 },
            { sigma: 2, deltaChi2: 6.18 },
            { sigma: 3, deltaChi2: 11.83 },
          ]
        : [
            { sigma: 1, deltaChi2: 3.53 },
            { sigma: 2, deltaChi2: 8.02 },
            { sigma: 3, deltaChi2: 14.16 },
        ]).map((threshold) => ({
          ...threshold,
          sigma: threshold.sigma as 1 | 2 | 3,
          confidenceLevel: chiSquareConfidenceLevel(threshold.deltaChi2, dimensions),
        })),
    totalGridPoints: total, totalEvaluations: total,
    completedEvaluations: total, status: 'complete',
  };
}

test('1D scan plot uses global Δχ² and reports interpolated confidence intervals', () => {
  const scan = result(1, [5]);
  const intervals = getChi2ScanConfidenceIntervals(scan, 1);
  assert.deepEqual(intervals, [{ min: 1, max: 3 }]);
  scan.deltaChi2.set([4, 0, 4, 8, 12]);
  assert.deepEqual(getChi2ScanConfidenceIntervals(scan, 1), [{ min: 0.75, max: 1.25 }]);

  const original = result(1, [5]);
  const figure = buildChi2Scan1DFigure(original, 'deltaChi2', 1, 's');
  const line = figure.data[0] as unknown as { y: Array<number | null> };
  assert.equal(line.y.length, 5);
  assert.deepEqual(line.y, [4, 1, 0, 1, 4]);
  assert.equal(figure.data.length, 2);
  assert.ok((figure.layout.shapes?.length ?? 0) >= 6);
});

test('2D scan plot transposes the row-major grid and draws three global confidence contours', () => {
  const scan = result(2, [3, 3]);
  const figure = buildChi2Scan2DFigure(scan, 'chi2', 2, 's');
  const heatmap = figure.data[0] as { z: number[][] };
  assert.deepEqual(heatmap.z, [[0, 3, 6], [1, 4, 7], [2, 5, 8]]);
  assert.equal(figure.data.filter((trace) => trace.type === 'scatter').length, 4);
  assert.equal(figure.data[1].name, '1σ Δχ² = 2.3');
  const contour = figure.data[1] as unknown as { x: Array<number | null> };
  assert.ok(contour.x.some((value) => value === null));
});

test('3D scan plot builds confidence isosurfaces and marks the global minimum', () => {
  const scan = result(3, [2, 2, 2]);
  const figure = buildChi2Scan3DFigure(scan, 1, 's');
  const firstIsosurface = figure.data[0] as unknown as {
    x: number[];
    value: number[];
  };
  assert.equal(figure.data.filter((trace) => trace.type === 'isosurface').length, 3);
  assert.equal(figure.data.at(-1)?.type, 'scatter3d');
  assert.deepEqual(firstIsosurface.x, [0, 0, 0, 0, 1, 1, 1, 1]);
  assert.deepEqual(firstIsosurface.value, [0, 1, 2, 3, 4, 5, 6, 7]);

  const degenerateGrid = buildChi2Scan3DFigure(result(3, [1, 2, 2]), 1, 's');
  assert.equal(degenerateGrid.data[0].type, 'scatter3d');
  assert.equal(degenerateGrid.data.some((trace) => trace.type === 'isosurface'), false);
});
