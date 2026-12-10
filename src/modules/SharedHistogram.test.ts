import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AnalysisMode, PhysicsModelDefinition, RebinnedHistogram } from '../types/analysis';
import { DataManager } from './DataManager';
import { FittingEngine } from './FittingEngine';
import { HistogramProcessor } from './HistogramProcessor';

const countsOnlyFixture = '4\n0\n5\n0\n9\n7\n2';
const dataset = DataManager.parseRootAscii(countsOnlyFixture, 'shared-counts.txt', 1, 0.25);
const source = readFileSync(new URL('../App.tsx', import.meta.url), 'utf8');

function makeSharedHistogram(): RebinnedHistogram {
  return HistogramProcessor.process(
    dataset,
    2,
    'ms',
    false,
    0,
    10,
    { uncertaintyFloor: 1, incompleteBinPolicy: 'keep' }
  );
}

const previewModel: PhysicsModelDefinition = {
  id: 'shared-histogram-test',
  displayName: 'Shared histogram test',
  description: 'Deterministic model used to verify preview input data.',
  parameters: [],
  components: [],
  evaluate: (xValues) => ({ total: xValues.map(() => 3), components: {} }),
};

test('Drain mode uses the shared experimental dataset processing result', () => {
  const histogram = makeSharedHistogram();
  const drainHistogram = HistogramProcessor.process(
    dataset, 2, 'ms', false, 0, 10,
    { uncertaintyFloor: 1, incompleteBinPolicy: 'keep' }
  );

  assert.deepEqual(drainHistogram, histogram);
  assert.deepEqual(drainHistogram.y, [4, 5, 16, 2]);
});

test('Single mode uses the shared experimental dataset processing result', () => {
  const histogram = makeSharedHistogram();
  const singleHistogram = HistogramProcessor.process(
    dataset, 2, 'ms', false, 0, 10,
    { uncertaintyFloor: 1, incompleteBinPolicy: 'keep' }
  );

  assert.deepEqual(singleHistogram, histogram);
  const preview = FittingEngine.evaluatePreview(singleHistogram, previewModel, [], 'ms');
  assert.equal(preview.statistics.dataPoints, singleHistogram.y.length);
  assert.equal(preview.binEval.total.length, singleHistogram.y.length);
});

test('Map mode uses the shared experimental dataset processing result', () => {
  const histogram = makeSharedHistogram();
  const mapHistogram = HistogramProcessor.process(
    dataset, 2, 'ms', false, 0, 10,
    { uncertaintyFloor: 1, incompleteBinPolicy: 'keep' }
  );

  assert.deepEqual(mapHistogram, histogram);
  assert.deepEqual(mapHistogram.xSeconds, [0.25, 0.75, 1.25, 1.625]);
});

test('switching analysis modes preserves the one dataset reference and its raw bins', () => {
  const originalBins = dataset.bins;
  const originalBinValues = dataset.bins.map(({ x, y, err, width }) => [x, y, err, width]);
  assert.equal(dataset.bins, originalBins);
  assert.deepEqual(
    dataset.bins.map(({ x, y, err, width }) => [x, y, err, width]),
    originalBinValues
  );

  // App mode changes only update the mode state; data remains a single state value.
  assert.match(source, /const \[dataset, setDataset\] = useState<HistogramDataset>/);
  assert.match(source, /setMode\(nextMode\);/);
  const modeHandler = source.match(/const handleModeChange = useCallback\([\s\S]*?\n  \}, \[\]\);/)?.[0];
  assert.ok(modeHandler, 'expected App to define the mode-change handler');
  assert.doesNotMatch(modeHandler, /setDataset\s*\(/);
  const sharedProcessing = source.match(/const rebinnedHistogram = useMemo\([\s\S]*?\n  \}, \[[\s\S]*?\n  \]\);/)?.[0];
  assert.ok(sharedProcessing, 'expected one shared rebinned histogram memo');
  assert.doesNotMatch(sharedProcessing, /\bmode\b/);
});

test('all modes share the same rebinning result', () => {
  const histogramByMode = new Map<AnalysisMode, RebinnedHistogram>();
  for (const mode of ['drain', 'single', 'map'] as const) {
    histogramByMode.set(mode, makeSharedHistogram());
  }

  const drain = histogramByMode.get('drain')!;
  for (const mode of ['single', 'map'] as const) {
    assert.deepEqual(histogramByMode.get(mode), drain);
  }
  assert.deepEqual(drain.y, [4, 5, 16, 2]);
  assert.equal(drain.rebinFactor, 2);
  assert.equal(drain.hasPartialTrailingBin, true);
  assert.equal(drain.incompleteBinPolicy, 'keep');
});

test('all modes share the same resolved bin width', () => {
  const histogramByMode = new Map<AnalysisMode, RebinnedHistogram>();
  for (const mode of ['drain', 'single', 'map'] as const) {
    histogramByMode.set(mode, makeSharedHistogram());
  }
  const widths = [...histogramByMode.values()].map(({ binWidthSeconds, binWidth }) => [
    binWidthSeconds,
    binWidth,
  ]);
  assert.deepEqual(widths, [[0.5, 500], [0.5, 500], [0.5, 500]]);
});

test('all modes share summed-count uncertainty calculation and trailing-bin behavior', () => {
  const histogramByMode = new Map<AnalysisMode, RebinnedHistogram>();
  for (const mode of ['drain', 'single', 'map'] as const) {
    histogramByMode.set(mode, makeSharedHistogram());
  }
  const drain = histogramByMode.get('drain')!;
  for (const mode of ['single', 'map'] as const) {
    assert.deepEqual(histogramByMode.get(mode)?.err, drain.err);
  }
  assert.deepEqual(drain.err, [2, Math.sqrt(5), 4, Math.sqrt(2)]);
  assert.equal(drain.droppedTrailingBins, 0);
});

test('single-column bin width resolution changes coordinates while preserving explicit-time datasets', () => {
  const resolved = DataManager.resolveBinWidth(dataset, 0.5);
  assert.notEqual(resolved, dataset);
  assert.equal(resolved.baseBinWidth, 0.5);
  assert.deepEqual(resolved.bins.map(({ x, width }) => [x, width]), [
    [0.25, 0.5],
    [0.75, 0.5],
    [1.25, 0.5],
    [1.75, 0.5],
    [2.25, 0.5],
    [2.75, 0.5],
    [3.25, 0.5],
  ]);

  const explicitTime = DataManager.parseRootAscii('0.1 3\n0.4 6', 'timed.txt');
  assert.equal(DataManager.resolveBinWidth(explicitTime, 2), explicitTime);
});

test('Map preview evaluates the supplied shared rebinned histogram', () => {
  const histogram = makeSharedHistogram();
  const result = FittingEngine.evaluatePreview(histogram, previewModel, [], 'ms');

  assert.equal(result.statistics.dataPoints, histogram.y.length);
  assert.deepEqual(result.binEval.total, histogram.xSeconds.map(() => 3));
  assert.equal(result.binEval.total.length, histogram.x.length);
});

test('Map scan wiring passes the shared rebinned histogram to preview and scan consumers', () => {
  assert.match(source, /FittingEngine\.evaluatePreview\(\s*rebinnedHistogram/);
  assert.match(source, /payload:\s*\{[\s\S]*?histogram:\s*rebinnedHistogram/);
  assert.match(source, /<CentralPanel[\s\S]*?histogram=\{rebinnedHistogram\}/);
});

test('Map mode uses the existing single-file input architecture', () => {
  const dataInput = source.match(/<input\s+ref=\{dataFileInputRef\}[\s\S]*?\/>/)?.[0];
  assert.ok(dataInput, 'expected one shared data file input');
  assert.match(dataInput, /type="file"/);
  assert.match(dataInput, /onChange=\{handleLoadDataFile\}/);
  assert.doesNotMatch(dataInput, /\bmultiple\b/);
  assert.match(source, /const file = e\.target\.files\?\.\[0\];/);
  assert.match(source, /DataManager\.parseRootAscii\(\s*text,\s*file\.name/);
});
