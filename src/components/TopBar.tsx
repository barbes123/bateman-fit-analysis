import React from 'react';
import {
  Atom,
  Download,
  FolderOpen,
  Info,
  Save,
  Settings,
  Upload,
} from 'lucide-react';
import { AnalysisMode } from '../types/analysis';

interface TopBarProps {
  mode: AnalysisMode;
  onModeChange: (mode: AnalysisMode) => void;
  onLoadDataClick: () => void;
  onSaveConfig: () => void;
  onLoadConfigClick: () => void;
  onExportResults: () => void;
  onOpenSettings: () => void;
  onOpenAbout: () => void;
}

const MODES: { id: AnalysisMode; label: string; title: string }[] = [
  { id: 'drain', label: 'Drain', title: 'Experimental histogram only (no fitting)' },
  { id: 'single', label: 'Single', title: 'Fit single experimental histogram' },
  { id: 'map', label: 'Map', title: 'Scan model parameters against the experimental histogram' },
];

export const TopBar: React.FC<TopBarProps> = ({
  mode,
  onModeChange,
  onLoadDataClick,
  onSaveConfig,
  onLoadConfigClick,
  onExportResults,
  onOpenSettings,
  onOpenAbout,
}) => {
  return (
    <header className="bg-gradient-to-b from-[#234973] to-[#1a3759] text-white border-b border-[#122740] px-3 py-1.5 flex items-center justify-between gap-3 flex-wrap select-none shrink-0">
      <div className="flex items-center gap-3.5 min-w-0 flex-wrap">
        <div className="flex items-center gap-2 shrink-0">
          <Atom className="w-5 h-5 text-sky-200" aria-hidden="true" />
          <h1 className="text-[15px] font-semibold tracking-tight whitespace-nowrap text-white">
            Bateman Fit – Nuclear Decay Analysis
          </h1>
        </div>

        {/* Mode Selector */}
        <div
          className="flex items-center gap-1.5 pl-2 border-l border-white/20"
          role="group"
          aria-label="Analysis Mode"
        >
          <span className="text-[11.5px] font-medium text-sky-100 whitespace-nowrap">
            Mode:
          </span>
          <div className="inline-flex bg-[#132944] p-0.5 rounded-[3px] border border-[#3e6490]">
            {MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  title={m.title}
                  aria-pressed={active}
                  onClick={() => onModeChange(m.id)}
                  className={`px-2.5 py-0.5 text-[11.5px] font-semibold rounded-[2px] transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#3b82c4] text-white shadow-xs'
                      : 'text-sky-100/80 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={onLoadDataClick}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium bg-gradient-to-b from-[#3c6591] to-[#2d5077] hover:from-[#4774a5] hover:to-[#355d89] border border-[#5681ae] rounded-[3px] shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-sky-100" aria-hidden="true" />
            {/* <span>{mode === 'map' ? 'Load Multi-Data...' : 'Load Data...'}</span> */}
            <span>Load Data</span>
          </button>

          <button
            type="button"
            onClick={onSaveConfig}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium bg-gradient-to-b from-[#3c6591] to-[#2d5077] hover:from-[#4774a5] hover:to-[#355d89] border border-[#5681ae] rounded-[3px] shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-sky-100" aria-hidden="true" />
            <span>Save Config...</span>
          </button>

          <button
            type="button"
            onClick={onLoadConfigClick}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium bg-gradient-to-b from-[#3c6591] to-[#2d5077] hover:from-[#4774a5] hover:to-[#355d89] border border-[#5681ae] rounded-[3px] shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-sky-100" aria-hidden="true" />
            <span>Load Config...</span>
          </button>

          <button
            type="button"
            onClick={onExportResults}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium bg-gradient-to-b from-[#3c6591] to-[#2d5077] hover:from-[#4774a5] hover:to-[#355d89] border border-[#5681ae] rounded-[3px] shadow-xs transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-sky-100" aria-hidden="true" />
            <span>{mode === 'drain' ? 'Export Data...' : 'Export Results...'}</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-2 py-1 text-[12px] font-medium text-slate-100 hover:text-white hover:bg-white/10 rounded-[3px] transition-colors whitespace-nowrap cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Settings</span>
        </button>

        <button
          type="button"
          onClick={onOpenAbout}
          className="inline-flex items-center gap-1.5 px-2 py-1 text-[12px] font-medium text-slate-100 hover:text-white hover:bg-white/10 rounded-[3px] transition-colors whitespace-nowrap cursor-pointer"
        >
          <Info className="w-3.5 h-3.5" aria-hidden="true" />
          <span>About</span>
        </button>
      </div>
    </header>
  );
};
