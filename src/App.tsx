import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnalysisMode,
  Chi2ScanEstimate,
  Chi2ScanProgress,
  Chi2ScanResult,
  CenterTabId,
  FitResult,
  HistogramDataset,
  IncompleteBinPolicy,
  MapDataset,
  MapViewOptions,
  ParameterState,
  PlotVisibilityOptions,
  TimeUnitId,
} from './types/analysis';
import {
  DataManager,
  DEFAULT_BIN_WIDTH_SECONDS,
  DEFAULT_UNCERTAINTY_FLOOR,
} from './modules/DataManager';
import { HistogramProcessor } from './modules/HistogramProcessor';
import { MapManager } from './modules/MapManager';
import { ModelRegistry } from './modules/ModelRegistry';
import { MAX_SCAN_PARAMETERS, ParameterManager } from './modules/ParameterManager';
import { FittingEngine } from './modules/FittingEngine';
import { estimateChi2Scan } from './modules/Chi2ScanEngine';
import { ExportContext, ExportManager } from './modules/ExportManager';
import { ConfigManager } from './modules/ConfigManager';
import { UnitManager } from './modules/UnitManager';
import { TopBar } from './components/TopBar';
import { LeftPanel } from './components/LeftPanel';
import { CentralPanel } from './components/CentralPanel';
import { RightPanel } from './components/RightPanel';
import { AboutModal, ExportModal, SettingsModal } from './components/Modals';

function buildDefaultVisibility(modelId: string): PlotVisibilityOptions {
  const model = ModelRegistry.getModel(modelId);
  const visibleComponents: Record<string, boolean> = {};
  for (const comp of model.components) {
    visibleComponents[comp.id] = true;
  }
  return {
    showTotalFit: true,
    visibleComponents,
    showFitRange: true,
    residualMode: 'standardized',
    yScale: 'linear',
    drainStyle: 'markers',
    showErrorBars: true,
  };
}

export default function App() {
  const models = useMemo(() => ModelRegistry.listModels(), []);

  const [mode, setMode] = useState<AnalysisMode>('single');
  const [uncertaintyFloor, setUncertaintyFloor] = useState<number>(
    DEFAULT_UNCERTAINTY_FLOOR
  );
  const [incompleteBinPolicy, setIncompleteBinPolicy] =
    useState<IncompleteBinPolicy>('drop');

  const [dataset, setDataset] = useState<HistogramDataset>(() =>
    DataManager.createDummyDataset(DEFAULT_UNCERTAINTY_FLOOR)
  );
  const [mapDataset, setMapDataset] = useState<MapDataset>(() =>
    DataManager.createDummyMapDataset(DEFAULT_UNCERTAINTY_FLOOR)
  );
  const [dataError, setDataError] = useState<string | null>(null);
  const [unit, setUnit] = useState<TimeUnitId>('s');
  const [binWidthValue, setBinWidthValue] = useState<number>(DEFAULT_BIN_WIDTH_SECONDS);
  const [binWidthUnit, setBinWidthUnit] = useState<TimeUnitId>('s');
  const [rebinFactor, setRebinFactor] = useState<number>(4);
  const [useFitRange, setUseFitRange] = useState<boolean>(true);
  /** Canonical fit range stored internally in seconds */
  const [fitMinSeconds, setFitMinSeconds] = useState<number>(0.0);
  const [fitMaxSeconds, setFitMaxSeconds] = useState<number>(20.0);

  const [modelId, setModelId] = useState<string>(models[0].id);
  const selectedModel = useMemo(() => ModelRegistry.getModel(modelId), [modelId]);

  /** Canonical physical parameters (all time-valued parameters stored in seconds) */
  const [parameters, setParameters] = useState<ParameterState[]>(() =>
    ParameterManager.createInitialState(ModelRegistry.getModel(models[0].id))
  );
  const [preservedConfigDocument, setPreservedConfigDocument] = useState<Record<string, unknown>>({});

  const [viewOptions, setViewOptions] = useState<PlotVisibilityOptions>(() =>
    buildDefaultVisibility(models[0].id)
  );
  const [mapOptions, setMapOptions] = useState<MapViewOptions>({
    plotType: 'surface',
    zMetric: 'data',
    colorscale: 'Viridis',
    selectedSliceIndex: 7,
  });

  const [activeTab, setActiveTab] = useState<CenterTabId>('fit-plot');
  const [autoFit, setAutoFit] = useState<boolean>(false);
  const [optimizeMap, setOptimizeMap] = useState<boolean>(false);
  const [isFitting, setIsFitting] = useState<boolean>(false);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanProgress, setScanProgress] = useState<Chi2ScanProgress | null>(null);
  const [scanResult, setScanResult] = useState<Chi2ScanResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [fitStatusMessage, setFitStatusMessage] = useState<string>(
    'Ready to fit. The plotted curve uses the current parameter values.'
  );
  const [fitOutcome, setFitOutcome] = useState<Pick<FitResult, 'status' | 'iterations'> | null>(null);

  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [aboutOpen, setAboutOpen] = useState<boolean>(false);
  const [exportOpen, setExportOpen] = useState<boolean>(false);

  const dataFileInputRef = useRef<HTMLInputElement | null>(null);
  const mapFilesInputRef = useRef<HTMLInputElement | null>(null);
  const configFileInputRef = useRef<HTMLInputElement | null>(null);
  const fitWorkerRef = useRef<Worker | null>(null);
  const fitRequestIdRef = useRef(0);
  const chi2ScanWorkerRef = useRef<Worker | null>(null);
  const chi2ScanRequestIdRef = useRef(0);

  useEffect(() => () => {
    chi2ScanWorkerRef.current?.terminate();
  }, []);

  const binWidthSeconds = useMemo(
    () => UnitManager.toSeconds(binWidthValue, binWidthUnit),
    [binWidthValue, binWidthUnit]
  );

  // Resolve single-column datasets using the user-defined bin width in seconds;
  // datasets with explicit time coordinates remain completely untouched.
  const resolvedDataset = useMemo(
    () => DataManager.resolveBinWidth(dataset, binWidthSeconds),
    [dataset, binWidthSeconds]
  );

  const resolvedMapDataset = useMemo(
    () => DataManager.resolveMapBinWidth(mapDataset, binWidthSeconds),
    [mapDataset, binWidthSeconds]
  );

  // Always rebin from the original immutable raw histogram in seconds
  const rebinnedHistogram = useMemo(() => {
    const activeRaw =
      mode === 'map' && resolvedMapDataset.slices.length > 0
        ? resolvedMapDataset.slices[0].dataset
        : resolvedDataset;
    return HistogramProcessor.process(
      activeRaw,
      rebinFactor,
      unit,
      useFitRange,
      fitMinSeconds,
      fitMaxSeconds,
      { uncertaintyFloor, incompleteBinPolicy }
    );
  }, [
    mode,
    resolvedDataset,
    resolvedMapDataset,
    rebinFactor,
    unit,
    useFitRange,
    fitMinSeconds,
    fitMaxSeconds,
    uncertaintyFloor,
    incompleteBinPolicy,
  ]);

  useEffect(() => {
    if (fitWorkerRef.current) {
      fitWorkerRef.current.terminate();
      fitWorkerRef.current = null;
      fitRequestIdRef.current += 1;
      setIsFitting(false);
    }
    setFitOutcome(null);
    setFitStatusMessage('Preview uses the current parameter values.');
  }, [rebinnedHistogram, selectedModel]);

  // Isolate curve & statistics evaluation from bound-only (min/max) edits:
  // changing min/max alone must NOT alter or recompute the theoretical curve.
  const evalParamsSignature = parameters
    .map((p) => `${p.name}:${p.value}:${p.initialValue}:${p.fit ? 1 : 0}`)
    .join('|');

  const evalParametersRef = useRef<{ sig: string; list: ParameterState[] }>({
    sig: evalParamsSignature,
    list: parameters,
  });
  if (evalParametersRef.current.sig !== evalParamsSignature) {
    evalParametersRef.current = {
      sig: evalParamsSignature,
      list: parameters,
    };
  }
  const evalParameters = evalParametersRef.current.list;

  // Evaluate Single mode Bateman model & statistics in canonical seconds
  const fitResult = useMemo(
    () => ({
      ...FittingEngine.evaluatePreview(
        rebinnedHistogram,
        selectedModel,
        evalParameters,
        unit,
        fitStatusMessage
      ),
      status: fitOutcome?.status ?? 'preview',
      iterations: fitOutcome?.iterations ?? 0,
    }),
    [rebinnedHistogram, selectedModel, evalParameters, unit, fitStatusMessage, fitOutcome]
  );

  // Evaluate Map mode multi-histogram 3D dataset in canonical seconds
  const mapResult = useMemo(
    () =>
      MapManager.evaluateMap(
        resolvedMapDataset,
        rebinFactor,
        unit,
        useFitRange,
        fitMinSeconds,
        fitMaxSeconds,
        selectedModel,
        evalParameters,
        { uncertaintyFloor, incompleteBinPolicy }
      ),
    [
      resolvedMapDataset,
      rebinFactor,
      unit,
      useFitRange,
      fitMinSeconds,
      fitMaxSeconds,
      selectedModel,
      evalParameters,
      uncertaintyFloor,
      incompleteBinPolicy,
    ]
  );

  const scanEstimate: Chi2ScanEstimate = useMemo(
    () => estimateChi2Scan(parameters, mapResult.slices.length),
    [parameters, mapResult.slices.length]
  );

  const handleClearChi2Scan = useCallback(() => {
    chi2ScanWorkerRef.current?.terminate();
    chi2ScanWorkerRef.current = null;
    chi2ScanRequestIdRef.current += 1;
    setIsScanning(false);
    setScanProgress(null);
    setScanResult(null);
    setScanError(null);
  }, []);

  useEffect(() => {
    handleClearChi2Scan();
  }, [
    handleClearChi2Scan,
    selectedModel,
    resolvedMapDataset,
    rebinFactor,
    useFitRange,
    fitMinSeconds,
    fitMaxSeconds,
    uncertaintyFloor,
    incompleteBinPolicy,
  ]);

  const handleModeChange = useCallback((nextMode: AnalysisMode) => {
    if (chi2ScanWorkerRef.current) {
      chi2ScanWorkerRef.current.postMessage({
        type: 'CANCEL_CHI2_SCAN',
        requestId: chi2ScanRequestIdRef.current,
      });
    }
    setMode(nextMode);
    setDataError(null);
    if (nextMode === 'drain') {
      setActiveTab('fit-plot');
    } else if (nextMode === 'map') {
      setActiveTab('map-3d');
    } else {
      setActiveTab('fit-plot');
    }
  }, []);

  /**
   * Changing the display X-axis unit does NOT modify underlying raw data
   * or canonical physical parameters (which remain stored in seconds).
   */
  const handleUnitChange = useCallback((nextUnit: TimeUnitId) => {
    setUnit(nextUnit);
  }, []);

  /**
   * Changing the bin width value or unit recalculates physical time coordinates
   * for single-column count files and updates the fit range if it spanned the
   * full previous acquisition interval.
   */
  const handleBinWidthChange = useCallback(
    (nextVal: number, nextUnit: TimeUnitId) => {
      const prevBinWidthSec = UnitManager.toSeconds(binWidthValue, binWidthUnit);
      const nextBinWidthSec = UnitManager.toSeconds(nextVal, nextUnit);
      setBinWidthValue(nextVal);
      setBinWidthUnit(nextUnit);

      if (!dataset.hasExplicitTime && nextBinWidthSec > 0) {
        const prevMax = dataset.totalPoints * prevBinWidthSec;
        const nextMax = dataset.totalPoints * nextBinWidthSec;
        if (Math.abs(fitMaxSeconds - prevMax) <= Math.max(1e-9, prevBinWidthSec)) {
          setFitMinSeconds(0);
          setFitMaxSeconds(nextMax);
        }
      }
    },
    [binWidthValue, binWidthUnit, dataset.hasExplicitTime, dataset.totalPoints, fitMaxSeconds]
  );

  const handleModelChange = useCallback((nextModelId: string) => {
    handleClearChi2Scan();
    const nextModel = ModelRegistry.getModel(nextModelId);
    setModelId(nextModelId);
    setParameters(ParameterManager.createInitialState(nextModel));
    setFitOutcome(null);
    setViewOptions((prev) => ({
      ...buildDefaultVisibility(nextModelId),
      residualMode: prev.residualMode,
      yScale: prev.yScale,
      drainStyle: prev.drainStyle,
      showErrorBars: prev.showErrorBars,
    }));
  }, [handleClearChi2Scan]);

  const handleParameterChange = useCallback(
    (name: string, patch: Partial<ParameterState>) => {
      setParameters((prev) => {
        const alreadySelected = prev.some((parameter) => parameter.name === name && parameter.scan);
        const selectedCount = prev.filter((parameter) => parameter.scan).length;
        if (patch.scan === true && !alreadySelected && selectedCount >= MAX_SCAN_PARAMETERS) {
          return prev;
        }
        return ParameterManager.updateParameter(prev, name, patch);
      });
      const affectsFit = Object.keys(patch).some((key) => key !== 'scan' && key !== 'scanStep');
      if (affectsFit) {
        setFitOutcome(null);
        setFitStatusMessage('Preview uses the current parameter values.');
      }
    },
    []
  );

  const handleFitRangeSecondsChange = useCallback((minSec: number, maxSec: number) => {
    setFitMinSeconds(Math.min(minSec, maxSec));
    setFitMaxSeconds(Math.max(minSec, maxSec));
  }, []);

  const handleRunFit = useCallback(async () => {
    fitWorkerRef.current?.terminate();
    setIsFitting(true);
    setFitOutcome(null);
    const requestId = ++fitRequestIdRef.current;
    const snapshotted = ParameterManager.snapshotInitialValues(parameters);
    setParameters(snapshotted);
    setFitStatusMessage('Starting bounded nonlinear fit…');

    const applyResult = (res: Awaited<ReturnType<typeof FittingEngine.runFit>>) => {
      setParameters((current) => current.map((parameter) => {
        const fitted = res.parameterResults.find((result) => result.name === parameter.name);
        return fitted && parameter.fit
          ? { ...parameter, initialValue: fitted.initialValue, value: fitted.value }
          : parameter;
      }));
      setFitStatusMessage(res.message);
      setFitOutcome({ status: res.status, iterations: res.iterations });
      setIsFitting(false);
      fitWorkerRef.current?.terminate();
      fitWorkerRef.current = null;
    };

    try {
      const worker = new Worker(new URL('./workers/fitWorker.ts', import.meta.url), { type: 'module' });
      fitWorkerRef.current = worker;
      worker.onmessage = (event: MessageEvent) => {
        const data = event.data;
        if (data.requestId !== requestId) return;
        if (data.type === 'FIT_PROGRESS') {
          setFitStatusMessage(`Fitting… iteration ${data.payload.iteration}/${data.payload.maxIterations}; χ² ${data.payload.chi2.toPrecision(5)}`);
        } else if (data.type === 'FIT_RESULT') {
          applyResult(data.payload);
        } else if (data.type === 'FIT_ERROR') {
          setFitStatusMessage(`Fit failed: ${data.message}`);
          setFitOutcome({ status: 'error', iterations: 0 });
          setIsFitting(false);
          worker.terminate();
          fitWorkerRef.current = null;
        }
      };
      worker.onerror = (event) => {
        setFitStatusMessage(`Fit failed: ${event.message || 'The fitting worker could not run.'}`);
        setFitOutcome({ status: 'error', iterations: 0 });
        setIsFitting(false);
        worker.terminate();
        fitWorkerRef.current = null;
      };
      worker.postMessage({
        type: 'RUN_FIT',
        requestId,
        payload: {
          histogram: rebinnedHistogram,
          modelId: selectedModel.id,
          parameters: snapshotted,
        },
      });
    } catch (error) {
      // Older browsers may reject module workers; keep fitting available as a fallback.
      try {
        const result = await FittingEngine.runFit(rebinnedHistogram, selectedModel, snapshotted, unit, {
          onProgress: (progress) => setFitStatusMessage(`Fitting… iteration ${progress.iteration}/${progress.maxIterations}; χ² ${progress.chi2.toPrecision(5)}`),
          yieldControl: () => new Promise((resolve) => setTimeout(resolve, 0)),
        });
        applyResult(result);
      } catch (fitError) {
        setFitStatusMessage(`Fit failed: ${fitError instanceof Error ? fitError.message : String(error)}`);
        setFitOutcome({ status: 'error', iterations: 0 });
        setIsFitting(false);
      }
    }
  }, [rebinnedHistogram, selectedModel, parameters, unit]);

  const handleStopFit = useCallback(() => {
    if (fitWorkerRef.current) {
      fitWorkerRef.current.postMessage({ type: 'CANCEL_FIT', requestId: fitRequestIdRef.current });
      setFitStatusMessage('Stopping fit…');
    } else {
      setIsFitting(false);
      setFitStatusMessage('Fit stopped.');
    }
  }, []);

  const handleRunMapScan = useCallback(() => {
    if (scanEstimate.error) {
      setScanError(scanEstimate.error);
      return;
    }
    if (mapResult.slices.length === 0) {
      setScanError('No map histograms are available to scan.');
      return;
    }
    if (scanEstimate.totalEvaluations >= 250_000) {
      const optimizationText = optimizeMap
        ? ' Profile optimization will run at every point for every slice.'
        : '';
      const shouldContinue = window.confirm(
        `This scan requires ${scanEstimate.totalGridPoints.toLocaleString()} grid points × ` +
        `${mapResult.slices.length} slices = ${scanEstimate.totalEvaluations.toLocaleString()} χ² evaluations.` +
        `${optimizationText} It may take a long time and use substantial browser memory. ` +
        'The configured scan resolution will be used without reduction. Continue?'
      );
      if (!shouldContinue) return;
    }

    chi2ScanWorkerRef.current?.terminate();
    const requestId = ++chi2ScanRequestIdRef.current;
    setIsScanning(true);
    setScanProgress(null);
    setScanResult(null);
    setScanError(null);
    setActiveTab('chi2-scan');

    try {
      const worker = new Worker(
        new URL('./workers/chi2ScanWorker.ts', import.meta.url),
        { type: 'module' }
      );
      chi2ScanWorkerRef.current = worker;
      worker.onmessage = (event: MessageEvent) => {
        const message = event.data;
        if (message.requestId !== requestId) return;
        if (message.type === 'CHI2_SCAN_PROGRESS') {
          setScanProgress(message.payload as Chi2ScanProgress);
        } else if (
          message.type === 'CHI2_SCAN_RESULT' ||
          message.type === 'CHI2_SCAN_CANCELLED'
        ) {
          setScanResult(message.payload as Chi2ScanResult);
          setIsScanning(false);
          worker.terminate();
          if (chi2ScanWorkerRef.current === worker) chi2ScanWorkerRef.current = null;
        } else if (message.type === 'CHI2_SCAN_ERROR') {
          setScanError(typeof message.message === 'string' ? message.message : 'χ² scan failed.');
          setIsScanning(false);
          worker.terminate();
          if (chi2ScanWorkerRef.current === worker) chi2ScanWorkerRef.current = null;
        }
      };
      worker.onerror = (event) => {
        setScanError(event.message || 'The χ² scan worker could not run.');
        setIsScanning(false);
        worker.terminate();
        if (chi2ScanWorkerRef.current === worker) chi2ScanWorkerRef.current = null;
      };
      worker.postMessage({
        type: 'RUN_CHI2_SCAN',
        requestId,
        payload: {
          modelId: selectedModel.id,
          parameters: parameters.map((parameter) => ({ ...parameter })),
          optimizeMap,
          slices: mapResult.slices.map((slice) => ({
            sliceId: slice.sliceId,
            label: slice.label,
            histogram: slice.rebinned,
          })),
        },
      });
    } catch (error) {
      setScanError(error instanceof Error ? error.message : 'Unable to start the χ² scan worker.');
      setIsScanning(false);
      chi2ScanWorkerRef.current?.terminate();
      chi2ScanWorkerRef.current = null;
    }
  }, [mapResult, optimizeMap, parameters, scanEstimate, selectedModel]);

  const handleStopMapScan = useCallback(() => {
    if (!chi2ScanWorkerRef.current) return;
    chi2ScanWorkerRef.current.postMessage({
      type: 'CANCEL_CHI2_SCAN',
      requestId: chi2ScanRequestIdRef.current,
    });
  }, []);

  const handleLoadDataClick = useCallback(() => {
    if (mode === 'map') {
      mapFilesInputRef.current?.click();
    } else {
      dataFileInputRef.current?.click();
    }
  }, [mode]);

  const handleLoadDataFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = DataManager.parseRootAscii(
          text,
          file.name,
          uncertaintyFloor,
          binWidthSeconds
        );
        handleClearChi2Scan();
        setDataset(parsed);
        setDataError(null);
        setFitMinSeconds(parsed.xMin);
        setFitMaxSeconds(parsed.xMax);
        setFitStatusMessage(
          `Loaded "${file.name}" (${parsed.totalPoints} bins${
            parsed.hasExplicitTime ? '' : `, single-column @ ${binWidthValue} ${UnitManager.getSymbol(binWidthUnit)}`
          }).`
        );
      } catch (err) {
        setDataError(err instanceof Error ? err.message : 'Failed to parse ASCII file.');
      } finally {
        e.target.value = '';
      }
    },
    [uncertaintyFloor, binWidthSeconds, binWidthValue, binWidthUnit, handleClearChi2Scan]
  );

  const handleLoadMapFiles = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0) return;
      try {
        const parsedMap = await DataManager.parseMultiFileMap(
          files,
          uncertaintyFloor,
          binWidthSeconds
        );
        handleClearChi2Scan();
        setMapDataset(parsedMap);
        setMapOptions((prev) => ({ ...prev, selectedSliceIndex: 0 }));
        setDataError(null);
        if (parsedMap.slices.length > 0) {
          const first = parsedMap.slices[0].dataset;
          setFitMinSeconds(first.xMin);
          setFitMaxSeconds(first.xMax);
        }
      } catch (err) {
        setDataError(
          err instanceof Error ? err.message : 'Failed to parse multi-histogram files.'
        );
      } finally {
        e.target.value = '';
      }
    },
    [uncertaintyFloor, binWidthSeconds, handleClearChi2Scan]
  );

  const exportContext: ExportContext = useMemo(
    () => ({
      mode,
      rawDataset:
        mode === 'map' && resolvedMapDataset.slices.length > 0
          ? (
              resolvedMapDataset.slices[mapOptions.selectedSliceIndex] ??
              resolvedMapDataset.slices[0]
            ).dataset
          : resolvedDataset,
      rebinnedHistogram,
      fitResult,
      mapResult,
      model: selectedModel,
      parameters,
      unit,
      binWidthValue,
      binWidthUnit,
      rebinFactor,
      uncertaintyFloor,
      incompleteBinPolicy,
      useFitRange,
      fitMinSeconds,
      fitMaxSeconds,
      viewOptions,
      mapOptions,
    }),
    [
      mode,
      resolvedDataset,
      resolvedMapDataset,
      rebinnedHistogram,
      fitResult,
      mapResult,
      selectedModel,
      parameters,
      unit,
      binWidthValue,
      binWidthUnit,
      rebinFactor,
      uncertaintyFloor,
      incompleteBinPolicy,
      useFitRange,
      fitMinSeconds,
      fitMaxSeconds,
      viewOptions,
      mapOptions,
    ]
  );

  const handleSaveConfig = useCallback(() => {
    const snapshot = ExportManager.buildConfigSnapshot(exportContext);
    const config = ConfigManager.save(
      snapshot,
      preservedConfigDocument,
      exportContext.rawDataset.fileName
    );
    const blob = new Blob([JSON.stringify(config, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bateman_config_${mode}_${modelId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [exportContext, mode, modelId, preservedConfigDocument]);

  const handleLoadConfigFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const loaded = ConfigManager.load(
          JSON.parse(text),
          ModelRegistry.listModels(),
          modelId
        );
        if (loaded.modelId !== modelId) handleClearChi2Scan();
        if (loaded.mode) handleModeChange(loaded.mode);
        setModelId(loaded.modelId);
        if (loaded.unit) setUnit(loaded.unit);
        if (typeof loaded.binWidthValue === 'number' && loaded.binWidthValue > 0) {
          setBinWidthValue(loaded.binWidthValue);
        }
        if (loaded.binWidthUnit) setBinWidthUnit(loaded.binWidthUnit);
        if (typeof loaded.rebinFactor === 'number' && loaded.rebinFactor > 0) {
          setRebinFactor(loaded.rebinFactor);
        }
        if (typeof loaded.uncertaintyFloor === 'number') {
          setUncertaintyFloor(loaded.uncertaintyFloor);
        }
        if (loaded.incompleteBinPolicy) setIncompleteBinPolicy(loaded.incompleteBinPolicy);
        if (typeof loaded.useFitRange === 'boolean') setUseFitRange(loaded.useFitRange);
        if (typeof loaded.fitMinSeconds === 'number') setFitMinSeconds(loaded.fitMinSeconds);
        if (typeof loaded.fitMaxSeconds === 'number') setFitMaxSeconds(loaded.fitMaxSeconds);
        setParameters(loaded.parameters);
        setPreservedConfigDocument(loaded.preservedDocument);
        if (loaded.viewOptions) {
          setViewOptions((prev) => ({ ...prev, ...loaded.viewOptions }));
        }
        if (loaded.mapOptions) {
          setMapOptions((prev) => ({ ...prev, ...loaded.mapOptions }));
        }
        setDataError(null);
        setFitStatusMessage(`Configuration restored from "${file.name}".`);
      } catch {
        setDataError(`Invalid configuration file "${file.name}".`);
      } finally {
        e.target.value = '';
      }
    },
    [handleModeChange, handleClearChi2Scan, modelId]
  );

  const handleExportResults = useCallback(() => {
    setExportOpen(true);
  }, []);

  const handleResetDummyData = useCallback(() => {
    handleClearChi2Scan();
    const dummy = DataManager.createDummyDataset(uncertaintyFloor);
    const dummyMap = DataManager.createDummyMapDataset(uncertaintyFloor);
    setDataset(dummy);
    setMapDataset(dummyMap);
    setUnit('s');
    setBinWidthValue(DEFAULT_BIN_WIDTH_SECONDS);
    setBinWidthUnit('s');
    setRebinFactor(4);
    setUseFitRange(true);
    setFitMinSeconds(0.0);
    setFitMaxSeconds(20.0);
    setModelId(models[0].id);
    setParameters(ParameterManager.createInitialState(models[0]));
    setPreservedConfigDocument({});
    setViewOptions(buildDefaultVisibility(models[0].id));
    setMapOptions({
      plotType: 'surface',
      zMetric: 'data',
      colorscale: 'Viridis',
      selectedSliceIndex: 7,
    });
    setDataError(null);
    setFitStatusMessage('Restored default example_decay.txt and map datasets.');
  }, [handleClearChi2Scan, models, uncertaintyFloor]);

  return (
    <div className="min-h-screen flex flex-col bg-[#e8eef5] text-slate-900">
      <TopBar
        mode={mode}
        onModeChange={handleModeChange}
        onLoadDataClick={handleLoadDataClick}
        onSaveConfig={handleSaveConfig}
        onLoadConfigClick={() => configFileInputRef.current?.click()}
        onExportResults={handleExportResults}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
      />

      {/* Hidden local file inputs for offline browser file loading */}
      <input
        ref={dataFileInputRef}
        type="file"
        accept=".txt,.dat,.csv,.ascii,text/plain"
        onChange={handleLoadDataFile}
        className="hidden"
      />
      <input
        ref={mapFilesInputRef}
        type="file"
        multiple
        accept=".txt,.dat,.csv,.ascii,text/plain"
        onChange={handleLoadMapFiles}
        className="hidden"
      />
      <input
        ref={configFileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleLoadConfigFile}
        className="hidden"
      />

      <div className="flex-1 p-2.5 flex flex-col lg:flex-row gap-2.5 items-stretch max-w-[1920px] w-full mx-auto">
        <LeftPanel
          mode={mode}
          dataset={resolvedDataset}
          mapDataset={resolvedMapDataset}
          rebinned={rebinnedHistogram}
          rebinFactor={rebinFactor}
          onRebinChange={setRebinFactor}
          unit={unit}
          onUnitChange={handleUnitChange}
          binWidthValue={binWidthValue}
          binWidthUnit={binWidthUnit}
          onBinWidthChange={handleBinWidthChange}
          useFitRange={useFitRange}
          onToggleFitRange={setUseFitRange}
          fitMinSeconds={fitMinSeconds}
          fitMaxSeconds={fitMaxSeconds}
          onFitRangeSecondsChange={handleFitRangeSecondsChange}
          models={models}
          selectedModel={selectedModel}
          onModelChange={handleModelChange}
          parameters={parameters}
          onParameterChange={handleParameterChange}
          onLoadDataClick={handleLoadDataClick}
          dataError={dataError}
        />

        <CentralPanel
          mode={mode}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          fileName={resolvedDataset.fileName}
          histogram={rebinnedHistogram}
          fitResult={fitResult}
          mapDataset={resolvedMapDataset}
          mapResult={mapResult}
          mapOptions={mapOptions}
          onSelectSlice={(index) =>
            setMapOptions((prev) => ({ ...prev, selectedSliceIndex: index }))
          }
          model={selectedModel}
          unit={unit}
          useFitRange={useFitRange}
          fitMin={fitMinSeconds}
          fitMax={fitMaxSeconds}
          viewOptions={viewOptions}
          scanResult={scanResult}
          onClearScan={handleClearChi2Scan}
        />

        <RightPanel
          mode={mode}
          rebinned={rebinnedHistogram}
          fitResult={fitResult}
          mapResult={mapResult}
          model={selectedModel}
          unit={unit}
          autoFit={autoFit}
          onToggleAutoFit={setAutoFit}
          optimizeMap={optimizeMap}
          onToggleOptimizeMap={setOptimizeMap}
          isScanning={isScanning}
          scanEstimate={scanEstimate}
          scanProgress={scanProgress}
          scanResult={scanResult}
          scanError={scanError}
          onRunMapScan={handleRunMapScan}
          onStopMapScan={handleStopMapScan}
          isFitting={isFitting}
          onRunFit={handleRunFit}
          onStopFit={handleStopFit}
          viewOptions={viewOptions}
          onUpdateViewOptions={(patch) =>
            setViewOptions((prev) => ({ ...prev, ...patch }))
          }
          onToggleComponent={(compId, visible) =>
            setViewOptions((prev) => ({
              ...prev,
              visibleComponents: {
                ...prev.visibleComponents,
                [compId]: visible,
              },
            }))
          }
          mapOptions={mapOptions}
          onUpdateMapOptions={(patch) =>
            setMapOptions((prev) => ({ ...prev, ...patch }))
          }
          onOpenTab={setActiveTab}
        />
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        viewOptions={viewOptions}
        onUpdateViewOptions={(patch) =>
          setViewOptions((prev) => ({ ...prev, ...patch }))
        }
        uncertaintyFloor={uncertaintyFloor}
        onChangeUncertaintyFloor={setUncertaintyFloor}
        incompleteBinPolicy={incompleteBinPolicy}
        onChangeIncompleteBinPolicy={setIncompleteBinPolicy}
        onResetDummyData={handleResetDummyData}
      />

      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        context={exportContext}
      />

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
