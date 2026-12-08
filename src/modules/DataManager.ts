import {
  HistogramDataset,
  MapDataset,
  MapSliceDataset,
  RawHistogramBin,
} from '../types/analysis';
import { PhysicsModels } from './PhysicsModels';

/** Default Poisson uncertainty floor (counts) for zero-count bins */
export const DEFAULT_UNCERTAINTY_FLOOR = 1.0;

/** Default single-bin duration (seconds) for single-column count files */
export const DEFAULT_BIN_WIDTH_SECONDS = 0.01;

/**
 * Deterministic PRNG (Mulberry32) so synthetic dummy datasets remain reproducible
 * across reloads while exhibiting realistic Poisson counting statistics.
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Sample Poisson variate using Knuth algorithm for small lambda and
 * Gaussian approximation for larger lambda (> 30).
 */
function samplePoisson(lambda: number, rand: () => number): number {
  if (lambda <= 0) return 0;
  if (lambda < 30) {
    const L = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
      k += 1;
      p *= rand();
    } while (p > L);
    return k - 1;
  }
  const u1 = Math.max(1e-12, rand());
  const u2 = rand();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * z));
}

function computePoissonError(counts: number, floor: number): number {
  const safeFloor = Math.max(1e-6, floor);
  if (counts <= 0) return safeFloor;
  return Math.max(safeFloor, Math.sqrt(counts));
}

export const DataManager = {
  /**
   * Generate a realistic dummy ROOT TH1F histogram dataset matching the
   * experimental 1-isotope Bateman nuclear decay profile:
   * - 2048 raw bins at 0.010 s width (0.00 to 20.48 s) stored immutably in seconds.
   */
  createDummyDataset(uncertaintyFloor = DEFAULT_UNCERTAINTY_FLOOR): HistogramDataset {
    const totalPoints = 2048;
    const baseBinWidth = 0.01; // 0.010 s
    const rand = createSeededRandom(20261207);

    const rebinRef = 4;
    const rawParams = {
      T12: 2.493,
      P: 1583.5 / rebinRef,
      B: 4.92,
      Tbeam: 5.0,
      Tbg: 0.0,
    };

    const centers = new Array<number>(totalPoints);
    for (let i = 0; i < totalPoints; i++) {
      centers[i] = (i + 0.5) * baseBinWidth;
    }

    const expected = PhysicsModels.bateman1Iso(centers, rawParams).total;
    const bins: RawHistogramBin[] = new Array<RawHistogramBin>(totalPoints);

    for (let i = 0; i < totalPoints; i++) {
      const counts = samplePoisson(expected[i], rand);
      bins[i] = Object.freeze({
        x: centers[i],
        y: counts,
        err: computePoissonError(counts, uncertaintyFloor),
        hasExplicitError: false,
        width: baseBinWidth,
      });
    }

    return Object.freeze({
      fileName: 'example_decay.txt',
      sourceFormat: 'synthetic-demo',
      hasExplicitTime: true,
      bins: Object.freeze(bins),
      baseBinWidth,
      totalPoints,
      xMin: 0,
      xMax: totalPoints * baseBinWidth,
      headerNotes: Object.freeze([
        'ROOT TH1F ASCII export (synthetic nuclear decay demonstration)',
        'Bins: 2048 | Base width: 0.010 s | Beam-on: 0.0–5.0 s',
      ]),
    });
  },

  /**
   * Parse an ASCII text file containing experimental histogram data.
   *
   * Format rules:
   * - Whitespace-separated and tab-separated values (also comma/semicolon tolerated).
   * - Comment lines beginning with `#` (or `//`) are ignored and preserved in headerNotes.
   * - Non-numeric column header lines (e.g. `time counts`) are skipped.
   * - 1 column (counts only): `hasExplicitTime = false`; bin centres are calculated as
   *   `timeSeconds[i] = (i + 0.5) * binWidthSeconds`.
   * - 2 columns: x = col[0] (bin centre), y = col[1] (counts), err = sqrt(y) (with floor).
   * - 3 columns: x = col[0] (bin centre), y = col[1] (counts), err = col[2] (error value).
   * - 4+ columns: binLow, binHigh, counts, error.
   *
   * All time values are stored internally in seconds in an immutable RawHistogramBin array.
   */
  parseRootAscii(
    content: string,
    fileName: string,
    uncertaintyFloor = DEFAULT_UNCERTAINTY_FLOOR,
    binWidthSeconds = DEFAULT_BIN_WIDTH_SECONDS
  ): HistogramDataset {
    const safeBinWidth =
      Number.isFinite(binWidthSeconds) && binWidthSeconds > 0
        ? binWidthSeconds
        : DEFAULT_BIN_WIDTH_SECONDS;

    const lines = content.split(/\r?\n/);
    const headerNotes: string[] = [];
    const parsedRows: number[][] = [];

    for (let idx = 0; idx < lines.length; idx++) {
      const trimmed = lines[idx].trim();
      if (!trimmed) continue;

      if (trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith(';')) {
        headerNotes.push(trimmed.replace(/^[#/;]+\s*/, ''));
        continue;
      }

      const tokens = trimmed.split(/[\s,;]+/).filter(Boolean);
      const nums = tokens.map(Number);

      if (nums.length >= 1 && nums.every((n) => Number.isFinite(n))) {
        parsedRows.push(nums);
      } else if (parsedRows.length === 0) {
        // Non-numeric text header row before data (e.g., "time counts" or "counts")
        headerNotes.push(trimmed);
      }
    }

    if (parsedRows.length < 2) {
      throw new Error(
        `Could not parse experimental ASCII data from "${fileName}". Expected at least 2 numeric data lines.`
      );
    }

    const colCount = parsedRows[0].length;
    const rawBins: RawHistogramBin[] = [];
    const hasExplicitTime = colCount >= 2;

    if (colCount >= 4) {
      for (const nums of parsedRows) {
        if (nums.length < 4) continue;
        const low = nums[0];
        const high = nums[1];
        const y = nums[2];
        const explicitErr = nums[3];
        const width = Math.abs(high - low);
        rawBins.push(
          Object.freeze({
            x: 0.5 * (low + high),
            y,
            err: explicitErr > 0 ? explicitErr : computePoissonError(y, uncertaintyFloor),
            hasExplicitError: true,
            width: width > 0 ? width : 1,
          })
        );
      }
      rawBins.sort((a, b) => a.x - b.x);
    } else if (colCount === 1) {
      // Single-column counts-only ASCII file:
      // timeSeconds[i] = (i + 0.5) * binWidthSeconds
      for (let i = 0; i < parsedRows.length; i++) {
        const y = parsedRows[i][0];
        rawBins.push(
          Object.freeze({
            x: (i + 0.5) * safeBinWidth,
            y,
            err: computePoissonError(y, uncertaintyFloor),
            hasExplicitError: false,
            width: safeBinWidth,
          })
        );
      }
    } else {
      // 2-column (x, counts) or 3-column (x, counts, error)
      const diffs: number[] = [];
      for (let i = 1; i < parsedRows.length; i++) {
        const d = parsedRows[i][0] - parsedRows[i - 1][0];
        if (d > 0) diffs.push(d);
      }
      diffs.sort((a, b) => a - b);
      const inferredWidth =
        diffs.length > 0 ? diffs[Math.floor(diffs.length / 2)] : 1;

      for (const nums of parsedRows) {
        const x = nums[0];
        const y = nums[1];
        const hasErrCol = nums.length >= 3;
        const err =
          hasErrCol && nums[2] > 0
            ? nums[2]
            : computePoissonError(y, uncertaintyFloor);
        rawBins.push(
          Object.freeze({
            x,
            y,
            err,
            hasExplicitError: hasErrCol,
            width: inferredWidth,
          })
        );
      }
      rawBins.sort((a, b) => a.x - b.x);
    }

    const baseBinWidth = rawBins[0].width;
    const xMin = hasExplicitTime ? rawBins[0].x - 0.5 * rawBins[0].width : 0;
    const xMax = hasExplicitTime
      ? rawBins[rawBins.length - 1].x + 0.5 * rawBins[rawBins.length - 1].width
      : rawBins.length * safeBinWidth;

    return Object.freeze({
      fileName,
      sourceFormat: 'root-th1f-ascii',
      hasExplicitTime,
      bins: Object.freeze(rawBins),
      baseBinWidth,
      totalPoints: rawBins.length,
      xMin,
      xMax,
      headerNotes: Object.freeze(headerNotes),
    });
  },

  /**
   * Recalculate physical time coordinates for single-column count datasets
   * using `timeSeconds[i] = (i + 0.5) * binWidthSeconds`.
   * Datasets with explicit time coordinates are returned unchanged.
   */
  resolveBinWidth(
    dataset: HistogramDataset,
    binWidthSeconds: number
  ): HistogramDataset {
    if (dataset.hasExplicitTime) {
      return dataset;
    }

    const safeBinWidth =
      Number.isFinite(binWidthSeconds) && binWidthSeconds > 0
        ? binWidthSeconds
        : DEFAULT_BIN_WIDTH_SECONDS;

    if (Math.abs(dataset.baseBinWidth - safeBinWidth) < 1e-15) {
      return dataset;
    }

    const updatedBins: RawHistogramBin[] = dataset.bins.map((bin, i) =>
      Object.freeze({
        ...bin,
        x: (i + 0.5) * safeBinWidth,
        width: safeBinWidth,
      })
    );

    return Object.freeze({
      ...dataset,
      bins: Object.freeze(updatedBins),
      baseBinWidth: safeBinWidth,
      xMin: 0,
      xMax: updatedBins.length * safeBinWidth,
    });
  },

  /**
   * Apply bin-width resolution across all slices in a MapDataset (affecting only
   * single-column slices without explicit time coordinates).
   */
  resolveMapBinWidth(mapDataset: MapDataset, binWidthSeconds: number): MapDataset {
    let changed = false;
    const nextSlices = mapDataset.slices.map((slice) => {
      const resolved = this.resolveBinWidth(slice.dataset, binWidthSeconds);
      if (resolved !== slice.dataset) {
        changed = true;
        return { ...slice, dataset: resolved };
      }
      return slice;
    });

    return changed ? { ...mapDataset, slices: nextSlices } : mapDataset;
  },

  /**
   * Export current dataset as ROOT-style ASCII text.
   */
  serializeToRootAscii(dataset: HistogramDataset): string {
    const lines = [
      `# ROOT TH1F ASCII Export: ${dataset.fileName}`,
      `# Columns: BinCenter[s]\tCounts\tError`,
    ];
    for (const bin of dataset.bins) {
      lines.push(`${bin.x.toFixed(6)}\t${bin.y}\t${bin.err.toFixed(4)}`);
    }
    return lines.join('\n');
  },

  /**
   * Create a realistic multi-histogram dataset (16 energy-gated decay spectra)
   * for 3D mapping visualization and batch Bateman analysis.
   */
  createDummyMapDataset(uncertaintyFloor = DEFAULT_UNCERTAINTY_FLOOR): MapDataset {
    const totalPoints = 1024;
    const baseBinWidth = 0.02;
    const rebinRef = 2;
    const sliceCount = 16;
    const slices: MapSliceDataset[] = [];

    const centers = new Array<number>(totalPoints);
    for (let i = 0; i < totalPoints; i++) {
      centers[i] = (i + 0.5) * baseBinWidth;
    }

    for (let sIdx = 0; sIdx < sliceCount; sIdx++) {
      const scanValue = 400 + sIdx * 50;
      const rand = createSeededRandom(20261207 + sIdx * 97);

      const z1 = (scanValue - 750) / 140;
      const z2 = (scanValue - 980) / 90;
      const amplitudeScale =
        0.28 + 0.85 * Math.exp(-0.5 * z1 * z1) + 0.32 * Math.exp(-0.5 * z2 * z2);

      const rawParams = {
        T12: 2.5 + 0.15 * Math.sin(sIdx * 0.4),
        P: (1580.0 * amplitudeScale) / rebinRef,
        B: 10.0 / rebinRef + sIdx * 0.15,
        Tbeam: 5.0,
        Tbg: 0.0,
      };

      const expected = PhysicsModels.bateman1Iso(centers, rawParams).total;
      const bins: RawHistogramBin[] = new Array<RawHistogramBin>(totalPoints);

      for (let i = 0; i < totalPoints; i++) {
        const counts = samplePoisson(expected[i], rand);
        bins[i] = Object.freeze({
          x: centers[i],
          y: counts,
          err: computePoissonError(counts, uncertaintyFloor),
          hasExplicitError: false,
          width: baseBinWidth,
        });
      }

      const sliceName = `gate_${scanValue}keV.txt`;
      slices.push({
        id: `slice-${sIdx + 1}`,
        label: `${scanValue} keV`,
        scanValue,
        dataset: Object.freeze({
          fileName: sliceName,
          sourceFormat: 'synthetic-demo',
          hasExplicitTime: true,
          bins: Object.freeze(bins),
          baseBinWidth,
          totalPoints,
          xMin: 0,
          xMax: totalPoints * baseBinWidth,
        }),
      });
    }

    return {
      name: 'example_gamma_gated_map (16 spectra)',
      scanAxisLabel: 'Gate Energy [keV]',
      slices,
    };
  },

  /**
   * Build a MapDataset from multiple user-uploaded ROOT TH1F ASCII files.
   */
  async parseMultiFileMap(
    files: FileList,
    uncertaintyFloor = DEFAULT_UNCERTAINTY_FLOOR,
    binWidthSeconds = DEFAULT_BIN_WIDTH_SECONDS
  ): Promise<MapDataset> {
    const fileArray = Array.from(files).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true })
    );
    const slices: MapSliceDataset[] = [];

    for (let i = 0; i < fileArray.length; i++) {
      const f = fileArray[i];
      const text = await f.text();
      const parsed = this.parseRootAscii(
        text,
        f.name,
        uncertaintyFloor,
        binWidthSeconds
      );
      const numericMatch = f.name.match(/(\d+(?:\.\d+)?)/);
      const scanValue = numericMatch ? Number(numericMatch[1]) : i + 1;
      slices.push({
        id: `upload-${i + 1}`,
        label: f.name,
        scanValue,
        dataset: parsed,
      });
    }

    return {
      name: `${slices.length} loaded histograms`,
      scanAxisLabel: 'Histogram Index / Gate',
      slices,
    };
  },
};
