import React, { useEffect, useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import {
  ExportDataTarget,
  ExportFormat,
  IncompleteBinPolicy,
  PlotVisibilityOptions,
} from '../types/analysis';
import { EXPORT_TARGETS, ExportContext, ExportManager } from '../modules/ExportManager';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  viewOptions: PlotVisibilityOptions;
  onUpdateViewOptions: (patch: Partial<PlotVisibilityOptions>) => void;
  uncertaintyFloor: number;
  onChangeUncertaintyFloor: (floor: number) => void;
  incompleteBinPolicy: IncompleteBinPolicy;
  onChangeIncompleteBinPolicy: (policy: IncompleteBinPolicy) => void;
  onResetDummyData: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  viewOptions,
  onUpdateViewOptions,
  uncertaintyFloor,
  onChangeUncertaintyFloor,
  incompleteBinPolicy,
  onChangeIncompleteBinPolicy,
  onResetDummyData,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#bfd0e2] rounded-[4px] shadow-lg w-full max-w-md overflow-hidden">
        <div className="bg-gradient-to-b from-[#336ca6] to-[#26568a] text-white px-3 py-2 flex items-center justify-between">
          <h2 id="settings-modal-title" className="text-[13px] font-semibold">
            Workspace & Histogram Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-0.5 hover:bg-white/15 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3.5 text-[12.5px] text-slate-700">
          <div className="flex items-center justify-between gap-3">
            {/* <span>Default Y-axis scale</span> */}
            <label htmlFor="default-y-axis-scale">Default Y-axis scale</label>
            <select
              id="default-y-axis-scale"
              value={viewOptions.yScale}
              onChange={(e) =>
                onUpdateViewOptions({ yScale: e.target.value as 'linear' | 'log' })
              }
              className="px-2 py-1 border border-slate-300 rounded-[3px] bg-white"
            >
              <option value="linear">Linear</option>
              <option value="log">Logarithmic</option>
            </select>
          </div>

          <div className="pt-2.5 border-t border-slate-200 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="uncertainty-floor-input" className="font-medium text-slate-800">
                Zero-count uncertainty floor (σ_min)
              </label>
              <input
                id="uncertainty-floor-input"
                type="number"
                min={0.01}
                step={0.1}
                value={uncertaintyFloor}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val > 0) {
                    onChangeUncertaintyFloor(val);
                  }
                }}
                className="w-24 px-2 py-1 text-right font-mono-tabular border border-slate-300 rounded-[3px] bg-white"
              />
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Minimum uncertainty assigned to zero-count bins (N = 0) so weighted χ² fitting never divides by zero. Default: 1 count.
            </p>
          </div>

          <div className="pt-2.5 border-t border-slate-200 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="incomplete-bin-select" className="font-medium text-slate-800">
                Incomplete trailing rebin group
              </label>
              <select
                id="incomplete-bin-select"
                value={incompleteBinPolicy}
                onChange={(e) =>
                  onChangeIncompleteBinPolicy(e.target.value as IncompleteBinPolicy)
                }
                className="px-2 py-1 border border-slate-300 rounded-[3px] bg-white"
              >
                <option value="drop">Drop trailing bins (uniform width)</option>
                <option value="keep">Keep partial final bin</option>
              </select>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug">
              Determines how remainder bins are handled when raw bin count is not divisible by the rebinning factor.
            </p>
          </div>

          <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between">
            <span>Sample Dataset</span>
            <button
              type="button"
              onClick={() => {
                onResetDummyData();
                onClose();
              }}
              className="px-3 py-1 text-[12px] font-medium bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-[3px] cursor-pointer"
            >
              Restore example_decay.txt
            </button>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-[12px] font-medium bg-[#2b6096] text-white rounded-[3px] hover:bg-[#234e7b] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#bfd0e2] rounded-[4px] shadow-lg w-full max-w-lg overflow-hidden">
        <div className="bg-gradient-to-b from-[#336ca6] to-[#26568a] text-white px-3 py-2 flex items-center justify-between">
          <h2 id="about-modal-title" className="text-[13px] font-semibold">
            About Bateman Fit – Nuclear Decay Analysis
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close about dialog"
            className="p-0.5 hover:bg-white/15 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-2.5 text-[12.5px] text-slate-700 leading-relaxed">
          <p>
            <strong>Bateman Fit</strong> is a client-side scientific application for
            interactive analysis of radioactive decay histograms exported from ROOT
            TH1F as ASCII files.
          </p>
          <p>
            All time coordinates are stored internally in seconds; changing X-axis display
            units never alters the original experimental histogram or underlying physical
            parameters. Rebinning always operates from the original raw histogram.
          </p>
          <div className="bg-slate-50 border border-slate-200 rounded p-2.5 text-[11.5px] font-mono-tabular text-slate-600">
            Supported ASCII formats (whitespace or tab separated, # comments):
            <br />• 1 column: counts (x = (i + 0.5) × binWidth, σ = √N)
            <br />• 2 columns: binCentre counts (σ = √N, floor = 1)
            <br />• 3 columns: binCentre counts error
            <br />• 4 columns: binLow binHigh counts error
          </div>
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-[12px] font-medium bg-[#2b6096] text-white rounded-[3px] hover:bg-[#234e7b] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  context: ExportContext;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  context,
}) => {
  const availableTargets = useMemo(
    () =>
      EXPORT_TARGETS.filter(
        (t) => t.id === 'scan-results'
          || context.mode !== 'drain'
          || !t.requiresModelEvaluation
      ),
    [context.mode]
  );
  const scanExportEnabled = Boolean(
    !context.isScanning &&
    context.scanResult?.status === 'complete' &&
    context.scanResult.globalMinimum
  );

  const [target, setTarget] = useState<ExportDataTarget>(() =>
    context.mode === 'drain' ? 'rebinned-histogram' : 'fit-results'
  );
  const [format, setFormat] = useState<ExportFormat>('csv');

  useEffect(() => {
    if (availableTargets.every((t) => t.id !== target) || (target === 'scan-results' && !scanExportEnabled)) {
      setTarget(context.mode === 'drain' ? 'rebinned-histogram' : 'fit-results');
    }
  }, [context.mode, availableTargets, target, scanExportEnabled]);

  const exportTarget = target === 'scan-results' && !scanExportEnabled
    ? (context.mode === 'drain' ? 'rebinned-histogram' : 'fit-results')
    : target;

  const generated = useMemo(
    () => (open
      ? ExportManager.generateExport(exportTarget, format, context)
      : null),
    [open, exportTarget, format, context]
  );

  const previewText = useMemo(() => {
    if (!generated) return '';
    const lines = generated.content.split('\n');
    if (lines.length <= 16) return generated.content;
    return `${lines.slice(0, 16).join('\n')}\n… (${lines.length - 16} more lines)`;
  }, [generated]);

  if (!open || !generated) return null;

  const handleDownload = () => {
    const blob = new Blob([generated.content], { type: generated.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = generated.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-[#bfd0e2] rounded-[4px] shadow-lg w-full max-w-2xl overflow-hidden">
        <div className="bg-gradient-to-b from-[#336ca6] to-[#26568a] text-white px-3 py-2 flex items-center justify-between">
          <h2 id="export-modal-title" className="text-[13px] font-semibold">
            Export Scientific Data & Configuration
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="p-0.5 hover:bg-white/15 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 flex flex-col gap-3.5 text-[12.5px] text-slate-700">
          <div className="flex flex-col gap-1.5">
            <span className="font-semibold text-slate-800">1. Select export content</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {availableTargets.map((item) => {
                const disabled = item.id === 'scan-results' && !scanExportEnabled;
                const selected = target === item.id && !disabled;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTarget(item.id)}
                    disabled={disabled}
                    className={`text-left p-2.5 border rounded-[3px] transition-colors ${disabled
                        ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                        : selected
                        ? 'bg-[#e8eff7] border-[#2b6096] text-slate-900'
                        : 'bg-white border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer'
                      }`}
                  >
                    <div className={`font-semibold text-[12px] ${disabled ? 'text-slate-400' : 'text-slate-900'}`}>
                      {item.label}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                      {disabled
                        ? context.isScanning ? 'Scan in progress…' : 'Run a Map scan to enable this export.'
                        : item.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-200">
            <span className="font-semibold text-slate-800">2. Export format</span>
            <div className="inline-flex border border-slate-300 rounded-[3px] overflow-hidden">
              <button
                type="button"
                onClick={() => setFormat('csv')}
                className={`px-3.5 py-1 text-[12px] font-medium cursor-pointer transition-colors ${format === 'csv'
                    ? 'bg-[#2b6096] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                  }`}
              >
                CSV (.csv)
              </button>
              <button
                type="button"
                onClick={() => setFormat('json')}
                className={`px-3.5 py-1 text-[12px] font-medium cursor-pointer transition-colors border-l border-slate-300 ${format === 'json'
                    ? 'bg-[#2b6096] text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                  }`}
              >
                JSON (.json)
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[11.5px] text-slate-600">
              <span>Output preview</span>
              <span className="font-mono-tabular text-slate-800 font-medium">
                {generated.fileName}
              </span>
            </div>
            <pre className="bg-slate-50 border border-slate-200 rounded-[3px] p-2.5 text-[11px] font-mono-tabular text-slate-700 max-h-44 overflow-auto whitespace-pre"
            tabIndex={0}>
              {previewText}
            </pre>
          </div>

          <div className="pt-1 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-[12px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-[3px] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-semibold bg-[#2b6096] text-white rounded-[3px] hover:bg-[#234e7b] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download {format.toUpperCase()}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
