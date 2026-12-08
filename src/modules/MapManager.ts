import {
  MapDataset,
  MapEvaluationResult,
  MapSliceEvaluation,
  ParameterState,
  PhysicsModelDefinition,
  TimeUnitId,
} from '../types/analysis';
import { FittingEngine } from './FittingEngine';
import {
  HistogramProcessOptions,
  HistogramProcessor,
} from './HistogramProcessor';

export const MapManager = {
  /**
   * Process an entire series of experimental histograms in Map mode:
   * applies uniform rebinning from raw bins, canonical seconds evaluation,
   * unit conversion, fit-range masking, and statistical diagnostics across all slices.
   */
  evaluateMap(
    mapDataset: MapDataset,
    rebinFactor: number,
    unit: TimeUnitId,
    useFitRange: boolean,
    fitMinSeconds: number,
    fitMaxSeconds: number,
    model: PhysicsModelDefinition,
    parameters: ParameterState[],
    histOptions: HistogramProcessOptions = {}
  ): MapEvaluationResult {
    const slices: MapSliceEvaluation[] = [];
    let chi2Sum = 0;
    let validChi2Count = 0;
    let maxCounts = 0;

    for (const slice of mapDataset.slices) {
      const rebinned = HistogramProcessor.process(
        slice.dataset,
        rebinFactor,
        unit,
        useFitRange,
        fitMinSeconds,
        fitMaxSeconds,
        histOptions
      );

      const fitResult = FittingEngine.evaluatePreview(
        rebinned,
        model,
        parameters,
        unit,
        `Map evaluation across ${mapDataset.slices.length} histograms.`
      );

      let totalCounts = 0;
      let peakCounts = 0;
      for (const y of rebinned.y) {
        totalCounts += y;
        if (y > peakCounts) peakCounts = y;
      }
      if (peakCounts > maxCounts) maxCounts = peakCounts;

      if (fitResult.statistics.dof > 0) {
        chi2Sum += fitResult.statistics.reducedChi2;
        validChi2Count += 1;
      }

      slices.push({
        sliceId: slice.id,
        label: slice.label,
        scanValue: slice.scanValue,
        rebinned,
        fitResult,
        totalCounts,
        peakCounts,
      });
    }

    return {
      slices,
      meanReducedChi2: validChi2Count > 0 ? chi2Sum / validChi2Count : 0,
      maxCounts,
      processedCount: slices.length,
    };
  },
};
