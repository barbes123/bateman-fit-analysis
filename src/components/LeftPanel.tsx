import React, { useEffect, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import {
  AnalysisMode,
  HistogramDataset,
  ParameterState,
  PhysicsModelDefinition,
  RebinnedHistogram,
  TimeUnitId,
} from '../types/analysis';
import { UnitManager } from '../modules/UnitManager';
import { MAX_SCAN_PARAMETERS } from '../modules/ParameterManager';
import { PanelSection } from './PanelSection';

interface LeftPanelProps {
  mode: AnalysisMode;
  dataset: HistogramDataset;
  rebinned: RebinnedHistogram;
  rebinFactor: number;
  onRebinChange: (factor: number) => void;
  unit: TimeUnitId;
  onUnitChange: (unit: TimeUnitId) => void;
  binWidthValue: number;
  binWidthUnit: TimeUnitId;
  onBinWidthChange: (val: number, unit: TimeUnitId) => void;
  useFitRange: boolean;
  onToggleFitRange: (enabled: boolean) => void;
  /** Fit range bounds stored in canonical seconds */
  fitMinSeconds: number;
  fitMaxSeconds: number;
  onFitRangeSecondsChange: (minSec: number, maxSec: number) => void;
  models: PhysicsModelDefinition[];
  selectedModel: PhysicsModelDefinition;
  onModelChange: (modelId: string) => void;
  /** Parameters stored with canonical seconds for time-kind parameters */
  parameters: ParameterState[];
  onParameterChange: (name: string, patch: Partial<ParameterState>) => void;
  onLoadDataClick: () => void;
  dataError: string | null;
}

interface NumericCellInputProps {
  value: number;
  onCommit: (val: number) => void | boolean;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

const NumericCellInput: React.FC<NumericCellInputProps> = ({
  value,
  onCommit,
  ariaLabel,
  disabled = false,
  className = '',
}) => {
  const formatDisplay = (v: number): string => {
    if (v === 0) return '0.0';
    if (Math.abs(v) >= 1e5 || (Math.abs(v) > 0 && Math.abs(v) < 1e-3)) {
      return v.toExponential(2).replace('+', '');
    }
    if (Number.isInteger(v)) return v.toFixed(1);
    return Number(v.toPrecision(5)).toString();
  };

  const [draft, setDraft] = useState<string>(formatDisplay(value));

  useEffect(() => {
    setDraft(formatDisplay(value));
  }, [value]);

  const commit = () => {
    const parsed = Number(draft);
    if (Number.isFinite(parsed)) {
      const accepted = onCommit(parsed);
      setDraft(formatDisplay(accepted === false ? value : parsed));
    } else {
      setDraft(formatDisplay(value));
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      disabled={disabled}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={`w-full px-1.5 py-0.5 text-[11.5px] text-right font-mono-tabular bg-white disabled:bg-slate-100 border border-slate-300 rounded-[2px] focus:outline-none focus:border-[#2b6096] ${className}`}
    />
  );
};

export const LeftPanel: React.FC<LeftPanelProps> = ({
  mode,
  dataset,
  rebinned,
  rebinFactor,
  onRebinChange,
  unit,
  onUnitChange,
  binWidthValue,
  binWidthUnit,
  onBinWidthChange,
  useFitRange,
  onToggleFitRange,
  fitMinSeconds,
  fitMaxSeconds,
  onFitRangeSecondsChange,
  models,
  selectedModel,
  onModelChange,
  parameters,
  onParameterChange,
  onLoadDataClick,
  dataError,
}) => {
  const unitSymbol = UnitManager.getSymbol(unit);
  const activeRawDataset = dataset;
  const baseBinDisplay = UnitManager.fromSeconds(activeRawDataset.baseBinWidth, unit);
  const units = UnitManager.getUnits();
  const selectedScanParameters = parameters.filter((parameter) => parameter.scan);

  const fitMinDisplay = UnitManager.fromSeconds(fitMinSeconds, unit);
  const fitMaxDisplay = UnitManager.fromSeconds(fitMaxSeconds, unit);

  const [binWidthDraft, setBinWidthDraft] = useState<string>(() =>
    String(binWidthValue)
  );
  const [binWidthError, setBinWidthError] = useState<string | null>(null);

  useEffect(() => {
    setBinWidthDraft(String(binWidthValue));
    setBinWidthError(null);
  }, [binWidthValue]);

  const handleBinWidthValueChange = (raw: string) => {
    setBinWidthDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      setBinWidthError('Bin width must be a positive number.');
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setBinWidthError('Bin width must be a positive number (> 0).');
      return;
    }
    setBinWidthError(null);
    onBinWidthChange(parsed, binWidthUnit);
  };

  const handleBinWidthBlur = () => {
    const parsed = Number(binWidthDraft.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setBinWidthDraft(String(binWidthValue));
      setBinWidthError(null);
    } else {
      setBinWidthDraft(String(parsed));
      setBinWidthError(null);
    }
  };

  return (
    // <aside className="w-full lg:w-[308px] xl:w-[320px] shrink-0 flex flex-col gap-2.5">
    <aside className="w-full lg:w-[360px] xl:w-[380px] shrink-0 flex flex-col gap-2.5">
      {/* 1. Data & Histogram */}
      <PanelSection title="Data & Histogram">
        <div className="flex flex-col gap-2 text-[12px]">
          <div className="flex items-center gap-1.5">
            <label htmlFor="data-file-input" className="text-slate-700 shrink-0 w-[56px]">
              Data file:
            </label>
            <input
              id="data-file-input"
              type="text"
              readOnly
              value={dataset.fileName}
              className="flex-1 min-w-0 px-2 py-1 text-[12px] bg-slate-50 border border-slate-300 rounded-[3px] text-slate-800 truncate"
            />
            <button
              type="button"
              onClick={onLoadDataClick}
              title={
                'Browse one ASCII experimental histogram file'
              }
              className="p-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-[3px] text-slate-700 transition-colors cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {dataError && (
            <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-1">
              {dataError}
            </p>
          )}

          <div className="flex items-center justify-between text-[12px] text-slate-700 py-0.5 border-b border-slate-100">
            <span>
              Points:{' '}
              <strong className="font-mono-tabular font-semibold text-slate-900">
                {activeRawDataset.totalPoints}
              </strong>
            </span>
            <span>
              Bin width:{' '}
              <strong className="font-mono-tabular font-semibold text-slate-900">
                {UnitManager.formatCompact(baseBinDisplay, 3)} {unitSymbol}
              </strong>
            </span>
          </div>


          <div className="flex items-center gap-2">
            <label htmlFor="rebin-factor-input" className="text-slate-700 shrink-0">
              Rebin factor:
            </label>
            <input
              id="rebin-factor-input"
              type="number"
              min={1}
              max={Math.max(1, Math.floor(activeRawDataset.totalPoints / 2))}
              step={1}
              value={rebinFactor}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                if (!Number.isNaN(val) && val >= 1) onRebinChange(val);
              }}
              className="w-16 px-2 py-0.5 text-[12px] font-mono-tabular bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
            />
            <span className="text-[11.5px] text-slate-600 font-mono-tabular truncate">
              (new bin: {UnitManager.formatCompact(rebinned.binWidth, 3)} {unitSymbol})
            </span>
          </div>

          {(rebinned.droppedTrailingBins > 0 || rebinned.hasPartialTrailingBin) && (
            <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-[3px] px-2 py-1">
              {rebinned.droppedTrailingBins > 0
                ? `${rebinned.x.length} rebinned bins (${rebinned.droppedTrailingBins} trailing raw bin${rebinned.droppedTrailingBins > 1 ? 's' : ''} dropped).`
                : `${rebinned.x.length} rebinned bins (final bin combines partial trailing group).`}
            </div>
          )}

          <div className="flex items-center gap-2">
            <label htmlFor="xaxis-unit-select" className="text-slate-700 shrink-0">
              X-axis units:
            </label>
            <select
              id="xaxis-unit-select"
              value={unit}
              onChange={(e) => onUnitChange(e.target.value as TimeUnitId)}
              className="flex-1 px-2 py-1 text-[12px] bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="ui-bin-width-input" className="text-slate-700 shrink-0">
              Bin width:
            </label>
            <input
              id="ui-bin-width-input"
              type="number"
              step="any"
              min="0"
              inputMode="decimal"
              value={binWidthDraft}
              onChange={(e) => handleBinWidthValueChange(e.target.value)}
              onBlur={handleBinWidthBlur}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleBinWidthBlur();
                  (e.target as HTMLInputElement).blur();
                }
              }}
              className={`w-20 px-2 py-0.5 text-[12px] font-mono-tabular bg-white border rounded-[3px] focus:outline-none ${
                binWidthError
                  ? 'border-rose-500 focus:border-rose-600'
                  : 'border-slate-300 focus:border-[#2b6096]'
              }`}
            />
            <select
              aria-label="Bin width unit"
              value={binWidthUnit}
              onChange={(e) =>
                onBinWidthChange(binWidthValue, e.target.value as TimeUnitId)
              }
              className="flex-1 px-2 py-0.5 text-[12px] bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
            >
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>
          {binWidthError ? (
            <p className="text-[11px] text-rose-600">{binWidthError}</p>
          ) : (
            <p className="text-[11px] text-slate-500 leading-snug">
              {!activeRawDataset.hasExplicitTime
                ? `Single-column counts: ${activeRawDataset.totalPoints} bins · total ${UnitManager.formatCompact(UnitManager.fromSeconds(activeRawDataset.xMax - activeRawDataset.xMin, unit), 4)} ${unitSymbol}`
                  : 'Used for single-column count files.'}
            </p>
          )}
        </div>
      </PanelSection>

      {/* Drain mode notice: no fitting controls */}
      {mode === 'drain' && (
        <PanelSection title="Drain Mode">
          <p className="text-[12px] text-slate-700 leading-relaxed">
            Displaying experimental histogram only. No fitting or theoretical model evaluation is performed in Drain mode. Switch to{' '}
            <strong>Single</strong> or <strong>Map</strong> in the top bar to enable model fitting.
          </p>
        </PanelSection>
      )}

      {/* 2. Fit Range (Available in Single and Map modes) */}
      {mode !== 'drain' && (
        <PanelSection title="Fit Range">
          <div className="flex flex-col gap-2 text-[12px]">
            <label className="inline-flex items-center gap-2 text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useFitRange}
                onChange={(e) => onToggleFitRange(e.target.checked)}
                className="w-3.5 h-3.5 accent-[#2b6096] rounded-[2px]"
              />
              <span className="font-medium">Use fit range</span>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1.5">
                <label htmlFor="fit-xmin" className="text-slate-700 shrink-0">
                  Xmin:
                </label>
                <div className="relative flex-1">
                  <NumericCellInput
                    value={fitMinDisplay}
                    disabled={!useFitRange}
                    ariaLabel={`Fit minimum X in ${unitSymbol}`}
                    className="pl-2 pr-7 py-0.5 text-[12px] rounded-[3px]"
                    onCommit={(displayVal) => {
                      const nextMinSec = UnitManager.toSeconds(displayVal, unit);
                      onFitRangeSecondsChange(nextMinSec, fitMaxSeconds);
                    }}
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-500 pointer-events-none">
                    {unitSymbol}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <label htmlFor="fit-xmax" className="text-slate-700 shrink-0">
                  Xmax:
                </label>
                <div className="relative flex-1">
                  <NumericCellInput
                    value={fitMaxDisplay}
                    disabled={!useFitRange}
                    ariaLabel={`Fit maximum X in ${unitSymbol}`}
                    className="pl-2 pr-7 py-0.5 text-[12px] rounded-[3px]"
                    onCommit={(displayVal) => {
                      const nextMaxSec = UnitManager.toSeconds(displayVal, unit);
                      onFitRangeSecondsChange(fitMinSeconds, nextMaxSec);
                    }}
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-slate-500 pointer-events-none">
                    {unitSymbol}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </PanelSection>
      )}

      {/* 3. Model (Available in Single and Map modes) */}
      {mode !== 'drain' && (
        <PanelSection title="Model">
          <div className="flex flex-col gap-2 text-[12px]">
            <div className="flex items-center gap-2">
              <label htmlFor="model-select" className="text-slate-700 shrink-0">
                Model:
              </label>
              <select
                id="model-select"
                value={selectedModel.id}
                onChange={(e) => onModelChange(e.target.value)}
                className="flex-1 px-2 py-1 text-[12px] font-medium bg-white border border-slate-300 rounded-[3px] focus:outline-none focus:border-[#2b6096]"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-[#e8eff7] border border-[#c6d6e8] rounded-[3px] px-2.5 py-2 text-[11.5px] text-[#1e3a5f] leading-relaxed">
              {selectedModel.description}
            </div>
          </div>
        </PanelSection>
      )}

      {/* 4. Parameters (Available in Single and Map modes) */}
      {mode !== 'drain' && (
        <PanelSection title="Parameters" bodyClassName="p-2">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11.5px]">
              <thead>
                <tr className="bg-[#eef3f8] text-slate-700 border-b border-slate-300">
                  <th className="py-1 px-1 text-center font-semibold w-8">Bound</th>
                  {mode === 'map' && (
                    <>
                      <th className="py-1 px-1 text-center font-semibold">χ²</th>
                      <th className="py-1 px-1 text-right font-semibold w-[62px]">Step</th>
                    </>
                  )}
                  {mode === 'single' && (
                    <>
                      <th aria-hidden="true" className="py-1 px-1 text-center font-semibold">
                        <span className="invisible">χ²</span>
                      </th>
                      <th aria-hidden="true" className="py-1 px-1 text-right font-semibold w-[62px]">
                        <span className="invisible">Step</span>
                      </th>
                    </>
                  )}
                  <th className="py-1 px-1.5 text-left font-semibold">Parameter</th>
                  <th className="py-1 px-1 text-right font-semibold w-[62px]">Value</th>
                  <th className="py-1 px-1 text-right font-semibold w-[56px]">Min</th>
                  <th className="py-1 px-1 text-right font-semibold w-[56px]">Max</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {parameters.map((param) => {
                  const isTime = param.kind === 'time';
                  const displayLabel = UnitManager.formatParameterLabel(
                    param.label,
                    param.kind,
                    unit
                  );
                  const displayVal = isTime
                    ? UnitManager.fromSeconds(param.value, unit)
                    : param.value;
                  const displayMin = isTime
                    ? UnitManager.fromSeconds(param.min, unit)
                    : param.min;
                  const displayMax = isTime
                    ? UnitManager.fromSeconds(param.max, unit)
                    : param.max;
                  const displayScanStep = isTime
                    ? UnitManager.fromSeconds(param.scanStep, unit)
                    : param.scanStep;

                  return (
                    <tr key={param.name} className="hover:bg-slate-50">
                      <td className="py-1 px-1 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Fit ${displayLabel}`}
                          checked={param.fit}
                          onChange={(e) =>
                            onParameterChange(param.name, { fit: e.target.checked })
                          }
                          className="w-3.5 h-3.5 accent-[#2b6096] align-middle cursor-pointer"
                        />
                      </td>
                      {mode === 'single' && (
                        <>
                          <td aria-hidden="true" className="py-1 px-1 text-center">
                            <span className="invisible inline-block w-3.5 h-3.5" />
                          </td>
                          <td aria-hidden="true" className="py-0.5 px-0.5">
                            <input
                              type="text"
                              value={displayScanStep}
                              readOnly
                              tabIndex={-1}
                              className="invisible w-full px-1.5 py-0.5 text-[11.5px] text-right font-mono-tabular bg-white border border-slate-300 rounded-[2px]"
                            />
                          </td>
                        </>
                      )}
                      {mode === 'map' && (
                        <>
                          <td className="py-1 px-1 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Include ${displayLabel} in Chi2 scan`}
                              checked={param.scan}
                              disabled={
                                !param.scan && selectedScanParameters.length >= MAX_SCAN_PARAMETERS
                              }
                              onChange={(e) =>
                                onParameterChange(param.name, { scan: e.target.checked })
                              }
                              className="w-3.5 h-3.5 accent-[#2b6096] align-middle cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                            />
                          </td>
                          <td className="py-0.5 px-0.5">
                            <NumericCellInput
                              value={displayScanStep}
                              ariaLabel={`${displayLabel} Chi2 scan step`}
                              onCommit={(val) => {
                                if (val <= 0) return false;
                                onParameterChange(param.name, {
                                  scanStep: isTime ? UnitManager.toSeconds(val, unit) : val,
                                });
                              }}
                            />
                          </td>
                        </>
                      )}
                      <td className="py-1 px-1.5 text-slate-800 font-medium whitespace-nowrap">
                        {displayLabel}
                      </td>
                      <td className="py-0.5 px-0.5">
                        <NumericCellInput
                          value={displayVal}
                          ariaLabel={`${displayLabel} value`}
                          onCommit={(val) =>
                            onParameterChange(param.name, {
                              value: isTime ? UnitManager.toSeconds(val, unit) : val,
                            })
                          }
                        />
                      </td>
                      <td className="py-0.5 px-0.5">
                        <NumericCellInput
                          value={displayMin}
                          ariaLabel={`${displayLabel} minimum bound`}
                          onCommit={(val) =>
                            onParameterChange(param.name, {
                              min: isTime ? UnitManager.toSeconds(val, unit) : val,
                            })
                          }
                        />
                      </td>
                      <td className="py-0.5 px-0.5">
                        <NumericCellInput
                          value={displayMax}
                          ariaLabel={`${displayLabel} maximum bound`}
                          onCommit={(val) =>
                            onParameterChange(param.name, {
                              max: isTime ? UnitManager.toSeconds(val, unit) : val,
                            })
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </PanelSection>
      )}
      {mode === 'map' && (
        <PanelSection title={`Scan Setup (${selectedScanParameters.length}/${MAX_SCAN_PARAMETERS})`} bodyClassName="p-2">
          {selectedScanParameters.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-200">
                    <th className="py-1 px-1 text-left font-medium">Parameter</th>
                    <th className="py-1 px-1 text-right font-medium">Value</th>
                    <th className="py-1 px-1 text-right font-medium">Min</th>
                    <th className="py-1 px-1 text-right font-medium">Max</th>
                    <th className="py-1 px-1 text-left font-medium">Unit</th>
                    <th className="py-1 px-1 text-right font-medium">Step</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {selectedScanParameters.map((parameter) => {
                    const isTime = parameter.kind === 'time';
                    const display = (value: number) =>
                      isTime ? UnitManager.fromSeconds(value, unit) : value;
                    return (
                      <tr key={parameter.name} className="text-slate-700">
                        <td className="py-1 px-1 font-medium">{parameter.name}</td>
                        <td className="py-1 px-1 text-right font-mono-tabular">
                          {display(parameter.value).toPrecision(4)}
                        </td>
                        <td className="py-1 px-1 text-right font-mono-tabular">
                          {display(parameter.min).toPrecision(4)}
                        </td>
                        <td className="py-1 px-1 text-right font-mono-tabular">
                          {display(parameter.max).toPrecision(4)}
                        </td>
                        <td className="py-1 px-1">{isTime ? unitSymbol : parameter.unit}</td>
                        <td className="py-1 px-1 text-right font-mono-tabular">
                          {display(parameter.scanStep).toPrecision(4)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[11.5px] text-slate-500">
              Select parameters with Chi2-Scan to add them to the scan setup.
            </p>
          )}
        </PanelSection>
      )}
    </aside>
  );
};
