import React, { useMemo } from 'react';
import {
  AnalysisMode,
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
import { computeResiduals, PlotManager } from '../modules/PlotManager';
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
}) => {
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
