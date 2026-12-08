import React, { useMemo, useState } from 'react';
import {
  AnalysisMode,
  Chi2ScanMetric,
  Chi2ScanResult,
  CenterTabId,
  FitResult,
  MapDataset,
  MapEvaluationResult,
  MapViewOptions,
  PhysicsModelDefinition,
  PlotVisibilityOptions,
  RebinnedHistogram,
  TimeUnitId,
} from '../types/analysis';
import {
  buildChi2Scan1DFigure,
  buildChi2Scan2DFigure,
  buildChi2Scan3DFigure,
  computeResiduals,
  getChi2ScanConfidenceIntervals,
  PlotManager,
} from '../modules/PlotManager';
import { UnitManager } from '../modules/UnitManager';
import { PlotlyChart } from './PlotlyChart';

interface CentralPanelProps {
  mode: AnalysisMode;
  activeTab: CenterTabId;
  onTabChange: (tab: CenterTabId) => void;
  fileName: string;
  histogram: RebinnedHistogram;
  fitResult: FitResult;
  mapDataset: MapDataset;
  mapResult: MapEvaluationResult;
  mapOptions: MapViewOptions;
  onSelectSlice: (index: number) => void;
  model: PhysicsModelDefinition;
  unit: TimeUnitId;
  useFitRange: boolean;
  fitMin: number;
  fitMax: number;
  viewOptions: PlotVisibilityOptions;
  scanResult: Chi2ScanResult | null;
  onClearScan: () => void;
}

const DRAIN_TABS: { id: CenterTabId; label: string }[] = [
  { id: 'fit-plot', label: 'Histogram' },
  { id: 'data', label: 'Data' },
];

const SINGLE_TABS: { id: CenterTabId; label: string }[] = [
  { id: 'fit-plot', label: 'Fit Plot' },
  { id: 'components', label: 'Components' },
  { id: 'data', label: 'Data' },
  { id: 'residuals', label: 'Residuals' },
  { id: 'covariance', label: 'Covariance' },
  { id: 'correlation', label: 'Correlation' },
];

const MAP_TABS: { id: CenterTabId; label: string }[] = [
  { id: 'map-3d', label: '3D Map' },
  { id: 'slice-fit', label: 'Slice Fit' },
  { id: 'parameter-map', label: 'Yield Profile' },
  { id: 'chi2-scan', label: 'χ² Scan' },
  { id: 'data', label: 'Data' },
];

export const CentralPanel: React.FC<CentralPanelProps> = ({
  mode,
  activeTab,
  onTabChange,
  fileName,
  histogram,
  fitResult,
  mapDataset,
  mapResult,
  mapOptions,
  onSelectSlice,
  model,
  unit,
  useFitRange,
  fitMin,
  fitMax,
  viewOptions,
  scanResult,
  onClearScan,
}) => {
  const [scanMetric, setScanMetric] = useState<Chi2ScanMetric>('deltaChi2');
  const [confidenceSigma, setConfidenceSigma] = useState<1 | 2 | 3>(1);
  const [genericTablePage, setGenericTablePage] = useState(0);
  const unitSymbol = UnitManager.getSymbol(unit);

  const visibleTabs =
    mode === 'drain' ? DRAIN_TABS : mode === 'map' ? MAP_TABS : SINGLE_TABS;

  const effectiveTab: CenterTabId = visibleTabs.some((t) => t.id === activeTab)
    ? activeTab
    : visibleTabs[0].id;

  const drainFigure = useMemo(
    () => PlotManager.buildDrainHistogramFigure(histogram, unit, viewOptions, fileName),
    [histogram, unit, viewOptions, fileName]
  );

  const fitMinDisplay = UnitManager.fromSeconds(fitMin, unit);
  const fitMaxDisplay = UnitManager.fromSeconds(fitMax, unit);

  const mainFigure = useMemo(
    () =>
      PlotManager.buildMainAndResidualFigure(
        histogram,
        fitResult,
        model,
        unit,
        useFitRange,
        fitMinDisplay,
        fitMaxDisplay,
        viewOptions
      ),
    [histogram, fitResult, model, unit, useFitRange, fitMinDisplay, fitMaxDisplay, viewOptions]
  );

  const componentsFigure = useMemo(
    () => PlotManager.buildComponentsFigure(fitResult, model, unit),
    [fitResult, model, unit]
  );

  const residualsFigure = useMemo(
    () =>
      PlotManager.buildResidualsFigure(
        histogram,
        fitResult,
        unit,
        useFitRange,
        viewOptions.residualMode
      ),
    [histogram, fitResult, unit, useFitRange, viewOptions.residualMode]
  );

  const covarianceFigure = useMemo(
    () =>
      PlotManager.buildMatrixHeatmap(
        fitResult.statistics.parameterNames,
        fitResult.statistics.covarianceMatrix,
        'covariance'
      ),
    [fitResult.statistics.parameterNames, fitResult.statistics.covarianceMatrix]
  );

  const correlationFigure = useMemo(
    () =>
      PlotManager.buildMatrixHeatmap(
        fitResult.statistics.parameterNames,
        fitResult.statistics.correlationMatrix,
        'correlation'
      ),
    [fitResult.statistics.parameterNames, fitResult.statistics.correlationMatrix]
  );

  const map3DFigure = useMemo(
    () =>
      PlotManager.buildMap3DFigure(
        mapResult,
        mapDataset.scanAxisLabel,
        unit,
        mapOptions,
        viewOptions.residualMode
      ),
    [mapResult, mapDataset.scanAxisLabel, unit, mapOptions, viewOptions.residualMode]
  );

  const selectedSlice =
    mapResult.slices[mapOptions.selectedSliceIndex] ?? mapResult.slices[0];

  const sliceFitFigure = useMemo(() => {
    if (!selectedSlice) {
      return { data: [], layout: {} };
    }
    return PlotManager.buildMainAndResidualFigure(
      selectedSlice.rebinned,
      selectedSlice.fitResult,
      model,
      unit,
      useFitRange,
      fitMinDisplay,
      fitMaxDisplay,
      viewOptions
    );
  }, [selectedSlice, model, unit, useFitRange, fitMinDisplay, fitMaxDisplay, viewOptions]);

  const parameterMapFigure = useMemo(
    () => PlotManager.buildParameterMapFigure(mapResult, mapDataset.scanAxisLabel),
    [mapResult, mapDataset.scanAxisLabel]
  );

  const scanSliceIndex = scanResult
    ? Math.max(0, Math.min(mapOptions.selectedSliceIndex, scanResult.slices.length - 1))
    : 0;
  const selectedScanSlice = scanResult?.slices[scanSliceIndex];
  const scanFigure = useMemo(() => {
    if (!scanResult) return { data: [], layout: {} };
    if (scanResult.dimensions === 1) {
      return buildChi2Scan1DFigure(scanResult, scanSliceIndex, scanMetric, confidenceSigma, unit);
    }
    if (scanResult.dimensions === 2) {
      return buildChi2Scan2DFigure(scanResult, scanSliceIndex, scanMetric, confidenceSigma, unit);
    }
    if (scanResult.dimensions === 3) {
      return buildChi2Scan3DFigure(scanResult, scanSliceIndex, confidenceSigma, unit);
    }
    return { data: [], layout: {} };
  }, [scanResult, scanSliceIndex, scanMetric, confidenceSigma, unit]);

  const selectedConfidenceThreshold = scanResult?.confidenceThresholds.find(
    (threshold) => threshold.sigma === confidenceSigma
  );
  const selectedConfidenceIntervals = scanResult && scanResult.dimensions === 1
    ? getChi2ScanConfidenceIntervals(scanResult, scanSliceIndex, confidenceSigma)
    : [];
  const genericPageSize = 100;
  const genericPageCount = scanResult
    ? Math.max(1, Math.ceil(scanResult.totalGridPoints / genericPageSize))
    : 1;
  const genericPageIndex = Math.min(genericTablePage, genericPageCount - 1);
  const genericPageStart = genericPageIndex * genericPageSize;
  const genericPageEnd = scanResult
    ? Math.min(genericPageStart + genericPageSize, scanResult.totalGridPoints)
    : 0;
  const genericRows = scanResult && selectedScanSlice && scanResult.dimensions > 3
    ? Array.from({ length: Math.max(0, genericPageEnd - genericPageStart) }, (_, offset) => {
        const gridIndex = genericPageStart + offset;
        let remainder = gridIndex;
        const coordinates = new Array<number>(scanResult.dimensions);
        for (let dimension = scanResult.dimensions - 1; dimension >= 0; dimension--) {
          coordinates[dimension] = remainder % scanResult.gridShape[dimension];
          remainder = Math.floor(remainder / scanResult.gridShape[dimension]);
        }
        return {
          gridIndex,
          parameterValues: scanResult.axes.map((axis, dimension) => axis.values[coordinates[dimension]]),
          optimizedValues: Object.fromEntries(
            Object.entries(selectedScanSlice.optimizedValues ?? {}).map(([name, values]) => [name, values[gridIndex]])
          ),
          chi2: selectedScanSlice.chi2[gridIndex],
          deltaChi2: selectedScanSlice.deltaChi2[gridIndex],
        };
      })
    : [];

  const formatScanCoordinates = (values: Record<string, number> | undefined): string => {
    if (!values) return '—';
    return scanResult?.axes
      .map((axis) => {
        const value = Number(values[axis.name]);
        const displayed = axis.kind === 'time' ? UnitManager.fromSeconds(value, unit) : value;
        const symbol = axis.kind === 'time' ? unitSymbol : axis.unit;
        return `${axis.label} = ${displayed.toPrecision(6)} ${symbol}`;
      })
      .join(' · ') ?? '—';
  };

  const formatMinimumCoordinates = (minimum: Chi2ScanResult['globalMinimum']): string => {
    if (!minimum) return '—';
    const scanned = formatScanCoordinates(minimum.parameterValues);
    const optimized = Object.entries(minimum.optimizedValues ?? {}).map(([name, value]) => {
      const parameter = model.parameters.find((entry) => entry.name === name);
      const displayed = parameter?.kind === 'time' ? UnitManager.fromSeconds(value, unit) : value;
      const symbol = parameter?.kind === 'time' ? unitSymbol : parameter?.unit ?? '';
      return `${parameter?.label ?? name} = ${displayed.toPrecision(6)} ${symbol}`;
    });
    return [scanned, ...optimized].filter(Boolean).join(' · ');
  };

  const formatTimeClean = (val: number): string => {
    if (val === 0) return '0';
    const abs = Math.abs(val);
    if (abs < 1e-5 || abs >= 1e8) {
      return parseFloat(val.toPrecision(6)).toString();
    }
    return parseFloat(val.toPrecision(8)).toString();
  };

  const tableRows = useMemo(() => {
    const res = computeResiduals(
      histogram,
      fitResult.binEval.total,
      viewOptions.residualMode
    );
    return histogram.x.map((xVal, i) => ({
      index: i + 1,
      x: xVal,
      timeSeconds: histogram.xSeconds[i] ?? UnitManager.toSeconds(xVal, unit),
      y: histogram.y[i],
      err: histogram.err[i],
      modelTotal: fitResult.binEval.total[i] ?? 0,
      residual: res[i] ?? 0,
      inRange: histogram.inFitRange[i],
    }));
  }, [histogram, unit, fitResult.binEval.total, viewOptions.residualMode]);

  const { parameterNames, covarianceMatrix, correlationMatrix } = fitResult.statistics;

  return (
    <main className="flex-1 min-w-0 flex flex-col">
      {/* Scientific Tab Strip */}
      <div
        role="tablist"
        aria-label="Analysis views"
        className="flex items-end gap-1 px-0.5 overflow-x-auto"
      >
        {visibleTabs.map((tab) => {
          const isActive = effectiveTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={`px-3.5 py-1.5 text-[12.5px] font-medium rounded-t-[4px] border border-b-0 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-b from-[#336ca6] to-[#26568a] text-white border-[#1f4772]'
                  : 'bg-[#edf2f7] text-slate-700 border-[#bfd0e2] hover:bg-white hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Main Content Stage */}
      <div className="flex-1 min-h-[540px] bg-white border border-[#bfd0e2] rounded-b-[4px] rounded-tr-[4px] shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-2 flex flex-col overflow-hidden">
        {/* DRAIN MODE VIEWS */}
        {mode === 'drain' && effectiveTab === 'fit-plot' && (
          <div className="flex-1 min-h-[520px] w-full">
            <PlotlyChart data={drainFigure.data} layout={drainFigure.layout} />
          </div>
        )}

        {mode === 'drain' && effectiveTab === 'data' && (
          <div className="flex-1 flex flex-col min-h-[520px] overflow-hidden">
            <div className="flex items-center justify-between px-2 py-1.5 bg-slate-50 border-b border-slate-200 text-[12px] text-slate-700">
              <span>
                Experimental Histogram ({tableRows.length} bins · Bin width:{' '}
                <strong className="font-mono-tabular">
                  {histogram.binWidth.toFixed(4)} {unitSymbol}
                </strong>
                )
              </span>
              <span className="font-mono-tabular text-slate-600">{fileName}</span>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse text-[12px]">
                <thead className="sticky top-0 bg-[#eef3f8] border-b border-slate-300 text-slate-700">
                  <tr>
                    <th className="py-1.5 px-2 text-right font-semibold">Bin</th>
                    <th className="py-1.5 px-2 text-right font-semibold">
                      Time [{unitSymbol}]
                    </th>
                    <th className="py-1.5 px-2 text-right font-semibold">Time (s)</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Counts</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Error (√N)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tableRows.map((row) => (
                    <tr key={row.index} className="hover:bg-blue-50/40">
                      <td className="py-1 px-2 text-right font-mono-tabular">{row.index}</td>
                      <td className="py-1 px-2 text-right font-mono-tabular">
                        {formatTimeClean(row.x)}
                      </td>
                      <td className="py-1 px-2 text-right font-mono-tabular">
                        {formatTimeClean(row.timeSeconds)}
                      </td>
                      <td className="py-1 px-2 text-right font-mono-tabular">
                        {row.y.toFixed(1)}
                      </td>
                      <td className="py-1 px-2 text-right font-mono-tabular">
                        {row.err.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* MAP MODE VIEWS */}
        {mode === 'map' && effectiveTab === 'map-3d' && (
          <div className="flex-1 min-h-[520px] w-full">
            <PlotlyChart data={map3DFigure.data} layout={map3DFigure.layout} />
          </div>
        )}

        {mode === 'map' && effectiveTab === 'slice-fit' && (
          <div className="flex-1 min-h-[520px] flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-[3px] text-[12px]">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-700">Slice:</span>
                <strong className="font-mono-tabular text-slate-900">
                  {selectedSlice?.label ?? '—'}
                </strong>
                <span className="text-slate-500">
                  (χ² / ν = {selectedSlice?.fitResult.statistics.reducedChi2.toFixed(2) ?? '—'})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={mapOptions.selectedSliceIndex <= 0}
                  onClick={() =>
                    onSelectSlice(Math.max(0, mapOptions.selectedSliceIndex - 1))
                  }
                  className="px-2 py-0.5 text-[11.5px] bg-white border border-slate-300 rounded-[2px] disabled:opacity-40 cursor-pointer hover:bg-slate-100"
                >
                  Prev
                </button>
                <span className="font-mono-tabular text-[11.5px] text-slate-700">
                  {mapOptions.selectedSliceIndex + 1} / {mapResult.slices.length}
                </span>
                <button
                  type="button"
                  disabled={mapOptions.selectedSliceIndex >= mapResult.slices.length - 1}
                  onClick={() =>
                    onSelectSlice(
                      Math.min(
                        mapResult.slices.length - 1,
                        mapOptions.selectedSliceIndex + 1
                      )
                    )
                  }
                  className="px-2 py-0.5 text-[11.5px] bg-white border border-slate-300 rounded-[2px] disabled:opacity-40 cursor-pointer hover:bg-slate-100"
                >
                  Next
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-[470px] w-full">
              <PlotlyChart data={sliceFitFigure.data} layout={sliceFitFigure.layout} />
            </div>
          </div>
        )}

        {mode === 'map' && effectiveTab === 'parameter-map' && (
          <div className="flex-1 min-h-[520px] w-full">
            <PlotlyChart
              data={parameterMapFigure.data}
              layout={parameterMapFigure.layout}
            />
          </div>
        )}

        {mode === 'map' && effectiveTab === 'chi2-scan' && (
          <div className="flex-1 min-h-[520px] flex flex-col gap-2 overflow-auto">
            {!scanResult ? (
              <div className="flex-1 min-h-[500px] flex flex-col items-center justify-center gap-2 text-center text-slate-600">
                <strong className="text-[15px] text-slate-800">No χ² scan results yet</strong>
                <span className="text-[12px]">Select scan parameters and run the Map scan to populate this view.</span>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-[3px] text-[12px]">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <label className="inline-flex items-center gap-1.5">
                      <span className="font-medium text-slate-700">Map slice</span>
                      <select
                        value={scanSliceIndex}
                        onChange={(event) => onSelectSlice(Number(event.target.value))}
                        className="px-1.5 py-0.5 bg-white border border-slate-300 rounded-[2px] text-[11.5px]"
                      >
                        {scanResult.slices.map((slice, index) => (
                          <option key={slice.sliceId} value={index}>{slice.label}</option>
                        ))}
                      </select>
                    </label>
                    {scanResult.dimensions < 3 && (
                      <label className="inline-flex items-center gap-1.5">
                        <span className="font-medium text-slate-700">Plot</span>
                        <select
                          value={scanMetric}
                          onChange={(event) => setScanMetric(event.target.value as Chi2ScanMetric)}
                          className="px-1.5 py-0.5 bg-white border border-slate-300 rounded-[2px] text-[11.5px]"
                        >
                          <option value="chi2">χ²</option>
                          <option value="deltaChi2">Δχ²</option>
                        </select>
                      </label>
                    )}
                    {scanResult.dimensions <= 3 && (
                      <label className="inline-flex items-center gap-1.5">
                        <span className="font-medium text-slate-700">Confidence</span>
                        <select
                          value={confidenceSigma}
                          onChange={(event) => setConfidenceSigma(Number(event.target.value) as 1 | 2 | 3)}
                          className="px-1.5 py-0.5 bg-white border border-slate-300 rounded-[2px] text-[11.5px]"
                        >
                          <option value={1}>1σ</option>
                          <option value={2}>2σ</option>
                          <option value={3}>3σ</option>
                        </select>
                      </label>
                    )}
                    <span className="text-slate-600">
                      {scanResult.dimensions}D {scanResult.mode === 'profile' ? 'profile scan' : 'fixed scan'} · {scanResult.completedEvaluations.toLocaleString()} / {scanResult.totalEvaluations.toLocaleString()} evaluations · {scanResult.status}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onClearScan}
                    className="px-2 py-0.5 text-[11.5px] bg-white border border-slate-300 rounded-[2px] cursor-pointer hover:bg-slate-100"
                  >
                    Clear results
                  </button>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-2 gap-x-4 gap-y-1 px-2 py-1.5 border border-slate-200 rounded-[3px] text-[11.5px] text-slate-700">
                  <span>Selected slice: <strong className="text-slate-900">{selectedScanSlice?.label ?? '—'}</strong></span>
                  <span>Global minimum χ²: <strong className="font-mono-tabular text-slate-900">{scanResult.globalMinimum?.chi2.toPrecision(7) ?? '—'}</strong></span>
                  <span>Global minimum slice: <strong className="text-slate-900">{scanResult.globalMinimum?.sliceId ?? '—'}</strong></span>
                  <span>Confidence level: <strong className="text-slate-900">{scanResult.dimensions <= 3 ? `${confidenceSigma}σ (Δχ² = ${selectedConfidenceThreshold?.deltaChi2 ?? '—'})` : 'Not defined for scans above 3D'}</strong></span>
                  <span className="xl:col-span-2">Global minimum coordinates: <strong className="font-mono-tabular text-slate-900">{formatMinimumCoordinates(scanResult.globalMinimum)}</strong></span>
                  {scanResult.dimensions === 1 && (
                    <span className="xl:col-span-2">
                      Selected-slice confidence interval(s):{' '}
                      <strong className="font-mono-tabular text-slate-900">
                        {selectedConfidenceIntervals.length === 0
                          ? 'none at this level'
                          : selectedConfidenceIntervals.map((interval) => {
                              const axis = scanResult.axes[0];
                              const convert = (value: number) => axis.kind === 'time'
                                ? UnitManager.fromSeconds(value, unit)
                                : value;
                              const symbol = axis.kind === 'time' ? unitSymbol : axis.unit;
                              return `[${convert(interval.min).toPrecision(5)}, ${convert(interval.max).toPrecision(5)}] ${symbol}`;
                            }).join(' · ')}
                      </strong>
                    </span>
                  )}
                </div>

                {scanResult.dimensions <= 3 ? (
                  <div className="flex-1 min-h-[420px] w-full">
                    {scanResult.dimensions === 3 && scanResult.gridShape.some((count) => count < 2) && (
                      <p className="px-2 py-1 text-[11px] text-slate-600">
                        At least one scan axis has a single grid point, so this view shows sampled Δχ² points instead of confidence isosurfaces.
                      </p>
                    )}
                    <PlotlyChart data={scanFigure.data} layout={scanFigure.layout} />
                  </div>
                ) : (
                  <div className="flex-1 min-h-[420px] flex flex-col border border-slate-200 rounded-[3px] overflow-hidden">
                    <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-slate-50 border-b border-slate-200 text-[11.5px] text-slate-700">
                      <span>{scanResult.dimensions}D grid values for {selectedScanSlice?.label ?? 'selected slice'}; confidence contours are defined for up to 3D.</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={genericPageIndex === 0}
                          onClick={() => setGenericTablePage(Math.max(0, genericPageIndex - 1))}
                          className="px-2 py-0.5 bg-white border border-slate-300 rounded-[2px] disabled:opacity-40"
                        >Previous</button>
                        <span className="font-mono-tabular">{genericPageStart + 1}–{genericPageEnd} / {scanResult.totalGridPoints}</span>
                        <button
                          type="button"
                          disabled={genericPageEnd >= scanResult.totalGridPoints}
                          onClick={() => setGenericTablePage(genericPageIndex + 1)}
                          className="px-2 py-0.5 bg-white border border-slate-300 rounded-[2px] disabled:opacity-40"
                        >Next</button>
                      </div>
                    </div>
                    <div className="flex-1 overflow-auto">
                      <table className="w-full min-w-max border-collapse text-[11.5px]">
                        <thead className="sticky top-0 bg-[#eef3f8] border-b border-slate-300 text-slate-700">
                          <tr>
                            <th className="py-1.5 px-2 text-right">Grid point</th>
                            {scanResult.axes.map((axis) => (
                              <th key={axis.name} className="py-1.5 px-2 text-right">{axis.label} [{axis.kind === 'time' ? unitSymbol : axis.unit}]</th>
                            ))}
                            {Object.keys(selectedScanSlice?.optimizedValues ?? {}).map((name) => {
                              const parameter = model.parameters.find((entry) => entry.name === name);
                              const symbol = parameter?.kind === 'time' ? unitSymbol : parameter?.unit ?? '';
                              return <th key={name} className="py-1.5 px-2 text-right">{parameter?.label ?? name}{symbol ? ` [${symbol}]` : ''}</th>;
                            })}
                            <th className="py-1.5 px-2 text-right">χ²</th>
                            <th className="py-1.5 px-2 text-right">Δχ²</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {genericRows.map((row) => (
                            <tr key={row.gridIndex} className="hover:bg-blue-50/40">
                              <td className="py-1 px-2 text-right font-mono-tabular">{row.gridIndex + 1}</td>
                              {row.parameterValues.map((value, dimension) => {
                                const axis = scanResult.axes[dimension];
                                const displayed = axis.kind === 'time' ? UnitManager.fromSeconds(value, unit) : value;
                                return <td key={axis.name} className="py-1 px-2 text-right font-mono-tabular">{displayed.toPrecision(6)}</td>;
                              })}
                              {Object.keys(selectedScanSlice?.optimizedValues ?? {}).map((name) => {
                                const parameter = model.parameters.find((entry) => entry.name === name);
                                const value = row.optimizedValues[name];
                                const displayed = parameter?.kind === 'time' ? UnitManager.fromSeconds(value, unit) : value;
                                return <td key={name} className="py-1 px-2 text-right font-mono-tabular">{Number.isFinite(value) ? displayed.toPrecision(6) : '—'}</td>;
                              })}
                              <td className="py-1 px-2 text-right font-mono-tabular">{Number.isFinite(row.chi2) ? row.chi2.toPrecision(7) : '—'}</td>
                              <td className="py-1 px-2 text-right font-mono-tabular">{Number.isFinite(row.deltaChi2) ? row.deltaChi2.toPrecision(7) : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {mode === 'map' && effectiveTab === 'data' && (
          <div className="flex-1 flex flex-col min-h-[520px] overflow-hidden">
            <div className="flex items-center justify-between px-2 py-1.5 bg-slate-50 border-b border-slate-200 text-[12px] text-slate-700">
              <span>
                Multi-Histogram Batch Table ({mapResult.slices.length} spectra · Scan axis:{' '}
                <strong>{mapDataset.scanAxisLabel}</strong>)
              </span>
              <span className="text-[11.5px] text-slate-500">
                Click any row to inspect slice
              </span>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse text-[12px]">
                <thead className="sticky top-0 bg-[#eef3f8] border-b border-slate-300 text-slate-700">
                  <tr>
                    <th className="py-1.5 px-2 text-right font-semibold">#</th>
                    <th className="py-1.5 px-2 text-left font-semibold">Slice</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Scan Value</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Bins</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Total Counts</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Peak Counts</th>
                    <th className="py-1.5 px-2 text-right font-semibold">χ² / ν</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mapResult.slices.map((slice, idx) => {
                    const isSelected = idx === mapOptions.selectedSliceIndex;
                    return (
                      <tr
                        key={slice.sliceId}
                        onClick={() => {
                          onSelectSlice(idx);
                          onTabChange('slice-fit');
                        }}
                        className={`cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50 font-medium text-slate-900'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-1.5 px-2 text-right font-mono-tabular">{idx + 1}</td>
                        <td className="py-1.5 px-2 text-left">{slice.label}</td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {slice.scanValue}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {slice.rebinned.x.length}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {slice.totalCounts.toLocaleString(undefined, {
                            maximumFractionDigits: 0,
                          })}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {slice.peakCounts.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono-tabular">
                          {slice.fitResult.statistics.reducedChi2.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SINGLE MODE VIEWS (all existing functionality preserved) */}
        {mode === 'single' && effectiveTab === 'fit-plot' && (
          <div className="flex-1 min-h-[520px] w-full">
            <PlotlyChart data={mainFigure.data} layout={mainFigure.layout} />
          </div>
        )}

        {mode === 'single' && effectiveTab === 'components' && (
          <div className="flex-1 min-h-[520px] flex flex-col gap-2">
            <div className="flex-1 min-h-[440px]">
              <PlotlyChart
                data={componentsFigure.data}
                layout={componentsFigure.layout}
              />
            </div>
            <div className="border-t border-slate-200 pt-2 px-2 flex flex-wrap items-center gap-6 text-[12px] text-slate-700">
              <span>
                Model: <strong className="text-slate-900">{model.displayName}</strong>
              </span>
              {model.components.map((comp) => {
                const vals = fitResult.curveEval.components[comp.id] ?? [];
                const peak = vals.length > 0 ? Math.max(...vals) : 0;
                return (
                  <span key={comp.id} className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block w-3 h-0.5"
                      style={{ backgroundColor: comp.color }}
                    />
                    <span>{comp.label} peak:</span>
                    <strong className="font-mono-tabular text-slate-900">
                      {peak.toFixed(1)}
                    </strong>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {mode === 'single' && effectiveTab === 'data' && (
          <div className="flex-1 flex flex-col min-h-[520px] overflow-hidden">
            <div className="flex items-center justify-between px-2 py-1.5 bg-slate-50 border-b border-slate-200 text-[12px] text-slate-700">
              <span>
                Rebinned Histogram Table ({tableRows.length} bins · Bin width:{' '}
                <strong className="font-mono-tabular">
                  {histogram.binWidth.toFixed(4)} {unitSymbol}
                </strong>
                )
              </span>
              <span className="font-mono-tabular text-slate-600">
                In fit range: {tableRows.filter((r) => r.inRange).length} bins
              </span>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse text-[12px]">
                <thead className="sticky top-0 bg-[#eef3f8] border-b border-slate-300 text-slate-700">
                  <tr>
                    <th className="py-1.5 px-2 text-right font-semibold">Bin</th>
                    <th className="py-1.5 px-2 text-right font-semibold">
                      Time [{unitSymbol}]
                    </th>
                    <th className="py-1.5 px-2 text-right font-semibold">Time (s)</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Counts</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Error (√N)</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Model</th>
                    <th className="py-1.5 px-2 text-right font-semibold">Residual</th>
                    <th className="py-1.5 px-2 text-center font-semibold">Fit Range</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tableRows.map((row) => (
                    <tr
                      key={row.index}
                      className={
                        row.inRange ? 'hover:bg-blue-50/40' : 'bg-slate-50/70 text-slate-400'
                      }
                    >
                      <td className="py-1 px-2 text-right font-mono-tabular">{row.index}</td>
                      <td className="py-1 px-2 text-right font-mono-tabular">
                        {formatTimeClean(row.x)}
                      </td>
                      <td className="py-1 px-2 text-right font-mono-tabular">
                        {formatTimeClean(row.timeSeconds)}
                      </td>
                      <td className="py-1 px-2 text-right font-mono-tabular">
                        {row.y.toFixed(1)}
                      </td>
                      <td className="py-1 px-2 text-right font-mono-tabular">
                        {row.err.toFixed(2)}
                      </td>
                      <td className="py-1 px-2 text-right font-mono-tabular">
                        {row.modelTotal.toFixed(2)}
                      </td>
                      <td className="py-1 px-2 text-right font-mono-tabular">
                        {row.residual.toFixed(3)}
                      </td>
                      <td className="py-1 px-2 text-center">
                        {row.inRange ? 'Included' : 'Excluded'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {mode === 'single' && effectiveTab === 'residuals' && (
          <div className="flex-1 min-h-[520px] w-full">
            <PlotlyChart data={residualsFigure.data} layout={residualsFigure.layout} />
          </div>
        )}

        {mode === 'single' &&
          (effectiveTab === 'covariance' || effectiveTab === 'correlation') && (
            <div className="flex-1 min-h-[520px] flex flex-col gap-3 overflow-auto p-1">
              {parameterNames.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-[13px] text-slate-600">
                  All parameters are currently fixed. Release at least one parameter in the left panel to compute the{' '}
                  {effectiveTab} matrix.
                </div>
              ) : (
                <>
                  <div className="h-[340px] w-full">
                    <PlotlyChart
                      data={
                        effectiveTab === 'covariance'
                          ? covarianceFigure.data
                          : correlationFigure.data
                      }
                      layout={
                        effectiveTab === 'covariance'
                          ? covarianceFigure.layout
                          : correlationFigure.layout
                      }
                    />
                  </div>

                  <div className="border-t border-slate-200 pt-2 overflow-x-auto">
                    <h3 className="text-[12px] font-semibold text-slate-700 mb-1.5 px-1">
                      {effectiveTab === 'covariance'
                        ? 'Numeric Covariance Matrix (JᵀWJ)⁻¹'
                        : 'Numeric Correlation Matrix'}
                    </h3>
                    <table className="w-full border-collapse text-[11.5px] font-mono-tabular">
                      <thead>
                        <tr className="bg-[#eef3f8] border-b border-slate-300 text-slate-700">
                          <th className="py-1 px-2 text-left">Parameter</th>
                          {parameterNames.map((colName) => (
                            <th key={colName} className="py-1 px-2 text-right">
                              {colName}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {(effectiveTab === 'covariance'
                          ? covarianceMatrix
                          : correlationMatrix
                        ).map((row, rIdx) => (
                          <tr key={parameterNames[rIdx]} className="hover:bg-slate-50">
                            <td className="py-1 px-2 font-semibold text-slate-800">
                              {parameterNames[rIdx]}
                            </td>
                            {row.map((val, cIdx) => (
                              <td key={cIdx} className="py-1 px-2 text-right text-slate-700">
                                {effectiveTab === 'correlation'
                                  ? val.toFixed(4)
                                  : val.toExponential(3)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
      </div>
    </main>
  );
};
