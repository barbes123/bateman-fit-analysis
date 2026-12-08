import {
  HistogramDataset,
  IncompleteBinPolicy,
  RebinnedHistogram,
  TimeUnitId,
} from '../types/analysis';
import { DEFAULT_UNCERTAINTY_FLOOR } from './DataManager';
import { UnitManager } from './UnitManager';

export interface HistogramProcessOptions {
  /** Configurable Poisson uncertainty floor for zero-count bins (default: 1 count) */
  uncertaintyFloor?: number;
  /** Policy for incomplete trailing bin group when raw bin count is not divisible by rebinFactor */
  incompleteBinPolicy?: IncompleteBinPolicy;
}

export const HistogramProcessor = {
  /**
   * Always rebin from the original immutable raw histogram (`dataset.bins`, stored in seconds).
   *
   * - Summed bin content: N_new = sum(N_i)
   * - New bin center: x_new = mean(x_i)
   * - Recalculated Poisson uncertainty: sigma_new = sqrt(N_new) with configurable
   *   uncertainty floor (defaulting to 1 count) for zero-count bins.
   * - Converts display X coordinates & bin width into `unit` without mutating raw data.
   */
  process(
    dataset: HistogramDataset,
    rebinFactor: number,
    unit: TimeUnitId,
    useFitRange: boolean,
    fitMinSeconds: number,
    fitMaxSeconds: number,
    options: HistogramProcessOptions = {}
  ): RebinnedHistogram {
    const safeFactor = Math.max(1, Math.floor(rebinFactor));
    const safeFloor = Math.max(
      1e-6,
      options.uncertaintyFloor ?? DEFAULT_UNCERTAINTY_FLOOR
    );
    const incompleteBinPolicy: IncompleteBinPolicy =
      options.incompleteBinPolicy ?? 'drop';

    const rawBins = dataset.bins;
    const outX: number[] = [];
    const outXSeconds: number[] = [];
    const outY: number[] = [];
    const outErr: number[] = [];
    const inFitRange: boolean[] = [];

    let droppedTrailingBins = 0;
    let hasPartialTrailingBin = false;

    const minSec = Math.min(fitMinSeconds, fitMaxSeconds);
    const maxSec = Math.max(fitMinSeconds, fitMaxSeconds);

    for (let i = 0; i < rawBins.length; i += safeFactor) {
      const sliceEnd = Math.min(i + safeFactor, rawBins.length);
      const groupLen = sliceEnd - i;

      if (groupLen < safeFactor && rawBins.length >= safeFactor) {
        if (incompleteBinPolicy === 'drop') {
          droppedTrailingBins += groupLen;
          continue;
        }
        hasPartialTrailingBin = true;
      }

      let xSumSec = 0;
      let ySum = 0;

      for (let j = i; j < sliceEnd; j++) {
        xSumSec += rawBins[j].x;
        ySum += rawBins[j].y;
      }

      const centerSeconds = xSumSec / groupLen;
      const centerDisplay = UnitManager.fromSeconds(centerSeconds, unit);

      let err: number;
      if (safeFactor === 1 && rawBins[i].hasExplicitError) {
        err = rawBins[i].err > 0 ? rawBins[i].err : safeFloor;
      } else {
        err = ySum > 0 ? Math.max(safeFloor, Math.sqrt(ySum)) : safeFloor;
      }

      outXSeconds.push(centerSeconds);
      outX.push(centerDisplay);
      outY.push(ySum);
      outErr.push(err);

      const inside = !useFitRange || (centerSeconds >= minSec && centerSeconds <= maxSec);
      inFitRange.push(inside);
    }

    const binWidthSeconds = dataset.baseBinWidth * safeFactor;
    const binWidthDisplay = UnitManager.fromSeconds(binWidthSeconds, unit);

    return {
      x: outX,
      xSeconds: outXSeconds,
      y: outY,
      err: outErr,
      binWidth: binWidthDisplay,
      binWidthSeconds,
      rebinFactor: safeFactor,
      droppedTrailingBins,
      hasPartialTrailingBin,
      incompleteBinPolicy,
      uncertaintyFloor: safeFloor,
      inFitRange,
    };
  },
};
