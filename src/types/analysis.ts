export type TimeUnitId = 'ns' | 'us' | 'ms' | 's' | 'min' | 'h' | 'd' | 'yr';

export type IncompleteBinPolicy = 'drop' | 'keep';

export interface TimeUnitDefinition {
  id: TimeUnitId;
  symbol: string;
  label: string;
  /** Factor to convert a value in this unit to seconds (value_in_s = value * toSeconds) */
  toSeconds: number;
}

export interface RawHistogramBin {
  /** Bin center in base units (seconds) */
  readonly x: number;
  /** Bin content (counts) */
  readonly y: number;
  /** Bin uncertainty (e.g., sqrt(N) with floor, or explicit ASCII error column) */
  readonly err: number;
  /** True when uncertainty was explicitly supplied in a 3+ column ASCII file */
  readonly hasExplicitError?: boolean;
  /** Bin width in base units (seconds) */
  readonly width: number;
}

export interface HistogramDataset {
  readonly fileName: string;
  readonly sourceFormat: 'root-th1f-ascii' | 'synthetic-demo';
  /** True when time coordinates came from the input file; false for 1-column count files */
  readonly hasExplicitTime: boolean;
  /** Raw bins stored immutably in canonical seconds */
  readonly bins: readonly RawHistogramBin[];
  /** Nominal bin width in seconds */
  readonly baseBinWidth: number;
  /** Total raw points */
  readonly totalPoints: number;
  /** Minimum X in seconds */
  readonly xMin: number;
  /** Maximum X in seconds */
  readonly xMax: number;
  /** Optional header metadata from ROOT TH1F export */
  readonly headerNotes?: readonly string[];
}

export interface RebinnedHistogram {
  /** Bin centers in current display unit */
  x: number[];
  /** Bin centers in canonical seconds (used by PhysicsModels & Statistics) */
  xSeconds: number[];
  /** Summed counts per bin */
  y: number[];
  /** Propagated Poisson / statistical uncertainties per bin (with uncertainty floor) */
  err: number[];
  /** New bin width in current display unit */
  binWidth: number;
  /** New bin width in canonical seconds */
  binWidthSeconds: number;
  /** Rebin factor applied */
  rebinFactor: number;
  /** Number of incomplete trailing raw bins excluded (or >0 partial if kept) */
  droppedTrailingBins: number;
  /** True if the final bin is an incomplete group kept under 'keep' policy */
  hasPartialTrailingBin: boolean;
  /** Active incomplete-bin policy */
  incompleteBinPolicy: IncompleteBinPolicy;
  /** Active uncertainty floor used for zero-count bins */
  uncertaintyFloor: number;
  /** Boolean mask of bins inside active fit range */
  inFitRange: boolean[];
}

export type ParameterKind = 'time' | 'activity' | 'background';

export interface ParameterDefinition {
  name: string;
  label: string;
  kind: ParameterKind;
  /** Canonical unit (e.g. 's' for time parameters, 'counts' for activity/background) */
  unit: string;
  defaultValue: number;
  defaultMin: number;
  defaultMax: number;
  defaultFit: boolean;
  scan: boolean;
  /** Scan increment in the parameter's canonical unit. */
  scanStep: number;
  description?: string;
}

export interface ParameterState {
  name: string;
  label: string;
  kind: ParameterKind;
  unit: string;
  initialValue: number;
  value: number;
  min: number;
  max: number;
  fit: boolean;
  scan: boolean;
  /** Scan increment in the parameter's canonical unit. */
  scanStep: number;
  /** Preserved configuration step size; not used by fitting calculations. */
  delta?: number;
}

export interface ModelComponentSpec {
  id: string;
  label: string;
  color: string;
  dash: 'solid' | 'dash' | 'dot' | 'dashdot';
  isBackground?: boolean;
}

export interface ModelEvaluation {
  total: number[];
  components: Record<string, number[]>;
}

export interface PhysicsModelDefinition {
  id: string;
  displayName: string;
  description: string;
  parameters: ParameterDefinition[];
  components: ModelComponentSpec[];
  evaluate: (xValues: number[], params: Record<string, number>) => ModelEvaluation;
}

export interface FitParameterResult {
  name: string;
  label: string;
  kind: ParameterKind;
  initialValue: number;
  value: number;
  uncertainty: number | null;
  fixed: boolean;
  limitHit: 'upper' | 'lower' | null;
}

export interface FitStatisticsResult {
  chi2: number;
  dof: number;
  reducedChi2: number;
  dataPoints: number;
  freeParameters: number;
  parameterNames: string[];
  covarianceMatrix: number[][];
  correlationMatrix: number[][];
  uncertaintiesReliable: boolean;
  uncertaintyMessage: string | null;
}

export interface FitResult {
  status: 'preview' | 'converged' | 'max-iterations' | 'stopped' | 'error';
  message: string;
  iterations: number;
  parameterResults: FitParameterResult[];
  statistics: FitStatisticsResult;
  /** High-resolution curve grid for smooth plotting */
  curveX: number[];
  curveEval: ModelEvaluation;
  /** Evaluation specifically at histogram bin centers */
  binEval: ModelEvaluation;
}

export type ResidualMode = 'standardized' | 'raw' | 'relative';

export type AnalysisMode = 'drain' | 'single' | 'map';

export type CenterTabId =
  | 'fit-plot'
  | 'components'
  | 'data'
  | 'residuals'
  | 'covariance'
  | 'correlation'
  | 'map-3d'
  | 'slice-fit'
  | 'parameter-map'
  | 'chi2-scan';

export type DrainPlotStyle = 'markers' | 'step';

export type MapPlotType = 'surface' | 'heatmap' | 'waterfall';

export type MapZMetric = 'data' | 'model' | 'residuals';

export type MapColorscale = 'Viridis' | 'Cividis' | 'YlGnBu' | 'Plasma';

export interface MapViewOptions {
  plotType: MapPlotType;
  zMetric: MapZMetric;
  colorscale: MapColorscale;
  selectedSliceIndex: number;
}

export interface MapSliceDataset {
  id: string;
  label: string;
  scanValue: number;
  dataset: HistogramDataset;
}

export interface MapDataset {
  name: string;
  scanAxisLabel: string;
  slices: MapSliceDataset[];
}

export interface MapSliceEvaluation {
  sliceId: string;
  label: string;
  scanValue: number;
  rebinned: RebinnedHistogram;
  fitResult: FitResult;
  totalCounts: number;
  peakCounts: number;
}

export interface MapEvaluationResult {
  slices: MapSliceEvaluation[];
  meanReducedChi2: number;
  maxCounts: number;
  processedCount: number;
}

export interface Chi2ScanAxis {
  name: string;
  label: string;
  kind: ParameterKind;
  unit: string;
  values: number[];
}

export interface Chi2ScanSliceResult {
  sliceId: string;
  label: string;
  /** Flat row-major grid values. The last scan axis changes fastest. */
  chi2: Float64Array;
  /** Delta from the single global minimum across every slice and grid point. */
  deltaChi2: Float64Array;
  /** Profile-fit values for each non-scanned free parameter, indexed by grid point. */
  optimizedValues?: Record<string, Float64Array>;
}

export interface Chi2ScanMinimum {
  chi2: number;
  sliceIndex: number;
  sliceId: string;
  gridIndex: number;
  parameterValues: Record<string, number>;
  optimizedValues?: Record<string, number>;
}

export interface Chi2ScanResult {
  mode: 'fixed' | 'profile';
  axes: Chi2ScanAxis[];
  dimensions: number;
  gridShape: number[];
  slices: Chi2ScanSliceResult[];
  globalMinimum: Chi2ScanMinimum | null;
  /** Confidence thresholds are defined centrally for one, two, and three dimensions. */
  confidenceThresholds: Array<{ sigma: 1 | 2 | 3; deltaChi2: number }>;
  totalGridPoints: number;
  totalEvaluations: number;
  completedEvaluations: number;
  status: 'complete' | 'cancelled';
}

export type Chi2ScanMetric = 'chi2' | 'deltaChi2';

export interface Chi2ScanProgress {
  completedEvaluations: number;
  totalEvaluations: number;
  gridIndex: number;
  sliceIndex: number;
  optimizationIteration?: number;
  maxIterations?: number;
  chi2?: number;
}

export interface Chi2ScanEstimate {
  dimensions: number;
  axisPointCounts: number[];
  totalGridPoints: number;
  totalEvaluations: number;
  error?: string;
}

export interface PlotVisibilityOptions {
  showTotalFit: boolean;
  visibleComponents: Record<string, boolean>;
  showFitRange: boolean;
  residualMode: ResidualMode;
  yScale: 'linear' | 'log';
  drainStyle: DrainPlotStyle;
  showErrorBars: boolean;
}

export type ExportDataTarget =
  | 'current-histogram'
  | 'rebinned-histogram'
  | 'fit-results'
  | 'fitted-curve'
  | 'residuals'
  | 'model-config';

export type ExportFormat = 'csv' | 'json';

export interface ExportedParameterConfig {
  name: string;
  label: string;
  kind: ParameterKind;
  unit: string;
  initialValue: number;
  value: number;
  min: number;
  max: number;
  fit: boolean;
  fixed: boolean;
  scan: boolean;
  scanStep: number;
  /** Preserved configuration step size; not used by fitting calculations. */
  delta?: number;
  displayUnit?: string;
  displayInitialValue?: number;
  displayValue?: number;
  displayMin?: number;
  displayMax?: number;
  displayScanStep?: number;
}

export interface AnalysisConfigSnapshot {
  version: number;
  exportedAt?: string;
  mode?: AnalysisMode;
  unit: TimeUnitId;
  binWidthValue?: number;
  binWidthUnit?: TimeUnitId;
  rebinFactor: number;
  uncertaintyFloor?: number;
  incompleteBinPolicy?: IncompleteBinPolicy;
  useFitRange: boolean;
  fitMin: number;
  fitMax: number;
  fitRange?: {
    enabled: boolean;
    minSeconds: number;
    maxSeconds: number;
    unit: TimeUnitId;
    minDisplay: number;
    maxDisplay: number;
  };
  modelId: string;
  selectedModel?: {
    id: string;
    displayName: string;
    description: string;
  };
  parameters: ExportedParameterConfig[];
  viewOptions: PlotVisibilityOptions;
  displaySettings?: {
    unit: TimeUnitId;
    binWidthValue: number;
    binWidthUnit: TimeUnitId;
    rebinFactor: number;
    uncertaintyFloor: number;
    incompleteBinPolicy: IncompleteBinPolicy;
    viewOptions: PlotVisibilityOptions;
    mapOptions?: MapViewOptions;
  };
}

