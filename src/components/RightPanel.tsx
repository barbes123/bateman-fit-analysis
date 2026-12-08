import React from 'react';
import { Play, Square } from 'lucide-react';
import {
  AnalysisMode,
  CenterTabId,
  Chi2ScanEstimate,
  Chi2ScanProgress,
  Chi2ScanResult,
  DrainPlotStyle,
  FitResult,
  MapColorscale,
  MapEvaluationResult,
  MapPlotType,
  MapViewOptions,
  MapZMetric,
  PhysicsModelDefinition,
  PlotVisibilityOptions,
  RebinnedHistogram,
  ResidualMode,
  TimeUnitId,
} from '../types/analysis';
import { UnitManager } from '../modules/UnitManager';
import { PanelSection } from './PanelSection';

interface RightPanelProps {
  mode: AnalysisMode;
  rebinned: RebinnedHistogram;
  fitResult: FitResult;
  mapResult: MapEvaluationResult;
  model: PhysicsModelDefinition;
  unit: TimeUnitId;
  autoFit: boolean;
  onToggleAutoFit: (enabled: boolean) => void;
  optimizeMap: boolean;
  onToggleOptimizeMap: (enabled: boolean) => void;
  isScanning: boolean;
  scanEstimate: Chi2ScanEstimate;
  scanProgress: Chi2ScanProgress | null;
  scanResult: Chi2ScanResult | null;
  scanError: string | null;
  onRunMapScan: () => void;
  onStopMapScan: () => void;
  isFitting: boolean;
  onRunFit: () => void;
  onStopFit: () => void;
  viewOptions: PlotVisibilityOptions;
  onUpdateViewOptions: (patch: Partial<PlotVisibilityOptions>) => void;
  onToggleComponent: (compId: string, visible: boolean) => void;
  mapOptions: MapViewOptions;
  onUpdateMapOptions: (patch: Partial<MapViewOptions>) => void;
  onOpenTab: (tab: CenterTabId) => void;
}

function formatFitValue(val: number): string {
  if (Math.abs(val) >= 1e5 || (Math.abs(val) > 0 && Math.abs(val) < 1e-3)) {
    return val.toExponential(3);
  }
  if (Math.abs(val) >= 100) return val.toFixed(1);
  if (Math.abs(val) >= 10) return val.toFixed(2);
  return val.toFixed(3);
}

function formatUncertainty(val: number): string {
  if (Math.abs(val) >= 1e4 || (Math.abs(val) > 0 && Math.abs(val) < 1e-3)) {
    return `± ${val.toExponential(2)}`;
  }
  if (Math.abs(val) >= 10) return `± ${val.toFixed(1)}`;
  if (Math.abs(val) >= 1) return `± ${val.toFixed(2)}`;
  return `± ${val.toFixed(3)}`;
}

const LineSwatch: React.FC<{ color: string; dash: string }> = ({ color, dash }) => {
  const strokeDasharray =
    dash === 'dash' ? '5 3' : dash === 'dot' ? '2 3' : dash === 'dashdot' ? '6 2 2 2' : undefined;
  return (
    <svg width="36" height="10" viewBox="0 0 36 10" aria-hidden="true">
      <line
        x1="1"
        y1="5"
        x2="35"
        y2="5"
        stroke={color}
        strokeWidth="2.2"
        strokeDasharray={strokeDasharray}
      />
    </svg>
  );
};

export const RightPanel: React.FC<RightPanelProps> = ({
  mode,
  rebinned,
  fitResult,
  mapResult,
  model,
  unit,
  autoFit,
  onToggleAutoFit,
  optimizeMap,
  onToggleOptimizeMap,
  isScanning,
  scanEstimate,
  scanProgress,
  scanResult,
  scanError,
  onRunMapScan,
  onStopMapScan,
  isFitting,
  onRunFit,
  onStopFit,
  viewOptions,
  onUpdateViewOptions,
  onToggleComponent,
  mapOptions,
  onUpdateMapOptions,
  onOpenTab,
}) => {
  const unitSymbol = UnitManager.getSymbol(unit);

  // Drain mode: experimental histogram statistics & visualization options only
  if (mode === 'drain') {
    let totalCounts = 0;
    let peakCounts = 0;
    for (const y of rebinned.y) {
      totalCounts += y;
      if (y > peakCounts) peakCounts = y;
    }
    const meanCounts = rebinned.y.length > 0 ? totalCounts / rebinned.y.length : 0;

    return (
        <aside className="w-full lg:w-[360px] xl:w-[380px] shrink-0 flex flex-col gap-2.5">
      {/* <aside className="w-full lg:w-[278px] xl:w-[292px] shrink-0 flex flex-col gap-2.5"> */}
        <PanelSection title="Histogram Summary">
          <dl className="grid grid-cols-[128px_14px_1fr] gap-y-1.5 text-[12px] text-slate-800">
            <dt className="font-medium text-slate-700">Rebinned points</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {rebinned.x.length}
            </dd>

            <dt className="font-medium text-slate-700">Bin width</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {UnitManager.formatCompact(rebinned.binWidth, 3)} {unitSymbol}
            </dd>

            <dt className="font-medium text-slate-700">Total counts</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {totalCounts.toLocaleString(undefined, { maximumFractionDigits: 1 })}
            </dd>

            <dt className="font-medium text-slate-700">Peak bin counts</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {peakCounts.toFixed(1)}
            </dd>

            <dt className="font-medium text-slate-700">Mean / bin</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {meanCounts.toFixed(2)}
            </dd>
          </dl>
        </PanelSection>

        <PanelSection title="View / Options">
          <div className="flex flex-col gap-2.5 text-[12px]">
            <label className="inline-flex items-center gap-2 text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={viewOptions.showErrorBars}
                onChange={(e) =>
                  onUpdateViewOptions({ showErrorBars: e.target.checked })
                }
                className="w-3.5 h-3.5 accent-[#2b6096]"
              />
              <span>Show √N error bars</span>
            </label>

            <div className="flex items-center justify-between gap-2">
              <label htmlFor="drain-style-select" className="text-slate-700 shrink-0">
                Histogram style:
              </label>
              <select
                id="drain-style-select"
                value={viewOptions.drainStyle}
                onChange={(e) =>
                  onUpdateViewOptions({
                    drainStyle: e.target.value as DrainPlotStyle,
                  })
                }
                className="flex-1 px-2 py-1 text-[12px] bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
              >
                <option value="markers">Data markers</option>
                <option value="step">Step outline</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-700 shrink-0">Y-axis scale:</span>
              <div className="inline-flex border border-slate-300 rounded-[3px] overflow-hidden">
                <button
                  type="button"
                  onClick={() => onUpdateViewOptions({ yScale: 'linear' })}
                  className={`px-2.5 py-0.5 text-[11.5px] font-medium cursor-pointer transition-colors ${
                    viewOptions.yScale === 'linear'
                      ? 'bg-[#2b6096] text-white'
                      : 'bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Linear
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateViewOptions({ yScale: 'log' })}
                  className={`px-2.5 py-0.5 text-[11.5px] font-medium cursor-pointer transition-colors border-l border-slate-300 ${
                    viewOptions.yScale === 'log'
                      ? 'bg-[#2b6096] text-white'
                      : 'bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Log
                </button>
              </div>
            </div>
          </div>
        </PanelSection>
      </aside>
    );
  }

  // Map mode: batch 3D mapping controls, slice selector, and 3D map options
  if (mode === 'map') {
    const activeSlice =
      mapResult.slices[mapOptions.selectedSliceIndex] ?? mapResult.slices[0];

    return (
      <aside className="w-full lg:w-[360px] xl:w-[380px] shrink-0 flex flex-col gap-2.5">

      {/* <aside className="w-full lg:w-[278px] xl:w-[292px] shrink-0 flex flex-col gap-2.5"> */}
        <PanelSection title="Map Processing Control">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRunMapScan}
                disabled={isScanning || Boolean(scanEstimate.error)}
                className="w-[104px] shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[12.5px] font-semibold text-white bg-gradient-to-b from-[#349440] to-[#267330] hover:from-[#3ba548] hover:to-[#2c8237] disabled:opacity-60 border border-[#1f5f27] rounded-[3px] shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Run Map</span>
              </button>

              <button
                type="button"
                onClick={onStopMapScan}
                disabled={!isScanning}
                className="w-[104px] shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 bg-gradient-to-b from-[#f1f5f9] to-[#e2e8f0] hover:from-[#e2e8f0] hover:to-[#cbd5e1] disabled:opacity-50 border border-slate-300 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Square className="w-3 h-3 fill-slate-500 text-slate-500" aria-hidden="true" />
                <span>Stop</span>
              </button>

              <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-800 cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={optimizeMap}
                  onChange={(e) => onToggleOptimizeMap(e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#2b6096]"
                />
                <span>Optimization</span>
              </label>
            </div>

            <div aria-live="polite" className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-[3px] px-2 py-1 leading-snug">
              <p>
                {scanEstimate.error
                  ? scanEstimate.error
                  : `Grid: ${scanEstimate.totalGridPoints.toLocaleString()} points × ${mapResult.processedCount} slices = ${scanEstimate.totalEvaluations.toLocaleString()} χ² evaluations.`}
              </p>
              {scanEstimate.totalEvaluations >= 250_000 && (
                <p className="mt-1 text-amber-700">
                  Large scan. Optimization: {optimizeMap ? 'on' : 'off'}; results may require substantial browser memory.
                </p>
              )}
              {isScanning && scanProgress && (
                <p className="mt-1 text-blue-700">
                  {scanProgress.optimizationIteration !== undefined
                    ? `Optimizing point ${scanProgress.gridIndex + 1} for slice ${scanProgress.sliceIndex + 1}, iteration ${scanProgress.optimizationIteration}/${scanProgress.maxIterations}; χ² ${scanProgress.chi2?.toPrecision(5) ?? '—'}.`
                    : `Scanning: ${scanProgress.completedEvaluations.toLocaleString()} / ${scanProgress.totalEvaluations.toLocaleString()} slice evaluations.`}
                </p>
              )}
              {scanError && <p className="mt-1 text-red-700">{scanError}</p>}
              {scanResult?.globalMinimum && (
                <p className="mt-1 text-green-700">
                  {scanResult.status === 'complete' ? 'Scan complete' : 'Scan cancelled'}; global χ² {scanResult.globalMinimum.chi2.toPrecision(6)} in {scanResult.globalMinimum.sliceId}.
                </p>
              )}
              {scanResult && !scanResult.globalMinimum && (
                <p className="mt-1 text-amber-700">
                  Scan {scanResult.status}; no valid χ² point was completed.
                </p>
              )}
              {!isScanning && !scanResult && !scanError && !scanEstimate.error && (
                <p className="mt-1">Processed {mapResult.processedCount} histograms with {model.displayName}.</p>
              )}
            </div>
          </div>
        </PanelSection>

        <PanelSection title="Map Summary">
          <dl className="grid grid-cols-[132px_14px_1fr] gap-y-1 text-[12px] text-slate-800">
            <dt className="font-medium text-slate-700">Histograms</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {mapResult.processedCount}
            </dd>

            <dt className="font-medium text-slate-700">Max bin counts</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {mapResult.maxCounts.toFixed(1)}
            </dd>

            <dt className="font-medium text-slate-700">Mean χ² / ν</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {mapResult.meanReducedChi2.toFixed(2)}
            </dd>

            {activeSlice && (
              <>
                <dt className="font-medium text-slate-700">Selected slice</dt>
                <dd className="text-slate-500">=</dd>
                <dd className="font-mono-tabular font-semibold text-slate-900 truncate">
                  {activeSlice.label}
                </dd>

                <dt className="font-medium text-slate-700">Slice χ² / ν</dt>
                <dd className="text-slate-500">=</dd>
                <dd className="font-mono-tabular font-semibold text-slate-900">
                  {activeSlice.fitResult.statistics.reducedChi2.toFixed(2)}
                </dd>
              </>
            )}
          </dl>
        </PanelSection>

        <PanelSection title="3D Map / View Options">
          <div className="flex flex-col gap-2 text-[12px]">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="map-plot-type" className="text-slate-700 shrink-0">
                Plot type:
              </label>
              <select
                id="map-plot-type"
                value={mapOptions.plotType}
                onChange={(e) =>
                  onUpdateMapOptions({ plotType: e.target.value as MapPlotType })
                }
                className="flex-1 px-2 py-1 text-[12px] bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
              >
                <option value="surface">3D Surface</option>
                <option value="heatmap">2D Intensity Map</option>
                <option value="waterfall">3D Waterfall</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label htmlFor="map-z-metric" className="text-slate-700 shrink-0">
                Z-axis value:
              </label>
              <select
                id="map-z-metric"
                value={mapOptions.zMetric}
                onChange={(e) =>
                  onUpdateMapOptions({ zMetric: e.target.value as MapZMetric })
                }
                className="flex-1 px-2 py-1 text-[12px] bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
              >
                <option value="data">Experimental Counts</option>
                <option value="model">Theoretical Model</option>
                <option value="residuals">Residuals</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label htmlFor="map-colorscale" className="text-slate-700 shrink-0">
                Colorscale:
              </label>
              <select
                id="map-colorscale"
                value={mapOptions.colorscale}
                onChange={(e) =>
                  onUpdateMapOptions({ colorscale: e.target.value as MapColorscale })
                }
                className="flex-1 px-2 py-1 text-[12px] bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
              >
                <option value="Viridis">Viridis</option>
                <option value="Cividis">Cividis</option>
                <option value="YlGnBu">YlGnBu</option>
                <option value="Plasma">Plasma</option>
              </select>
            </div>

            {mapResult.slices.length > 0 && (
              <div className="pt-1.5 border-t border-slate-200 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="map-slice-select" className="text-slate-700">
                    Inspect slice:
                  </label>
                  <span className="font-mono-tabular text-[11.5px] text-slate-600">
                    #{mapOptions.selectedSliceIndex + 1} / {mapResult.slices.length}
                  </span>
                </div>
                <select
                  id="map-slice-select"
                  value={mapOptions.selectedSliceIndex}
                  onChange={(e) =>
                    onUpdateMapOptions({
                      selectedSliceIndex: parseInt(e.target.value, 10) || 0,
                    })
                  }
                  className="w-full px-2 py-1 text-[12px] bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
                >
                  {mapResult.slices.map((s, idx) => (
                    <option key={s.sliceId} value={idx}>
                      {idx + 1}. {s.label} (peak: {s.peakCounts.toFixed(0)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between gap-2">
              <label htmlFor="map-residuals-select" className="text-slate-700 shrink-0">
                Residuals:
              </label>
              <select
                id="map-residuals-select"
                value={viewOptions.residualMode}
                onChange={(e) =>
                  onUpdateViewOptions({ residualMode: e.target.value as ResidualMode })
                }
                className="flex-1 px-2 py-1 text-[12px] bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
              >
                <option value="standardized">Normalized ((Data − Fit) / σ)</option>
                <option value="raw">Absolute (Data − Fit)</option>
                <option value="relative">Relative ((Data − Fit) / Fit)</option>
              </select>
            </div>
          </div>
        </PanelSection>
      </aside>
    );
  }

  // Single mode: full original Fit Control, Fit Results, Fit Statistics, and View/Options
  const { statistics, parameterResults } = fitResult;

  return (
    <aside className="w-full lg:w-[356px] xl:w-[382px] shrink-0 flex flex-col gap-2.5">
      {/* 1. Fit Control */}
      <PanelSection title="Fit Control">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRunFit}
              disabled={isFitting}
              className="w-[104px] shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[12.5px] font-semibold text-white bg-gradient-to-b from-[#349440] to-[#267330] hover:from-[#3ba548] hover:to-[#2c8237] disabled:opacity-60 border border-[#1f5f27] rounded-[3px] shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Fit</span>
            </button>

            <button
              type="button"
              onClick={onStopFit}
              className="w-[104px] shrink-0 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium text-slate-700 bg-gradient-to-b from-[#f1f5f9] to-[#e2e8f0] hover:from-[#e2e8f0] hover:to-[#cbd5e1] border border-slate-300 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-slate-500 text-slate-500" aria-hidden="true" />
              <span>Stop</span>
            </button>

            <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-800 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={autoFit}
                onChange={(e) => onToggleAutoFit(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#2b6096]"
              />
              <span>Auto fit</span>
            </label>
          </div>

          <p aria-live="polite" className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-[3px] px-2 py-1 leading-snug">
            <strong className={
              fitResult.status === 'converged'
                ? 'text-green-700'
                : fitResult.status === 'error' || fitResult.status === 'max-iterations'
                  ? 'text-red-700'
                  : fitResult.status === 'stopped'
                    ? 'text-amber-700'
                    : 'text-slate-700'
            }>
              {fitResult.status === 'converged'
                ? `Converged in ${fitResult.iterations} iterations. `
                : fitResult.status === 'max-iterations'
                  ? `Not converged after ${fitResult.iterations} iterations. `
                  : fitResult.status === 'stopped'
                    ? 'Stopped. '
                    : fitResult.status === 'error'
                      ? 'Fit failed. '
                      : 'Preview. '}
            </strong>
            {fitResult.message}
          </p>
        </div>
      </PanelSection>

      {/* 2. Fit Results */}
      <PanelSection title="Fit Results" bodyClassName="p-2">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11.5px]">
            <thead>
              <tr className="bg-[#eef3f8] text-slate-700 border-b border-slate-300">
                <th className="py-1 px-1 text-left font-semibold whitespace-nowrap">
                  Parameter
                </th>
                <th className="py-1 px-1 text-right font-semibold whitespace-nowrap">
                  Initial value
                </th>
                <th className="py-1 px-1 text-right font-semibold whitespace-nowrap">
                  Fitted value
                </th>
                <th className="py-1 px-1 text-right font-semibold whitespace-nowrap">
                  Uncertainty
                </th>
                <th className="py-1 px-1 text-center font-semibold whitespace-nowrap">
                  Fixed
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {parameterResults.map((res) => {
                const isTime = res.kind === 'time';
                const displayLabel = UnitManager.formatParameterLabel(
                  res.label,
                  res.kind,
                  unit
                );
                const displayInitial = isTime
                  ? UnitManager.fromSeconds(res.initialValue, unit)
                  : res.initialValue;
                const displayVal = isTime
                  ? UnitManager.fromSeconds(res.value, unit)
                  : res.value;
                const displayUnc =
                  res.uncertainty === null
                    ? null
                    : isTime
                      ? UnitManager.fromSeconds(res.uncertainty, unit)
                      : res.uncertainty;
                const hasLimitError =
                  !res.fixed &&
                  res.limitHit !== null &&
                  (fitResult.status === 'converged' ||
                    fitResult.status === 'max-iterations' ||
                    fitResult.status === 'stopped');
                return (
                  <tr key={res.name} className="hover:bg-slate-50">
                    <td className="py-1 px-1 text-slate-800 font-medium whitespace-nowrap">
                      {displayLabel}
                    </td>
                    <td className="py-1 px-1 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                      {formatFitValue(displayInitial)}
                    </td>
                    <td className="py-1 px-1 text-right font-mono-tabular font-medium text-slate-900 whitespace-nowrap">
                      {formatFitValue(displayVal)}
                    </td>
                    <td className="py-1 px-1 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                      {hasLimitError ? (
                        <span className="text-red-700 font-semibold">
                          [{res.limitHit} limit]
                        </span>
                      ) : res.fixed || displayUnc === null ? (
                        '–'
                      ) : (
                        formatUncertainty(displayUnc)
                      )}
                    </td>
                    <td className="py-1 px-1 text-center whitespace-nowrap">
                      <span
                        className={
                          res.fixed
                            ? 'text-slate-600 font-medium'
                            : 'text-slate-400'
                        }
                      >
                        {res.fixed ? 'Yes' : 'No'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </PanelSection>

      {/* 3. Fit Statistics */}
      <PanelSection title="Fit Statistics">
        <div className="flex flex-col gap-2.5">
          <dl className="grid grid-cols-[120px_14px_1fr] gap-y-1 text-[12px] text-slate-800">
            <dt className="font-medium text-slate-700">χ²</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {statistics.chi2.toFixed(1)}
            </dd>

            <dt className="font-medium text-slate-700">ν (dof)</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {statistics.dof}
            </dd>

            <dt className="font-medium text-slate-700">χ² / ν</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {statistics.reducedChi2.toFixed(2)}
            </dd>

            <dt className="font-medium text-slate-700">Data points</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {statistics.dataPoints}
            </dd>

            <dt className="font-medium text-slate-700">Free parameters</dt>
            <dd className="text-slate-500">=</dd>
            <dd className="font-mono-tabular font-semibold text-slate-900">
              {statistics.freeParameters}
            </dd>
          </dl>

          <div className="pt-2 border-t border-slate-200 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onOpenTab('covariance')}
              className="px-2 py-1 text-[11.5px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap"
            >
              Covariance Matrix
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('correlation')}
              className="px-2 py-1 text-[11.5px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap"
            >
              Correlation Matrix
            </button>
          </div>
        </div>
      </PanelSection>

      {/* 4. View / Options */}
      <PanelSection title="View / Options">
        <div className="flex flex-col gap-2 text-[12px]">
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={viewOptions.showTotalFit}
                onChange={(e) => onUpdateViewOptions({ showTotalFit: e.target.checked })}
                className="w-3.5 h-3.5 accent-[#2b6096]"
              />
              <span>Show total fit</span>
            </label>
            <LineSwatch color="#ef4444" dash="solid" />
          </div>

          {model.components.map((comp) => (
            <div key={comp.id} className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-slate-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={viewOptions.visibleComponents[comp.id] !== false}
                  onChange={(e) => onToggleComponent(comp.id, e.target.checked)}
                  className="w-3.5 h-3.5 accent-[#2b6096]"
                />
                <span>Show {comp.label.toLowerCase()}</span>
              </label>
              <LineSwatch color={comp.color} dash={comp.dash} />
            </div>
          ))}

          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={viewOptions.showFitRange}
                onChange={(e) => onUpdateViewOptions({ showFitRange: e.target.checked })}
                className="w-3.5 h-3.5 accent-[#2b6096]"
              />
              <span>Show fit range</span>
            </label>
            <span
              aria-hidden="true"
              className="w-9 h-3.5 bg-blue-100 border border-dashed border-blue-500 rounded-[2px]"
            />
          </div>

          <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between gap-2">
            <label htmlFor="residuals-mode-select" className="text-slate-700 shrink-0">
              Residuals:
            </label>
            <select
              id="residuals-mode-select"
              value={viewOptions.residualMode}
              onChange={(e) =>
                onUpdateViewOptions({ residualMode: e.target.value as ResidualMode })
              }
              className="flex-1 px-2 py-1 text-[12px] bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
            >
              <option value="standardized">Normalized ((Data − Fit) / σ)</option>
              <option value="raw">Absolute (Data − Fit)</option>
              <option value="relative">Relative ((Data − Fit) / Fit)</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-700 shrink-0">Y-axis scale:</span>
            <div className="inline-flex border border-slate-300 rounded-[3px] overflow-hidden">
              <button
                type="button"
                onClick={() => onUpdateViewOptions({ yScale: 'linear' })}
                className={`px-2.5 py-0.5 text-[11.5px] font-medium cursor-pointer transition-colors ${
                  viewOptions.yScale === 'linear'
                    ? 'bg-[#2b6096] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Linear
              </button>
              <button
                type="button"
                onClick={() => onUpdateViewOptions({ yScale: 'log' })}
                className={`px-2.5 py-0.5 text-[11.5px] font-medium cursor-pointer transition-colors border-l border-slate-300 ${
                  viewOptions.yScale === 'log'
                    ? 'bg-[#2b6096] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Log
              </button>
            </div>
          </div>
        </div>
      </PanelSection>
    </aside>
  );
};
