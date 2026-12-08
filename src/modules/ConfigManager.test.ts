import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AnalysisConfigSnapshot,
  ExportedParameterConfig,
  ParameterState,
  PlotVisibilityOptions,
} from '../types/analysis';
import { ConfigManager } from './ConfigManager';
import { ModelRegistry } from './ModelRegistry';
import { ParameterManager } from './ParameterManager';
import { UnitManager } from './UnitManager';

const models = ModelRegistry.listModels();
const singleModel = ModelRegistry.getModel('FitBateman1Iso_py');

const sampleLegacyConfig = {
  filename: 'hTime__n_nim__sec.dat',
  rebin: 8,
  Tcycle: 10.5,
  FitLimits: [0, 10],
  Tbeam: [5.5, 5.5, 5.5, true],
  Tbg: [0.5, 0.5, 0.5, true],
  bg: [440, 430, 520, false, 1],
  Phia: [1000, 900, 1800, false],
  Phib: [900, 1, 5500, false],
  T12a: [0.2, 0.15, 0.4, false, 0.05],
  T12b: [0, 0, 0, true, 0.05],
  use_tov_beta: false,
  use_tov_gamma: false,
  model: 'FitBateman1Iso_py',
  mode: 'single',
};

const viewOptions: PlotVisibilityOptions = {
  showTotalFit: true,
  visibleComponents: { isoA: true, background: true },
  showFitRange: true,
  residualMode: 'standardized',
  yScale: 'linear',
  drainStyle: 'markers',
  showErrorBars: true,
};

function makeSnapshot(
  modelId: string,
  parameters: ParameterState[],
  settings: {
    mode?: 'single' | 'map' | 'drain';
    rebinFactor?: number;
    fitMinSeconds?: number;
    fitMaxSeconds?: number;
    useFitRange?: boolean;
  } = {}
): AnalysisConfigSnapshot {
  const model = ModelRegistry.getModel(modelId);
  const rebinFactor = settings.rebinFactor ?? 8;
  const fitMin = settings.fitMinSeconds ?? 0;
  const fitMax = settings.fitMaxSeconds ?? 10;
  const useFitRange = settings.useFitRange ?? true;
  const exportedParameters: ExportedParameterConfig[] = parameters.map((parameter) => ({
    name: parameter.name,
    label: parameter.label,
    kind: parameter.kind,
    unit: parameter.unit,
    initialValue: parameter.initialValue,
    value: parameter.value,
    min: parameter.min,
    max: parameter.max,
    fit: parameter.fit,
    fixed: !parameter.fit,
    scan: parameter.scan,
    scanStep: parameter.scanStep,
    delta: parameter.delta,
  }));

  return {
    version: 4,
    mode: settings.mode ?? 'single',
    unit: 's',
    binWidthValue: 0.01,
    binWidthUnit: 's',
    rebinFactor,
    uncertaintyFloor: 1,
    incompleteBinPolicy: 'drop',
    useFitRange,
    fitMin: fitMin,
    fitMax: fitMax,
    fitRange: {
      enabled: useFitRange,
      minSeconds: fitMin,
      maxSeconds: fitMax,
      unit: 's',
      minDisplay: fitMin,
      maxDisplay: fitMax,
    },
    modelId,
    selectedModel: {
      id: model.id,
      displayName: model.displayName,
      description: model.description,
    },
    parameters: exportedParameters,
    viewOptions,
    displaySettings: {
      unit: 's',
      binWidthValue: 0.01,
      binWidthUnit: 's',
      rebinFactor,
      uncertaintyFloor: 1,
      incompleteBinPolicy: 'drop',
      viewOptions,
    },
  };
}

function jsonRoundTrip(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

test('legacy example loads, saves, and reloads without losing parameters or metadata', () => {
  const loaded = ConfigManager.load(sampleLegacyConfig, models, singleModel.id);
  const parameterByName = new Map(loaded.parameters.map((parameter) => [parameter.name, parameter]));

  assert.deepEqual(
    ['Tbeam', 'Tbg', 'B', 'P', 'T12'].map((name) => {
      const parameter = parameterByName.get(name)!;
      return [parameter.value, parameter.min, parameter.max, !parameter.fit, parameter.delta];
    }),
    [
      [5.5, 5.5, 5.5, true, undefined],
      [0.5, 0.5, 0.5, true, undefined],
      [440, 430, 520, false, 1],
      [1000, 900, 1800, false, undefined],
      [0.2, 0.15, 0.4, false, 0.05],
    ]
  );
  assert.equal(loaded.rebinFactor, 8);
  assert.equal(loaded.fitMinSeconds, 0);
  assert.equal(loaded.fitMaxSeconds, 10);
  assert.equal(loaded.useFitRange, true);
  assert.ok(loaded.parameters.every((parameter) => !parameter.scan));
  assert.equal(loaded.parameters.find((parameter) => parameter.name === 'T12')?.scanStep, 0.1);

  const saved = ConfigManager.save(
    makeSnapshot(loaded.modelId, loaded.parameters, loaded),
    loaded.preservedDocument
  );
  const serialized = jsonRoundTrip(saved) as Record<string, unknown>;
  const reloaded = ConfigManager.load(serialized, models, singleModel.id);
  const reloadedByName = new Map(reloaded.parameters.map((parameter) => [parameter.name, parameter]));

  for (const [name, expected] of [
    ['Tbeam', [5.5, 5.5, 5.5, true, undefined]],
    ['Tbg', [0.5, 0.5, 0.5, true, undefined]],
    ['B', [440, 430, 520, false, 1]],
    ['P', [1000, 900, 1800, false, undefined]],
    ['T12', [0.2, 0.15, 0.4, false, 0.05]],
  ] as const) {
    const parameter = reloadedByName.get(name)!;
    assert.deepEqual(
      [parameter.value, parameter.min, parameter.max, !parameter.fit, parameter.delta],
      expected
    );
  }

  assert.deepEqual(serialized.T12b, sampleLegacyConfig.T12b);
  assert.deepEqual(serialized.Phib, sampleLegacyConfig.Phib);
  for (const key of ['Tbeam', 'Tbg', 'bg', 'Phia', 'T12a']) {
    assert.deepEqual(serialized[key], sampleLegacyConfig[key as keyof typeof sampleLegacyConfig]);
  }
  assert.equal(serialized.filename, sampleLegacyConfig.filename);
  assert.equal(serialized.Tcycle, sampleLegacyConfig.Tcycle);
  assert.equal(serialized.use_tov_beta, false);
  assert.equal(serialized.use_tov_gamma, false);
  assert.equal(serialized.rebin, sampleLegacyConfig.rebin);
  assert.deepEqual(serialized.FitLimits, sampleLegacyConfig.FitLimits);
  assert.equal(serialized.model, sampleLegacyConfig.model);
  assert.equal(serialized.mode, sampleLegacyConfig.mode);
});

test('existing versioned snapshots retain compatibility, deltas, and unknown fields', () => {
  const model = ModelRegistry.getModel('FitBateman2IsoIndependent_py');
  const baseParameters = model.parameters.map((definition) => ({
    name: definition.name,
    label: definition.label,
    kind: definition.kind,
    unit: definition.unit,
    initialValue: definition.defaultValue,
    value: definition.defaultValue,
    min: definition.defaultMin,
    max: definition.defaultMax,
    fit: definition.defaultFit,
    scan: definition.scan,
    scanStep: definition.scanStep,
  } satisfies ParameterState));
  const parameters = baseParameters.map((parameter) => parameter.name === 'T12b'
    ? {
        ...parameter,
        initialValue: 7.25,
        value: 7.25,
        min: 0.2,
        max: 20,
        fit: false,
        scan: true,
        scanStep: 0.25,
        delta: 0.125,
      }
    : parameter);
  const oldSnapshot = {
    ...makeSnapshot(model.id, parameters, { mode: 'single', rebinFactor: 3 }),
    exportedAt: '2025-01-02T03:04:05.000Z',
    futureOption: { keep: true },
    parameters: makeSnapshot(model.id, parameters).parameters.map((parameter) => ({
      ...parameter,
      ...(parameter.name === 'T12b' ? { futureParameterField: 'preserve-me' } : {}),
    })),
  };

  const loaded = ConfigManager.load(oldSnapshot, models, singleModel.id);
  const firstReloadParameter = loaded.parameters.find((parameter) => parameter.name === 'T12b')!;
  assert.equal(firstReloadParameter.value, 7.25);
  assert.equal(firstReloadParameter.fit, false);
  assert.equal(firstReloadParameter.scan, true);
  assert.equal(firstReloadParameter.scanStep, 0.25);
  assert.equal(firstReloadParameter.delta, 0.125);

  const saved = jsonRoundTrip(ConfigManager.save(
    makeSnapshot(loaded.modelId, loaded.parameters, loaded),
    loaded.preservedDocument
  )) as Record<string, unknown>;
  const versionedParameters = saved.parameters as Array<Record<string, unknown>>;
  const savedT12b = versionedParameters.find((parameter) => parameter.name === 'T12b')!;
  assert.equal(savedT12b.value, 7.25);
  assert.equal(savedT12b.min, 0.2);
  assert.equal(savedT12b.max, 20);
  assert.equal(savedT12b.fixed, true);
  assert.equal(savedT12b.scan, true);
  assert.equal(savedT12b.scanStep, 0.25);
  assert.equal(savedT12b.delta, 0.125);
  assert.equal(savedT12b.futureParameterField, 'preserve-me');
  assert.deepEqual(saved.futureOption, { keep: true });
  assert.equal(saved.exportedAt, oldSnapshot.exportedAt);

  const reloaded = ConfigManager.load(saved, models, singleModel.id);
  const finalT12b = reloaded.parameters.find((parameter) => parameter.name === 'T12b')!;
  assert.equal(finalT12b.value, 7.25);
  assert.equal(finalT12b.min, 0.2);
  assert.equal(finalT12b.max, 20);
  assert.equal(finalT12b.fit, false);
  assert.equal(finalT12b.scan, true);
  assert.equal(finalT12b.scanStep, 0.25);
  assert.equal(finalT12b.delta, 0.125);
});

test('all registered parameter scan defaults are seeded into state independently of fit', () => {
  for (const model of models) {
    const state = ParameterManager.createInitialState(model);
    for (const [index, definition] of model.parameters.entries()) {
      assert.equal(definition.scan, false);
      assert.equal(definition.scanStep, definition.kind === 'time' ? 0.1 : 1);
      assert.equal(state[index].scan, false);
      assert.equal(state[index].scanStep, definition.scanStep);
    }
  }

  const initial = ParameterManager.createInitialState(singleModel);
  const parameter = initial[0];
  const updated = ParameterManager.updateParameter(initial, parameter.name, {
    scan: true,
    scanStep: 0.25,
  });
  assert.equal(updated[0].scan, true);
  assert.equal(updated[0].scanStep, 0.25);
  assert.equal(updated[0].fit, parameter.fit);
  assert.equal(
    ParameterManager.updateParameter(updated, parameter.name, { scanStep: 0 })[0].scanStep,
    0.25
  );
});

test('older versioned parameter configs use registry scan defaults', () => {
  const parameters = ParameterManager.createInitialState(singleModel);
  const snapshot = makeSnapshot(singleModel.id, parameters);
  const oldSnapshot = {
    ...snapshot,
    parameters: snapshot.parameters.map(({ scan: _scan, scanStep: _scanStep, ...parameter }) => parameter),
  };

  const loaded = ConfigManager.load(oldSnapshot, models, singleModel.id);
  assert.ok(loaded.parameters.every((parameter) => parameter.scan === false));
  assert.equal(loaded.parameters.find((parameter) => parameter.name === 'T12')?.scanStep, 0.1);
  assert.equal(loaded.parameters.find((parameter) => parameter.name === 'P')?.scanStep, 1);
});

test('time scan steps convert from canonical seconds to display units and back', () => {
  const canonicalStep = 0.1;
  const displayedMilliseconds = UnitManager.fromSeconds(canonicalStep, 'ms');

  assert.equal(displayedMilliseconds, 100);
  assert.equal(UnitManager.toSeconds(displayedMilliseconds, 'ms'), canonicalStep);
});
