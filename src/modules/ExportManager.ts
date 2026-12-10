import {
  AnalysisConfigSnapshot,
  AnalysisMode,
  Chi2ScanResult,
  ExportDataTarget,
  ExportFormat,
  FitResult,
  HistogramDataset,
  IncompleteBinPolicy,
  ParameterState,
  PhysicsModelDefinition,
  PlotVisibilityOptions,
  RebinnedHistogram,
  TimeUnitId,
} from '../types/analysis';
import { computeResiduals } from './PlotManager';
import { UnitManager } from './UnitManager';

export interface ExportContext {
  mode: AnalysisMode;
  rawDataset: HistogramDataset;
  rebinnedHistogram: RebinnedHistogram;
  fitResult: FitResult;
  model: PhysicsModelDefinition;
  parameters: ParameterState[];
  unit: TimeUnitId;
  binWidthValue: number;
  binWidthUnit: TimeUnitId;
  rebinFactor: number;
  uncertaintyFloor: number;
  incompleteBinPolicy: IncompleteBinPolicy;
  useFitRange: boolean;
  fitMinSeconds: number;
  fitMaxSeconds: number;
  viewOptions: PlotVisibilityOptions;
  scanResult: Chi2ScanResult | null;
  isScanning: boolean;
}

export interface ExportTargetMeta {
  id: ExportDataTarget;
  label: string;
  description: string;
  requiresModelEvaluation?: boolean;
}

export const EXPORT_TARGETS: ExportTargetMeta[] = [
  {
    id: 'current-histogram',
    label: 'Current histogram',
    description: 'Original un-rebinned experimental bins with time coordinates and statistical errors.',
  },
  {
    id: 'rebinned-histogram',
    label: 'Re-binned histogram',
    description: 'Processed histogram after rebinning, propagated √N errors, and fit-range flags.',
  },
  {
    id: 'fit-results',
    label: 'Fit results',
    description: 'Parameter initial values, fitted values, uncertainties, fixed flags, χ², DOF, and matrices.',
    requiresModelEvaluation: true,
  },
  {
    id: 'scan-results',
    label: 'Export Scan Results',
    description: 'All scan input parameters, summary intervals, and the complete χ² grid.',
  },
  {
    id: 'fitted-curve',
    label: 'Fitted theoretical curve',
    description: 'High-resolution theoretical total curve and individual isotope/background components.',
    requiresModelEvaluation: true,
  },
  {
    id: 'residuals',
    label: 'Residuals',
    description: 'Bin-by-bin experimental counts, model predictions, absolute residuals, and normalized residuals.',
    requiresModelEvaluation: true,
  },
  {
    id: 'model-config',
    label: 'Current model configuration',
    description: 'Selected model, parameter values, min/max bounds, fixed/free states, fit range, and display settings.',
  },
];

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((r) => r.map(escapeCsvCell).join(','));
  return [headerLine, ...bodyLines].join('\n');
}

function exportScanNumber(value: number): number | 'NaN' | 'Infinity' | '-Infinity' {
  if (Number.isNaN(value)) return 'NaN';
  if (value === Number.POSITIVE_INFINITY) return 'Infinity';
  if (value === Number.NEGATIVE_INFINITY) return '-Infinity';
  return value;
}

function scanCoordinates(gridIndex: number, gridShape: number[]): number[] {
  const coordinates = new Array<number>(gridShape.length);
  let remainder = gridIndex;
  for (let dimension = gridShape.length - 1; dimension >= 0; dimension--) {
    coordinates[dimension] = remainder % gridShape[dimension];
    remainder = Math.floor(remainder / gridShape[dimension]);
  }
  return coordinates;
}

export const ExportManager = {
  buildConfigSnapshot(ctx: ExportContext): AnalysisConfigSnapshot {
    const unitSymbol = UnitManager.getSymbol(ctx.unit);
    return {
      version: 4,
      exportedAt: new Date().toISOString(),
      filename: ctx.rawDataset.fileName,
      mode: ctx.mode,
      unit: ctx.unit,
      binWidthValue: ctx.binWidthValue,
      binWidthUnit: ctx.binWidthUnit,
      rebinFactor: ctx.rebinFactor,
      uncertaintyFloor: ctx.uncertaintyFloor,
      incompleteBinPolicy: ctx.incompleteBinPolicy,
      useFitRange: ctx.useFitRange,
      fitMin: ctx.fitMinSeconds,
      fitMax: ctx.fitMaxSeconds,
      fitRange: {
        enabled: ctx.useFitRange,
        minSeconds: ctx.fitMinSeconds,
        maxSeconds: ctx.fitMaxSeconds,
        unit: ctx.unit,
        minDisplay: UnitManager.fromSeconds(ctx.fitMinSeconds, ctx.unit),
        maxDisplay: UnitManager.fromSeconds(ctx.fitMaxSeconds, ctx.unit),
      },
      modelId: ctx.model.id,
      selectedModel: {
        id: ctx.model.id,
        displayName: ctx.model.displayName,
        description: ctx.model.description,
      },
      parameters: ctx.parameters.map((p) => {
        const isTime = p.kind === 'time';
        return {
          name: p.name,
          label: p.label,
          kind: p.kind,
          unit: p.unit,
          initialValue: p.initialValue,
          value: p.value,
          min: p.min,
          max: p.max,
          fit: p.fit,
          fixed: !p.fit,
          scan: p.scan,
          scanStep: p.scanStep,
          delta: p.delta,
          displayUnit: isTime ? unitSymbol : p.unit,
          displayInitialValue: isTime
            ? UnitManager.fromSeconds(p.initialValue, ctx.unit)
            : p.initialValue,
          displayValue: isTime
            ? UnitManager.fromSeconds(p.value, ctx.unit)
            : p.value,
          displayMin: isTime
            ? UnitManager.fromSeconds(p.min, ctx.unit)
            : p.min,
          displayMax: isTime
            ? UnitManager.fromSeconds(p.max, ctx.unit)
            : p.max,
          displayScanStep: isTime
            ? UnitManager.fromSeconds(p.scanStep, ctx.unit)
            : p.scanStep,
        };
      }),
      viewOptions: ctx.viewOptions,
      displaySettings: {
        unit: ctx.unit,
        binWidthValue: ctx.binWidthValue,
        binWidthUnit: ctx.binWidthUnit,
        rebinFactor: ctx.rebinFactor,
        uncertaintyFloor: ctx.uncertaintyFloor,
        incompleteBinPolicy: ctx.incompleteBinPolicy,
        viewOptions: ctx.viewOptions,
      },
    };
  },

  generateExport(
    target: ExportDataTarget,
    format: ExportFormat,
    ctx: ExportContext
  ): { content: string; fileName: string; mimeType: string } {
    const unitSymbol = UnitManager.getSymbol(ctx.unit);
    const activeFitResult = ctx.fitResult;
    const activeRebinned = ctx.rebinnedHistogram;

    const baseName = ctx.rawDataset.fileName.replace(/\.[^.]+$/, '');
    const ext = format === 'json' ? 'json' : 'csv';
    const mimeType =
      format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';

    if (target === 'current-histogram') {
      const rows = ctx.rawDataset.bins.map((b, i) => ({
        bin: i + 1,
        timeDisplay: UnitManager.fromSeconds(b.x, ctx.unit),
        timeSeconds: b.x,
        counts: b.y,
        error: b.err,
        binWidthSeconds: b.width,
        hasExplicitError: Boolean(b.hasExplicitError),
      }));

      if (format === 'json') {
        const payload = {
          exportType: 'current-histogram',
          exportedAt: new Date().toISOString(),
          fileName: ctx.rawDataset.fileName,
          sourceFormat: ctx.rawDataset.sourceFormat,
          hasExplicitTime: ctx.rawDataset.hasExplicitTime,
          displayUnit: ctx.unit,
          displayUnitSymbol: unitSymbol,
          baseBinWidthSeconds: ctx.rawDataset.baseBinWidth,
          baseBinWidthDisplay: UnitManager.fromSeconds(ctx.rawDataset.baseBinWidth, ctx.unit),
          totalBins: rows.length,
          bins: rows,
        };
        return {
          content: JSON.stringify(payload, null, 2),
          fileName: `${baseName}_current_histogram.${ext}`,
          mimeType,
        };
      }

      const headers = [
        'Bin',
        `Time [${unitSymbol}]`,
        'Time (s)',
        'Counts',
        'Error',
        'BinWidth (s)',
        'ExplicitError',
      ];
      const csvRows = rows.map((r) => [
        r.bin,
        r.timeDisplay,
        r.timeSeconds,
        r.counts,
        r.error,
        r.binWidthSeconds,
        r.hasExplicitError,
      ]);
      return {
        content: toCsv(headers, csvRows),
        fileName: `${baseName}_current_histogram.${ext}`,
        mimeType,
      };
    }

    if (target === 'rebinned-histogram') {
      const rows = activeRebinned.x.map((xVal, i) => ({
        bin: i + 1,
        timeDisplay: xVal,
        timeSeconds: activeRebinned.xSeconds[i],
        counts: activeRebinned.y[i],
        error: activeRebinned.err[i],
        inFitRange: activeRebinned.inFitRange[i],
      }));

      if (format === 'json') {
        const payload = {
          exportType: 'rebinned-histogram',
          exportedAt: new Date().toISOString(),
          fileName: ctx.rawDataset.fileName,
          displayUnit: ctx.unit,
          displayUnitSymbol: unitSymbol,
          rebinFactor: activeRebinned.rebinFactor,
          binWidthDisplay: activeRebinned.binWidth,
          binWidthSeconds: activeRebinned.binWidthSeconds,
          uncertaintyFloor: activeRebinned.uncertaintyFloor,
          incompleteBinPolicy: activeRebinned.incompleteBinPolicy,
          droppedTrailingBins: activeRebinned.droppedTrailingBins,
          hasPartialTrailingBin: activeRebinned.hasPartialTrailingBin,
          totalBins: rows.length,
          bins: rows,
        };
        return {
          content: JSON.stringify(payload, null, 2),
          fileName: `${baseName}_rebinned_x${activeRebinned.rebinFactor}.${ext}`,
          mimeType,
        };
      }

      const headers = [
        'Bin',
        `Time [${unitSymbol}]`,
        'Time (s)',
        'Counts',
        'Error',
        'InFitRange',
      ];
      const csvRows = rows.map((r) => [
        r.bin,
        r.timeDisplay,
        r.timeSeconds,
        r.counts,
        r.error,
        r.inFitRange,
      ]);
      return {
        content: toCsv(headers, csvRows),
        fileName: `${baseName}_rebinned_x${activeRebinned.rebinFactor}.${ext}`,
        mimeType,
      };
    }

    if (target === 'fit-results') {
      const { statistics, parameterResults } = activeFitResult;
      const paramRows = parameterResults.map((pRes) => {
        const stateParam = ctx.parameters.find((p) => p.name === pRes.name);
        const isTime = pRes.kind === 'time';
        const initialDisplay = isTime
          ? UnitManager.fromSeconds(pRes.initialValue, ctx.unit)
          : pRes.initialValue;
        const fittedDisplay = isTime
          ? UnitManager.fromSeconds(pRes.value, ctx.unit)
          : pRes.value;
        const uncertaintyDisplay =
          pRes.uncertainty === null
            ? null
            : isTime
              ? UnitManager.fromSeconds(pRes.uncertainty, ctx.unit)
              : pRes.uncertainty;
        const minDisplay = stateParam
          ? isTime
            ? UnitManager.fromSeconds(stateParam.min, ctx.unit)
            : stateParam.min
          : null;
        const maxDisplay = stateParam
          ? isTime
            ? UnitManager.fromSeconds(stateParam.max, ctx.unit)
            : stateParam.max
          : null;

        return {
          name: pRes.name,
          label: pRes.label,
          kind: pRes.kind,
          displayUnit: isTime ? unitSymbol : 'counts',
          initialValue: initialDisplay,
          fittedValue: fittedDisplay,
          uncertainty: uncertaintyDisplay,
          fixed: pRes.fixed,
          minDisplay,
          maxDisplay,
          canonicalSeconds: {
            initialValue: pRes.initialValue,
            fittedValue: pRes.value,
            uncertainty: pRes.uncertainty,
            min: stateParam?.min ?? null,
            max: stateParam?.max ?? null,
          },
        };
      });

      if (format === 'json') {
        const payload = {
          exportType: 'fit-results',
          exportedAt: new Date().toISOString(),
          mode: ctx.mode,
          fileName: ctx.rawDataset.fileName,
          model: {
            id: ctx.model.id,
            displayName: ctx.model.displayName,
          },
          displayUnit: ctx.unit,
          displayUnitSymbol: unitSymbol,
          rebinFactor: activeRebinned.rebinFactor,
          fitRange: {
            enabled: ctx.useFitRange,
            minSeconds: ctx.fitMinSeconds,
            maxSeconds: ctx.fitMaxSeconds,
          },
          status: activeFitResult.status,
          message: activeFitResult.message,
          parameters: paramRows,
          statistics,
        };
        return {
          content: JSON.stringify(payload, null, 2),
          fileName: `${baseName}_fit_results_${ctx.model.id}.${ext}`,
          mimeType,
        };
      }

      const headers = [
        'Model',
        'Parameter',
        'Kind',
        'Unit',
        'InitialValue',
        'FittedValue',
        'Uncertainty',
        'Fixed',
        'Min',
        'Max',
        'Chi2',
        'DOF',
        'ReducedChi2',
        'DataPoints',
        'FreeParameters',
      ];
      const csvRows = paramRows.map((p) => [
        ctx.model.displayName,
        p.name,
        p.kind,
        p.displayUnit,
        p.initialValue,
        p.fittedValue,
        p.uncertainty ?? '',
        p.fixed,
        p.minDisplay ?? '',
        p.maxDisplay ?? '',
        statistics.chi2,
        statistics.dof,
        statistics.reducedChi2,
        statistics.dataPoints,
        statistics.freeParameters,
      ]);
      return {
        content: toCsv(headers, csvRows),
        fileName: `${baseName}_fit_results_${ctx.model.id}.${ext}`,
        mimeType,
      };
    }

    if (target === 'scan-results') {
      const scanResult = ctx.scanResult;
      if (!scanResult) {
        return {
          content: '',
          fileName: `${baseName}_scan_results.${ext}`,
          mimeType,
        };
      }

      const inputParameters = scanResult.inputParameters ?? ctx.parameters;
      const scanParameters = scanResult.axes.map((axis) => {
        const parameter = inputParameters.find((entry) => entry.name === axis.name);
        return {
          name: axis.name,
          label: axis.label,
          kind: axis.kind,
          unit: axis.unit,
          min: parameter?.min ?? null,
          max: parameter?.max ?? null,
          scanStep: parameter?.scanStep ?? null,
          values: axis.values,
        };
      });
      const optimizedNames = Object.keys(scanResult.optimizedValues ?? {});
      const confidenceSummary = scanResult.axes.map((axis) => ({
        name: axis.name,
        label: axis.label,
        unit: axis.unit,
        bestValue: scanResult.globalMinimum?.parameterValues[axis.name] ?? null,
        confidenceIntervals: scanResult.confidenceThresholds.map((threshold) => ({
          sigma: threshold.sigma,
          deltaChi2: threshold.deltaChi2,
          confidenceLevel: threshold.confidenceLevel,
          intervals: scanResult.confidenceIntervals?.[axis.name]?.[threshold.sigma] ?? [],
        })),
      }));

      if (format === 'json') {
        const payload = {
          exportType: 'scan-results',
          exportedAt: new Date().toISOString(),
          fileName: ctx.rawDataset.fileName,
          inputParameters: inputParameters.map((parameter) => ({
            ...parameter,
            fixed: !parameter.fit,
          })),
          scanResults: {
            mode: scanResult.mode,
            dimensions: scanResult.dimensions,
            gridShape: scanResult.gridShape,
            gridOrdering: 'Row-major; the last scan axis changes fastest.',
            deltaChi2Reference: 'globalMinimum.chi2',
            axes: scanParameters,
            summaryTable: {
              confidenceThresholds: scanResult.confidenceThresholds,
              parameters: confidenceSummary,
            },
            chi2: Array.from(scanResult.chi2, exportScanNumber),
            deltaChi2: Array.from(scanResult.deltaChi2, exportScanNumber),
            globalMinimum: scanResult.globalMinimum
              ? {
                  ...scanResult.globalMinimum,
                  chi2: exportScanNumber(scanResult.globalMinimum.chi2),
                }
              : null,
            optimizedValues: scanResult.optimizedValues
              ? Object.fromEntries(
                  Object.entries(scanResult.optimizedValues).map(([name, values]) => [
                    name,
                    Array.from(values, exportScanNumber),
                  ])
                )
              : null,
            totalGridPoints: scanResult.totalGridPoints,
            totalEvaluations: scanResult.totalEvaluations,
            completedEvaluations: scanResult.completedEvaluations,
            status: scanResult.status,
          },
        };
        return {
          content: JSON.stringify(payload, null, 2),
          fileName: `${baseName}_scan_results.${ext}`,
          mimeType,
        };
      }

      const csvSections: string[] = [];
      const appendSectionTable = (
        title: string,
        sectionHeaders: string[],
        sectionRows: (string | number | boolean | null | undefined)[][]
      ) => {
        if (csvSections.length > 0) csvSections.push('');
        csvSections.push(escapeCsvCell(title));
        csvSections.push(toCsv(sectionHeaders, sectionRows));
      };

      appendSectionTable(
        'Input Parameters',
        ['Name', 'Label', 'Kind', 'Unit', 'InitialValue', 'Value', 'Min', 'Max', 'Fit', 'Fixed', 'Scan', 'ScanStep', 'Delta'],
        inputParameters.map((parameter) => [
          parameter.name,
          parameter.label,
          parameter.kind,
          parameter.unit,
          parameter.initialValue,
          parameter.value,
          parameter.min,
          parameter.max,
          parameter.fit,
          !parameter.fit,
          parameter.scan,
          parameter.scanStep,
          parameter.delta ?? null,
        ])
      );

      appendSectionTable(
        'Scan Results — Summary Table',
        [
          'Parameter',
          'Label',
          'Unit',
          'BestValue',
          ...scanResult.confidenceThresholds.flatMap((threshold) => [
            `${threshold.sigma}SigmaDeltaChi2`,
            `${threshold.sigma}SigmaConfidenceLevel`,
            `${threshold.sigma}SigmaIntervals`,
          ]),
        ],
        confidenceSummary.map((summary) => [
          summary.name,
          summary.label,
          summary.unit,
          summary.bestValue,
          ...summary.confidenceIntervals.flatMap((entry) => [
            entry.deltaChi2,
            entry.confidenceLevel,
            JSON.stringify(entry.intervals),
          ]),
        ])
      );

      const metadataHeaders = [
        'ScanMode',
        'Dimensions',
        'GridShape',
        'GridOrdering',
        'DeltaChi2Reference',
        'ScanStatus',
        'TotalGridPoints',
        'TotalEvaluations',
        'CompletedEvaluations',
        'GlobalMinimumChi2',
        'GlobalMinimumGridIndex',
      ];
      const metadataValues: (string | number | null)[] = [
        scanResult.mode,
        scanResult.dimensions,
        JSON.stringify(scanResult.gridShape),
        'Row-major; the last scan axis changes fastest.',
        'GlobalMinimumChi2',
        scanResult.status,
        scanResult.totalGridPoints,
        scanResult.totalEvaluations,
        scanResult.completedEvaluations,
        scanResult.globalMinimum ? exportScanNumber(scanResult.globalMinimum.chi2) : null,
        scanResult.globalMinimum?.gridIndex ?? null,
      ];
      scanResult.confidenceThresholds.forEach((threshold) => {
        metadataHeaders.push(`Confidence${threshold.sigma}SigmaDeltaChi2`);
        metadataValues.push(threshold.deltaChi2);
        metadataHeaders.push(`Confidence${threshold.sigma}SigmaLevel`);
        metadataValues.push(threshold.confidenceLevel);
      });
      scanParameters.forEach((axis, index) => {
        metadataHeaders.push(
          `Axis${index + 1}Name`,
          `Axis${index + 1}Label`,
          `Axis${index + 1}Kind`,
          `Axis${index + 1}Unit`
        );
        metadataValues.push(axis.name, axis.label, axis.kind, axis.unit);
        metadataHeaders.push(
          `Axis${index + 1}RangeMin [${axis.unit}]`,
          `Axis${index + 1}RangeMax [${axis.unit}]`,
          `Axis${index + 1}ScanStep [${axis.unit}]`
        );
        metadataValues.push(axis.min, axis.max, axis.scanStep);
        if (scanResult.globalMinimum) {
          metadataHeaders.push(`GlobalMinimum:${axis.name} [${axis.unit}]`);
          metadataValues.push(scanResult.globalMinimum.parameterValues[axis.name] ?? null);
        }
      });
      optimizedNames.forEach((name) => {
        metadataHeaders.push(`GlobalMinimumOptimized:${name}`);
        metadataValues.push(scanResult.globalMinimum?.optimizedValues?.[name] ?? null);
      });

      const coordinateHeaders = scanParameters.map((axis) => `${axis.name} [${axis.unit}]`);
      const nuisanceHeaders = optimizedNames.map((name) => `Optimized:${name}`);
      const headers = [
        'GridIndex',
        ...metadataHeaders,
        ...coordinateHeaders,
        'Chi2',
        'DeltaChi2',
        ...nuisanceHeaders,
      ];
      const rows = Array.from({ length: scanResult.totalGridPoints }, (_, gridIndex) => {
        const coordinates = scanCoordinates(gridIndex, scanResult.gridShape);
        return [
          gridIndex,
          ...metadataValues,
          ...coordinates.map((coordinate, dimension) =>
            scanResult.axes[dimension].values[coordinate]
          ),
          exportScanNumber(scanResult.chi2[gridIndex]),
          exportScanNumber(scanResult.deltaChi2[gridIndex]),
          ...optimizedNames.map((name) =>
            exportScanNumber(scanResult.optimizedValues![name][gridIndex])
          ),
        ];
      });
      csvSections.push('');
      csvSections.push('Scan Results — Grid Data');
      csvSections.push(toCsv(headers, rows));
      return {
        content: csvSections.join('\n'),
        fileName: `${baseName}_scan_results.${ext}`,
        mimeType,
      };
    }

    if (target === 'fitted-curve') {
      const compSpecs = ctx.model.components;
      const points = activeFitResult.curveX.map((xDisp, idx) => {
        const compValues: Record<string, number> = {};
        for (const comp of compSpecs) {
          compValues[comp.id] = activeFitResult.curveEval.components[comp.id]?.[idx] ?? 0;
        }
        return {
          index: idx + 1,
          timeDisplay: xDisp,
          timeSeconds: UnitManager.toSeconds(xDisp, ctx.unit),
          totalFit: activeFitResult.curveEval.total[idx] ?? 0,
          components: compValues,
        };
      });

      if (format === 'json') {
        const payload = {
          exportType: 'fitted-curve',
          exportedAt: new Date().toISOString(),
          fileName: ctx.rawDataset.fileName,
          modelId: ctx.model.id,
          modelName: ctx.model.displayName,
          displayUnit: ctx.unit,
          displayUnitSymbol: unitSymbol,
          componentLabels: Object.fromEntries(compSpecs.map((c) => [c.id, c.label])),
          points,
        };
        return {
          content: JSON.stringify(payload, null, 2),
          fileName: `${baseName}_fitted_curve_${ctx.model.id}.${ext}`,
          mimeType,
        };
      }

      const headers = [
        'Point',
        `Time [${unitSymbol}]`,
        'Time (s)',
        'TotalFit',
        ...compSpecs.map((c) => c.label),
      ];
      const csvRows = points.map((pt) => [
        pt.index,
        pt.timeDisplay,
        pt.timeSeconds,
        pt.totalFit,
        ...compSpecs.map((c) => pt.components[c.id]),
      ]);
      return {
        content: toCsv(headers, csvRows),
        fileName: `${baseName}_fitted_curve_${ctx.model.id}.${ext}`,
        mimeType,
      };
    }

    if (target === 'residuals') {
      const absRes = computeResiduals(activeRebinned, activeFitResult.binEval.total, 'raw');
      const normRes = computeResiduals(
        activeRebinned,
        activeFitResult.binEval.total,
        'standardized'
      );
      const relRes = computeResiduals(
        activeRebinned,
        activeFitResult.binEval.total,
        'relative'
      );

      const rows = activeRebinned.x.map((xDisp, idx) => ({
        bin: idx + 1,
        timeDisplay: xDisp,
        timeSeconds: activeRebinned.xSeconds[idx],
        counts: activeRebinned.y[idx],
        error: activeRebinned.err[idx],
        modelTotal: activeFitResult.binEval.total[idx] ?? 0,
        absoluteResidual: absRes[idx] ?? 0,
        normalizedResidual: normRes[idx] ?? 0,
        relativeResidual: relRes[idx] ?? 0,
        inFitRange: activeRebinned.inFitRange[idx],
      }));

      if (format === 'json') {
        const payload = {
          exportType: 'residuals',
          exportedAt: new Date().toISOString(),
          fileName: ctx.rawDataset.fileName,
          modelId: ctx.model.id,
          modelName: ctx.model.displayName,
          displayUnit: ctx.unit,
          displayUnitSymbol: unitSymbol,
          activeResidualMode: ctx.viewOptions.residualMode,
          bins: rows,
        };
        return {
          content: JSON.stringify(payload, null, 2),
          fileName: `${baseName}_residuals_${ctx.model.id}.${ext}`,
          mimeType,
        };
      }

      const headers = [
        'Bin',
        `Time [${unitSymbol}]`,
        'Time (s)',
        'Counts',
        'Error',
        'ModelTotal',
        'AbsoluteResidual (Data-Fit)',
        'NormalizedResidual ((Data-Fit)/sigma)',
        'RelativeResidual ((Data-Fit)/Fit)',
        'InFitRange',
      ];
      const csvRows = rows.map((r) => [
        r.bin,
        r.timeDisplay,
        r.timeSeconds,
        r.counts,
        r.error,
        r.modelTotal,
        r.absoluteResidual,
        r.normalizedResidual,
        r.relativeResidual,
        r.inFitRange,
      ]);
      return {
        content: toCsv(headers, csvRows),
        fileName: `${baseName}_residuals_${ctx.model.id}.${ext}`,
        mimeType,
      };
    }

    // model-config
    const snapshot = this.buildConfigSnapshot(ctx);
    if (format === 'json') {
      return {
        content: JSON.stringify(snapshot, null, 2),
        fileName: `${baseName}_bateman_config_${ctx.mode}_${ctx.model.id}.${ext}`,
        mimeType,
      };
    }

    const headers = [
      'ModelId',
      'ModelName',
      'Parameter',
      'Kind',
      'CanonicalUnit',
      'InitialValue',
      'Value',
      'Min',
      'Max',
      'Fit',
      'Fixed',
      'UseFitRange',
      'FitMin_s',
      'FitMax_s',
      'DisplayUnit',
      'BinWidthValue',
      'BinWidthUnit',
      'RebinFactor',
      'UncertaintyFloor',
      'IncompleteBinPolicy',
      'ShowTotalFit',
      'ShowFitRange',
      'ResidualMode',
      'YScale',
    ];
    const csvRows = ctx.parameters.map((p) => [
      ctx.model.id,
      ctx.model.displayName,
      p.name,
      p.kind,
      p.unit,
      p.initialValue,
      p.value,
      p.min,
      p.max,
      p.fit,
      !p.fit,
      ctx.useFitRange,
      ctx.fitMinSeconds,
      ctx.fitMaxSeconds,
      ctx.unit,
      ctx.binWidthValue,
      ctx.binWidthUnit,
      ctx.rebinFactor,
      ctx.uncertaintyFloor,
      ctx.incompleteBinPolicy,
      ctx.viewOptions.showTotalFit,
      ctx.viewOptions.showFitRange,
      ctx.viewOptions.residualMode,
      ctx.viewOptions.yScale,
    ]);
    return {
      content: toCsv(headers, csvRows),
      fileName: `${baseName}_bateman_config_${ctx.mode}_${ctx.model.id}.${ext}`,
      mimeType,
    };
  },
};
