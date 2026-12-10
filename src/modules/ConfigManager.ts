import {
  AnalysisConfigSnapshot,
  AnalysisMode,
  IncompleteBinPolicy,
  ParameterState,
  PhysicsModelDefinition,
  PlotVisibilityOptions,
  TimeUnitId,
} from '../types/analysis';
import { ParameterManager } from './ParameterManager';

type JsonRecord = Record<string, unknown>;

export interface LoadedConfiguration {
  mode?: AnalysisMode;
  modelId: string;
  unit?: TimeUnitId;
  binWidthValue?: number;
  binWidthUnit?: TimeUnitId;
  rebinFactor?: number;
  uncertaintyFloor?: number;
  incompleteBinPolicy?: IncompleteBinPolicy;
  useFitRange?: boolean;
  fitMinSeconds?: number;
  fitMaxSeconds?: number;
  parameters: ParameterState[];
  viewOptions?: Partial<PlotVisibilityOptions>;
  preservedDocument: JsonRecord;
}

/** Explicit legacy parameter names for every model. First alias is emitted on save. */
const LEGACY_PARAMETER_KEYS_BY_MODEL: Record<string, Record<string, readonly string[]>> = {
  FitBateman1Iso_py: {
    T12: ['T12a', 'T12'],
    P: ['Phia', 'P'],
    B: ['bg', 'B'],
    Tbeam: ['Tbeam'],
    Tbg: ['Tbg'],
  },
  FitBateman2IsoIndependent_py: {
    T12a: ['T12a'],
    Pa: ['Phia', 'Pa'],
    B: ['bg', 'B'],
    Tbeam: ['Tbeam'],
    T12b: ['T12b'],
    Pb: ['Phib', 'Pb'],
  },
  FitBatemanFit2IsoChain_py: {
    T12a: ['T12a'],
    Pa: ['Phia', 'Pa'],
    B: ['bg', 'B'],
    Tbeam: ['Tbeam'],
    T12b: ['T12b'],
    Pb: ['Phib', 'Pb'],
  },
  Fit2IsoIndependentApp_py: {
    T12a: ['T12a'],
    Pa: ['Phia', 'Pa'],
    B: ['bg', 'B'],
    Tbeam: ['Tbeam'],
    T12b: ['T12b'],
    Pb: ['Phib', 'Pb'],
  },
};

function asRecord(value: unknown): JsonRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

/** Remove legacy Map slice settings while retaining unrelated configuration metadata. */
function withoutObsoleteMapSettings(document: JsonRecord): JsonRecord {
  const cleaned = { ...document };
  delete cleaned.mapOptions;
  delete cleaned.selectedSliceIndex;

  const displaySettings = asRecord(cleaned.displaySettings);
  if (displaySettings) {
    const cleanedDisplaySettings = { ...displaySettings };
    delete cleanedDisplaySettings.mapOptions;
    delete cleanedDisplaySettings.selectedSliceIndex;
    cleaned.displaySettings = cleanedDisplaySettings;
  }

  return cleaned;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function validMode(value: unknown): AnalysisMode | undefined {
  return value === 'single' || value === 'map' || value === 'drain' ? value : undefined;
}

function validUnit(value: unknown): TimeUnitId | undefined {
  const units: TimeUnitId[] = ['ns', 'us', 'ms', 's', 'min', 'h', 'd', 'yr'];
  return typeof value === 'string' && units.includes(value as TimeUnitId)
    ? value as TimeUnitId
    : undefined;
}

function validIncompleteBinPolicy(value: unknown): IncompleteBinPolicy | undefined {
  return value === 'drop' || value === 'keep' ? value : undefined;
}

function parseLegacyParameter(value: unknown):
  | { value: number; min: number; max: number; fixed: boolean; delta?: number }
  | undefined {
  if (!Array.isArray(value) || value.length < 4) return undefined;
  const [current, min, max, fixed, delta] = value;
  const parsedValue = finiteNumber(current);
  const parsedMin = finiteNumber(min);
  const parsedMax = finiteNumber(max);
  if (parsedValue === undefined || parsedMin === undefined || parsedMax === undefined || typeof fixed !== 'boolean') {
    return undefined;
  }
  const parsedDelta = delta === undefined ? undefined : finiteNumber(delta);
  if (delta !== undefined && parsedDelta === undefined) return undefined;
  return {
    value: parsedValue,
    min: parsedMin,
    max: parsedMax,
    fixed,
    ...(parsedDelta === undefined ? {} : { delta: parsedDelta }),
  };
}

function applyParameterValues(
  defaults: ParameterState[],
  modelId: string,
  document: JsonRecord
): ParameterState[] {
  const versionedParameters = Array.isArray(document.parameters)
    ? document.parameters.filter((value): value is JsonRecord => asRecord(value) !== null)
    : [];

  if (versionedParameters.length > 0) {
    const savedByName = new Map(
      versionedParameters
        .filter((parameter) => typeof parameter.name === 'string')
        .map((parameter) => [parameter.name as string, parameter])
    );
    return defaults.map((parameter) => {
      const saved = savedByName.get(parameter.name);
      if (!saved) return parameter;
      const value = finiteNumber(saved.value);
      const min = finiteNumber(saved.min);
      const max = finiteNumber(saved.max);
      const initialValue = finiteNumber(saved.initialValue) ?? value;
      const fit = typeof saved.fit === 'boolean'
        ? saved.fit
        : typeof saved.fixed === 'boolean'
          ? !saved.fixed
          : parameter.fit;
      const scan = typeof saved.scan === 'boolean' ? saved.scan : parameter.scan;
      const parsedScanStep = finiteNumber(saved.scanStep);
      const scanStep = parsedScanStep !== undefined && parsedScanStep > 0
        ? parsedScanStep
        : parameter.scanStep;
      const delta = finiteNumber(saved.delta);
      return {
        ...parameter,
        ...(value === undefined ? {} : { value }),
        ...(initialValue === undefined ? {} : { initialValue }),
        ...(min === undefined ? {} : { min }),
        ...(max === undefined ? {} : { max }),
        fit,
        scan,
        scanStep,
        ...(delta === undefined ? { delta: undefined } : { delta }),
      };
    });
  }

  const aliases = LEGACY_PARAMETER_KEYS_BY_MODEL[modelId];
  if (!aliases) return defaults;
  return defaults.map((parameter) => {
    const keys = aliases[parameter.name] ?? [];
    for (const key of keys) {
      const saved = parseLegacyParameter(document[key]);
      if (!saved) continue;
      return {
        ...parameter,
        initialValue: saved.value,
        value: saved.value,
        min: saved.min,
        max: saved.max,
        fit: !saved.fixed,
        ...(saved.delta === undefined ? { delta: undefined } : { delta: saved.delta }),
      };
    }
    return parameter;
  });
}

function legacyArray(parameter: AnalysisConfigSnapshot['parameters'][number]): unknown[] {
  const values: unknown[] = [parameter.value, parameter.min, parameter.max, parameter.fixed];
  if (typeof parameter.delta === 'number') values.push(parameter.delta);
  return values;
}

export const ConfigManager = {
  load(
    input: unknown,
    models: PhysicsModelDefinition[],
    fallbackModelId: string
  ): LoadedConfiguration {
    const document = asRecord(input);
    if (!document) throw new Error('Configuration root must be a JSON object.');

    const selectedModel = asRecord(document.selectedModel);
    const modelId =
      (typeof selectedModel?.id === 'string' && selectedModel.id) ||
      (typeof document.modelId === 'string' && document.modelId) ||
      (typeof document.model === 'string' && document.model) ||
      fallbackModelId;
    const model = models.find((candidate) => candidate.id === modelId);
    if (!model) throw new Error(`Unsupported model "${modelId}" in configuration.`);

    const displaySettings = asRecord(document.displaySettings) ?? {};
    const fitRange = asRecord(document.fitRange) ?? {};
    const legacyFitLimits = Array.isArray(document.FitLimits) ? document.FitLimits : undefined;
    const minFitLimit = finiteNumber(legacyFitLimits?.[0]);
    const maxFitLimit = finiteNumber(legacyFitLimits?.[1]);
    // FitLimits are canonical seconds, matching App's fitMinSeconds/fitMaxSeconds
    // and HistogramProcessor's xSeconds comparisons.
    const fitMinSeconds = finiteNumber(fitRange.minSeconds) ?? finiteNumber(document.fitMin) ?? minFitLimit;
    const fitMaxSeconds = finiteNumber(fitRange.maxSeconds) ?? finiteNumber(document.fitMax) ?? maxFitLimit;

    const binWidthValue = finiteNumber(displaySettings.binWidthValue) ??
      finiteNumber(document.binWidthValue);
    const rebinFactor = finiteNumber(displaySettings.rebinFactor) ??
      finiteNumber(document.rebinFactor) ?? finiteNumber(document.rebin);

    return {
      mode: validMode(document.mode),
      modelId,
      unit: validUnit(displaySettings.unit) ?? validUnit(document.unit),
      binWidthValue,
      binWidthUnit: validUnit(displaySettings.binWidthUnit) ?? validUnit(document.binWidthUnit),
      rebinFactor,
      uncertaintyFloor: finiteNumber(displaySettings.uncertaintyFloor) ?? finiteNumber(document.uncertaintyFloor),
      incompleteBinPolicy: validIncompleteBinPolicy(displaySettings.incompleteBinPolicy) ??
        validIncompleteBinPolicy(document.incompleteBinPolicy),
      useFitRange: typeof fitRange.enabled === 'boolean'
        ? fitRange.enabled
        : typeof document.useFitRange === 'boolean'
          ? document.useFitRange
          : minFitLimit !== undefined && maxFitLimit !== undefined
            ? true
            : undefined,
      fitMinSeconds,
      fitMaxSeconds,
      parameters: applyParameterValues(
        ParameterManager.createInitialState(model),
        modelId,
        document
      ),
      viewOptions: (asRecord(displaySettings.viewOptions) ?? asRecord(document.viewOptions)) as
        Partial<PlotVisibilityOptions> | undefined,
      preservedDocument: {
        ...withoutObsoleteMapSettings(document),
        use_tov_beta: false,
        use_tov_gamma: false,
      },
    };
  },

  save(
    snapshot: AnalysisConfigSnapshot,
    preservedDocument: JsonRecord = {},
    currentFilename?: string
  ): JsonRecord {
    const cleanedPreservedDocument = withoutObsoleteMapSettings(preservedDocument);
    const preservedParameters = Array.isArray(cleanedPreservedDocument.parameters)
      ? cleanedPreservedDocument.parameters.filter((value): value is JsonRecord => asRecord(value) !== null)
      : [];
    const currentNames = new Set(snapshot.parameters.map((parameter) => parameter.name));
    const versionedParameters = snapshot.parameters.map((parameter) => {
      const previous = preservedParameters.find((saved) => saved.name === parameter.name) ?? {};
      return { ...previous, ...parameter };
    });
    for (const previous of preservedParameters) {
      if (typeof previous.name === 'string' && !currentNames.has(previous.name)) {
        versionedParameters.push(previous as unknown as AnalysisConfigSnapshot['parameters'][number]);
      }
    }

    const previousDisplaySettings = asRecord(cleanedPreservedDocument.displaySettings) ?? {};
    const output: JsonRecord = {
      ...cleanedPreservedDocument,
      ...snapshot,
      displaySettings: {
        ...previousDisplaySettings,
        ...snapshot.displaySettings,
      },
      parameters: versionedParameters,
      model: snapshot.modelId,
      rebin: snapshot.rebinFactor,
      FitLimits: [snapshot.fitMin, snapshot.fitMax],
      use_tov_beta: false,
      use_tov_gamma: false,
    };
    if (currentFilename !== undefined) {
      output.filename = currentFilename;
    }

    const aliases = LEGACY_PARAMETER_KEYS_BY_MODEL[snapshot.modelId] ?? {};
    for (const parameter of snapshot.parameters) {
      const keys = aliases[parameter.name];
      if (!keys?.length) continue;
      const value = legacyArray(parameter);
      output[keys[0]] = value;
      for (const key of keys.slice(1)) {
        if (Object.prototype.hasOwnProperty.call(cleanedPreservedDocument, key)) output[key] = value;
      }
    }
    return withoutObsoleteMapSettings(output);
  },
};
