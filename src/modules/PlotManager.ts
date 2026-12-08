import type { Data, Layout, Shape } from 'plotly.js';
import {
  FitResult,
  Chi2ScanMetric,
  Chi2ScanResult,
  MapEvaluationResult,
  MapViewOptions,
  PhysicsModelDefinition,
  PlotVisibilityOptions,
  RebinnedHistogram,
  ResidualMode,
  TimeUnitId,
} from '../types/analysis';
import { UnitManager } from './UnitManager';

export function computeResiduals(
  histogram: RebinnedHistogram,
  binModelTotal: number[],
  mode: ResidualMode
): number[] {
  return histogram.y.map((y, idx) => {
    const f = binModelTotal[idx] ?? 0;
    const err = Math.max(1e-6, histogram.err[idx]);
    if (mode === 'raw') return y - f;
    if (mode === 'relative') return Math.abs(f) > 1e-9 ? (y - f) / f : 0;
    return (y - f) / err;
  });
}

export function getResidualAxisTitle(mode: ResidualMode): string {
  if (mode === 'raw') return 'Data − Fit';
  if (mode === 'relative') return '(Data − Fit) / Fit';
  return '(Data − Fit) / σ';
}

export interface Chi2ConfidenceInterval {
  min: number;
  max: number;
}

/** Return sampled/interpolated intervals relative to the scan's shared global minimum. */
export function getChi2ScanConfidenceIntervals(
  result: Chi2ScanResult,
  sliceIndex: number,
  sigma: 1 | 2 | 3
): Chi2ConfidenceInterval[] {
  if (result.dimensions !== 1) return [];
  const axis = result.axes[0]?.values;
  const delta = result.slices[sliceIndex]?.deltaChi2;
  const threshold = result.confidenceThresholds.find((entry) => entry.sigma === sigma)?.deltaChi2;
  if (!axis || !delta || threshold === undefined) return [];

  const intervals: Chi2ConfidenceInterval[] = [];
  let startIndex = -1;
  for (let i = 0; i <= axis.length; i++) {
    const inside = i < axis.length && Number.isFinite(delta[i]) && delta[i] <= threshold;
    if (inside && startIndex < 0) startIndex = i;
    if (!inside && startIndex >= 0) {
      const endIndex = i - 1;
      let min = axis[startIndex];
      let max = axis[endIndex];
      if (startIndex > 0 && Number.isFinite(delta[startIndex - 1])) {
        const previousDelta = delta[startIndex - 1];
        const currentDelta = delta[startIndex];
        const fraction = (threshold - previousDelta) / (currentDelta - previousDelta);
        min = axis[startIndex - 1] + fraction * (axis[startIndex] - axis[startIndex - 1]);
      }
      if (endIndex < axis.length - 1 && Number.isFinite(delta[endIndex + 1])) {
        const currentDelta = delta[endIndex];
        const nextDelta = delta[endIndex + 1];
        const fraction = (threshold - currentDelta) / (nextDelta - currentDelta);
        max = axis[endIndex] + fraction * (axis[endIndex + 1] - axis[endIndex]);
      }
      intervals.push({ min, max });
      startIndex = -1;
    }
  }
  return intervals;
}

function scanDisplayValue(result: Chi2ScanResult, axisIndex: number, value: number, unit: TimeUnitId): number {
  return result.axes[axisIndex].kind === 'time' ? UnitManager.fromSeconds(value, unit) : value;
}

function confidenceColor(sigma: number): string {
  return sigma === 1 ? '#15803d' : sigma === 2 ? '#2563eb' : '#7c3aed';
}

function buildContourCoordinates(
  xValues: number[],
  yValues: number[],
  deltaValues: Float64Array,
  nx: number,
  ny: number,
  threshold: number
): { x: Array<number | null>; y: Array<number | null> } {
  const x: Array<number | null> = [];
  const y: Array<number | null> = [];
  const valueAt = (ix: number, iy: number) => deltaValues[ix * ny + iy];

  for (let ix = 0; ix < nx - 1; ix++) {
    for (let iy = 0; iy < ny - 1; iy++) {
      const corners = [
        { x: xValues[ix], y: yValues[iy], value: valueAt(ix, iy) },
        { x: xValues[ix + 1], y: yValues[iy], value: valueAt(ix + 1, iy) },
        { x: xValues[ix + 1], y: yValues[iy + 1], value: valueAt(ix + 1, iy + 1) },
        { x: xValues[ix], y: yValues[iy + 1], value: valueAt(ix, iy + 1) },
      ];
      if (corners.some((corner) => !Number.isFinite(corner.value))) continue;

      const edges: Array<[typeof corners[number], typeof corners[number]]> = [
        [corners[0], corners[1]],
        [corners[1], corners[2]],
        [corners[2], corners[3]],
        [corners[3], corners[0]],
      ];
      const crossings: Array<{ x: number; y: number }> = [];
      for (const [a, b] of edges) {
        if ((a.value < threshold && b.value >= threshold) ||
            (b.value < threshold && a.value >= threshold)) {
          const fraction = (threshold - a.value) / (b.value - a.value);
          crossings.push({
            x: a.x + fraction * (b.x - a.x),
            y: a.y + fraction * (b.y - a.y),
          });
        }
      }

      for (let i = 0; i + 1 < crossings.length; i += 2) {
        x.push(crossings[i].x, crossings[i + 1].x, null);
        y.push(crossings[i].y, crossings[i + 1].y, null);
      }
    }
  }
  return { x, y };
}

export const PlotManager = {
  /**
   * Build coupled main histogram + residual subplot traces and layout for Plotly.js.
   */
  buildMainAndResidualFigure(
    histogram: RebinnedHistogram,
    fitResult: FitResult,
    model: PhysicsModelDefinition,
    unit: TimeUnitId,
    useFitRange: boolean,
    fitMin: number,
    fitMax: number,
    options: PlotVisibilityOptions
  ): { data: Data[]; layout: Partial<Layout> } {
    const unitSymbol = UnitManager.getSymbol(unit);
    const traces: Data[] = [];

    // 1. Experimental data with sqrt(N) error bars
    traces.push({
      x: histogram.x,
      y: histogram.y,
      error_y: {
        type: 'data',
        array: histogram.err,
        visible: options.showErrorBars,
        color: '#2563eb',
        thickness: 1.1,
        width: 2.5,
      },
      type: 'scatter',
      mode: 'markers',
      name: 'Data (√N)',
      marker: {
        color: '#1d4ed8',
        size: 4.5,
      },
      xaxis: 'x',
      yaxis: 'y',
      hovertemplate: `t: %{x:.4g} ${unitSymbol}<br>Counts: %{y:.2f}<extra>Data</extra>`,
    });

    // 2. Total theoretical curve
    if (options.showTotalFit) {
      traces.push({
        x: fitResult.curveX,
        y: fitResult.curveEval.total,
        type: 'scatter',
        mode: 'lines',
        name: 'Total fit',
        line: {
          color: '#ef4444',
          width: 2.5,
        },
        xaxis: 'x',
        yaxis: 'y',
        hovertemplate: `t: %{x:.4g} ${unitSymbol}<br>Total: %{y:.2f}<extra>Total fit</extra>`,
      });
    }

    // 3. Individual model components
    for (const comp of model.components) {
      if (options.visibleComponents[comp.id] === false) continue;
      const yComp = fitResult.curveEval.components[comp.id];
      if (!yComp) continue;
      traces.push({
        x: fitResult.curveX,
        y: yComp,
        type: 'scatter',
        mode: 'lines',
        name: comp.label,
        line: {
          color: comp.color,
          width: 1.9,
          dash: comp.dash,
        },
        xaxis: 'x',
        yaxis: 'y',
        hovertemplate: `t: %{x:.4g} ${unitSymbol}<br>${comp.label}: %{y:.2f}<extra></extra>`,
      });
    }

    // 4. Fit range legend proxy trace when enabled
    if (useFitRange && options.showFitRange) {
      traces.push({
        x: [null],
        y: [null],
        type: 'scatter',
        mode: 'markers',
        name: 'Fit range',
        marker: {
          symbol: 'square',
          size: 11,
          color: 'rgba(147, 197, 253, 0.35)',
          line: { color: '#3b82f6', width: 1.2 },
        },
        xaxis: 'x',
        yaxis: 'y',
        showlegend: true,
      });
    }

    // 5. Residuals trace on subplot (xaxis2 / yaxis2)
    const residuals = computeResiduals(
      histogram,
      fitResult.binEval.total,
      options.residualMode
    );

    const resX: number[] = [];
    const resY: number[] = [];
    for (let i = 0; i < histogram.x.length; i++) {
      if (!useFitRange || histogram.inFitRange[i]) {
        resX.push(histogram.x[i]);
        resY.push(residuals[i]);
      }
    }

    traces.push({
      x: resX,
      y: resY,
      type: 'scatter',
      mode: 'markers',
      name: 'Residuals',
      showlegend: false,
      marker: {
        color: '#1d4ed8',
        size: 4,
      },
      xaxis: 'x2',
      yaxis: 'y2',
      hovertemplate: `t: %{x:.4g} ${unitSymbol}<br>Res: %{y:.3f}<extra>Residual</extra>`,
    });

    const shapes: Partial<Shape>[] = [];
    if (useFitRange && options.showFitRange) {
      shapes.push({
        type: 'rect',
        xref: 'x',
        yref: 'paper',
        x0: fitMin,
        x1: fitMax,
        y0: 0.28,
        y1: 1,
        fillcolor: 'rgba(147, 197, 253, 0.22)',
        line: { width: 0 },
        layer: 'below',
      });
      shapes.push({
        type: 'line',
        xref: 'x',
        yref: 'paper',
        x0: fitMin,
        x1: fitMin,
        y0: 0.28,
        y1: 1,
        line: { color: '#2563eb', width: 1.2, dash: 'dash' },
      });
      shapes.push({
        type: 'line',
        xref: 'x',
        yref: 'paper',
        x0: fitMax,
        x1: fitMax,
        y0: 0.28,
        y1: 1,
        line: { color: '#2563eb', width: 1.2, dash: 'dash' },
      });
    }

    // Zero baseline in residual panel
    shapes.push({
      type: 'line',
      xref: 'x2 domain',
      yref: 'y2',
      x0: 0,
      x1: 1,
      y0: 0,
      y1: 0,
      line: { color: '#334155', width: 1 },
    });

    const xMinDomain =
      histogram.x.length > 0
        ? Math.min(histogram.x[0] - 0.5 * histogram.binWidth, useFitRange ? fitMin : Infinity)
        : 0;
    const xMaxDomain =
      histogram.x.length > 0
        ? Math.max(
            histogram.x[histogram.x.length - 1] + 0.5 * histogram.binWidth,
            useFitRange ? fitMax : -Infinity
          )
        : 20;

    const binWidthStr = `${UnitManager.formatCompact(histogram.binWidth, 3)} ${unitSymbol}`;
    const fitRangeStr = useFitRange
      ? `  ·  Fit range: [${UnitManager.formatCompact(fitMin, 3)}, ${UnitManager.formatCompact(fitMax, 3)}] ${unitSymbol}`
      : '';

    const layout: Partial<Layout> = {
      autosize: true,
      margin: { l: 64, r: 22, t: 28, b: 48 },
      paper_bgcolor: '#ffffff',
      plot_bgcolor: '#ffffff',
      font: {
        family: '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif',
        size: 12,
        color: '#0f172a',
      },
      hovermode: 'closest',
      annotations: [
        {
          xref: 'paper',
          yref: 'paper',
          x: 0,
          y: 1.035,
          xanchor: 'left',
          yanchor: 'bottom',
          showarrow: false,
          text: `Bin width: <b>${binWidthStr}</b> (rebin ×${histogram.rebinFactor})${fitRangeStr}`,
          font: { size: 11.5, color: '#334155' },
        },
      ],
      legend: {
        x: 0.98,
        y: 0.97,
        xanchor: 'right',
        yanchor: 'top',
        bgcolor: 'rgba(255, 255, 255, 0.94)',
        bordercolor: '#cbd5e1',
        borderwidth: 1,
        font: { size: 11.5 },
      },
      shapes,
      xaxis: {
        domain: [0, 1],
        anchor: 'y',
        matches: 'x2',
        showticklabels: false,
        showline: true,
        mirror: true,
        linecolor: '#475569',
        linewidth: 1,
        gridcolor: '#e2e8f0',
        zeroline: false,
        range: [xMinDomain - 0.02 * (xMaxDomain - xMinDomain), xMaxDomain + 0.02 * (xMaxDomain - xMinDomain)],
      },
      yaxis: {
        domain: [0.28, 1],
        title: { text: 'Counts', font: { size: 13.5, color: '#0f172a' } },
        type: options.yScale,
        showline: true,
        mirror: true,
        linecolor: '#475569',
        linewidth: 1,
        gridcolor: '#e2e8f0',
        zeroline: false,
        rangemode: options.yScale === 'linear' ? 'tozero' : 'normal',
      },
      xaxis2: {
        domain: [0, 1],
        anchor: 'y2',
        title: { text: `Time <i>t</i> [${unitSymbol}]`, font: { size: 13, color: '#0f172a' } },
        showline: true,
        mirror: true,
        linecolor: '#475569',
        linewidth: 1,
        gridcolor: '#e2e8f0',
        zeroline: false,
      },
      yaxis2: {
        domain: [0, 0.21],
        anchor: 'x2',
        title: { text: getResidualAxisTitle(options.residualMode), font: { size: 12, color: '#0f172a' } },
        showline: true,
        mirror: true,
        linecolor: '#475569',
        linewidth: 1,
        gridcolor: '#e2e8f0',
        zeroline: false,
        range: options.residualMode === 'standardized' ? [-4, 4] : undefined,
      },
    };

    return { data: traces, layout };
  },

  /**
   * Build dedicated Components decomposition chart.
   */
  buildComponentsFigure(
    fitResult: FitResult,
    model: PhysicsModelDefinition,
    unit: TimeUnitId
  ): { data: Data[]; layout: Partial<Layout> } {
    const unitSymbol = UnitManager.getSymbol(unit);
    const traces: Data[] = [
      {
        x: fitResult.curveX,
        y: fitResult.curveEval.total,
        type: 'scatter',
        mode: 'lines',
        name: 'Total Model',
        line: { color: '#ef4444', width: 2.5 },
      },
    ];

    for (const comp of model.components) {
      const yVals = fitResult.curveEval.components[comp.id];
      if (!yVals) continue;
      traces.push({
        x: fitResult.curveX,
        y: yVals,
        type: 'scatter',
        mode: 'lines',
        name: comp.label,
        line: { color: comp.color, width: 2, dash: comp.dash },
        fill: comp.isBackground ? 'none' : 'tozeroy',
        fillcolor: `${comp.color}14`,
      });
    }

    const layout: Partial<Layout> = {
      autosize: true,
      margin: { l: 64, r: 24, t: 28, b: 52 },
      paper_bgcolor: '#ffffff',
      plot_bgcolor: '#ffffff',
      title: {
        text: `Theoretical Component Decomposition — ${model.displayName}`,
        font: { size: 13.5, color: '#1e293b' },
      },
      xaxis: {
        title: { text: `Time <i>t</i> [${unitSymbol}]` },
        showline: true,
        mirror: true,
        linecolor: '#475569',
        gridcolor: '#e2e8f0',
      },
      yaxis: {
        title: { text: 'Counts' },
        showline: true,
        mirror: true,
        linecolor: '#475569',
        gridcolor: '#e2e8f0',
        rangemode: 'tozero',
      },
      legend: {
        x: 0.98,
        y: 0.97,
        xanchor: 'right',
        bgcolor: 'rgba(255,255,255,0.94)',
        bordercolor: '#cbd5e1',
        borderwidth: 1,
      },
    };

    return { data: traces, layout };
  },

  /**
   * Build dedicated Residuals diagnostic figure (scatter + pull histogram).
   */
  buildResidualsFigure(
    histogram: RebinnedHistogram,
    fitResult: FitResult,
    unit: TimeUnitId,
    useFitRange: boolean,
    mode: ResidualMode
  ): { data: Data[]; layout: Partial<Layout> } {
    const unitSymbol = UnitManager.getSymbol(unit);
    const allRes = computeResiduals(histogram, fitResult.binEval.total, mode);
    const resX: number[] = [];
    const resY: number[] = [];

    for (let i = 0; i < histogram.x.length; i++) {
      if (!useFitRange || histogram.inFitRange[i]) {
        resX.push(histogram.x[i]);
        resY.push(allRes[i]);
      }
    }

    const traces: Data[] = [
      {
        x: resX,
        y: resY,
        type: 'scatter',
        mode: 'markers',
        name: getResidualAxisTitle(mode),
        marker: { color: '#1d4ed8', size: 5 },
        xaxis: 'x',
        yaxis: 'y',
      },
      {
        x: resY,
        type: 'histogram',
        name: 'Distribution',
        marker: { color: '#3b82f6', line: { color: '#1d4ed8', width: 1 } },
        xaxis: 'x2',
        yaxis: 'y2',
        nbinsx: 24,
      } as Data,
    ];

    const layout: Partial<Layout> = {
      autosize: true,
      margin: { l: 64, r: 24, t: 28, b: 52 },
      paper_bgcolor: '#ffffff',
      plot_bgcolor: '#ffffff',
      showlegend: false,
      shapes: [
        {
          type: 'line',
          xref: 'x domain',
          yref: 'y',
          x0: 0,
          x1: 1,
          y0: 0,
          y1: 0,
          line: { color: '#334155', width: 1.2 },
        },
      ],
      xaxis: {
        domain: [0, 1],
        anchor: 'y',
        title: { text: `Time <i>t</i> [${unitSymbol}]` },
        showline: true,
        mirror: true,
        linecolor: '#475569',
        gridcolor: '#e2e8f0',
      },
      yaxis: {
        domain: [0.42, 1],
        anchor: 'x',
        title: { text: getResidualAxisTitle(mode) },
        showline: true,
        mirror: true,
        linecolor: '#475569',
        gridcolor: '#e2e8f0',
      },
      xaxis2: {
        domain: [0, 1],
        anchor: 'y2',
        title: { text: `${getResidualAxisTitle(mode)} Distribution` },
        showline: true,
        mirror: true,
        linecolor: '#475569',
        gridcolor: '#e2e8f0',
      },
      yaxis2: {
        domain: [0, 0.3],
        anchor: 'x2',
        title: { text: 'Frequency' },
        showline: true,
        mirror: true,
        linecolor: '#475569',
        gridcolor: '#e2e8f0',
      },
    };

    return { data: traces, layout };
  },

  /**
   * Build Matrix heatmap for Covariance or Correlation tabs.
   */
  buildMatrixHeatmap(
    names: string[],
    matrix: number[][],
    mode: 'covariance' | 'correlation'
  ): { data: Data[]; layout: Partial<Layout> } {
    const isCorr = mode === 'correlation';
    const textMatrix = matrix.map((row) =>
      row.map((v) => (isCorr ? v.toFixed(3) : v.toExponential(2)))
    );

    const trace: Data = {
      z: matrix,
      x: names,
      y: names,
      type: 'heatmap',
      colorscale: isCorr ? 'RdBu' : 'Blues',
      zmin: isCorr ? -1 : undefined,
      zmax: isCorr ? 1 : undefined,
      reversescale: isCorr,
      text: textMatrix as unknown as string[],
      texttemplate: '%{text}',
      hovertemplate: '%{y} vs %{x}<br>Value: %{z:.4g}<extra></extra>',
    };

    const layout: Partial<Layout> = {
      autosize: true,
      margin: { l: 84, r: 40, t: 36, b: 64 },
      paper_bgcolor: '#ffffff',
      plot_bgcolor: '#ffffff',
      title: {
        text: isCorr ? 'Parameter Correlation Matrix' : 'Parameter Covariance Matrix',
        font: { size: 13.5, color: '#1e293b' },
      },
      yaxis: { autorange: 'reversed' },
    };

    return { data: [trace], layout };
  },

  /**
   * Build experimental-only histogram figure for Drain mode (no model curves or residuals).
   */
  buildDrainHistogramFigure(
    histogram: RebinnedHistogram,
    unit: TimeUnitId,
    options: PlotVisibilityOptions,
    fileName: string
  ): { data: Data[]; layout: Partial<Layout> } {
    const unitSymbol = UnitManager.getSymbol(unit);
    const isStep = options.drainStyle === 'step';

    const trace: Data = {
      x: histogram.x,
      y: histogram.y,
      error_y: options.showErrorBars
        ? {
            type: 'data',
            array: histogram.err,
            visible: true,
            color: '#2563eb',
            thickness: 1.1,
            width: 2.5,
          }
        : undefined,
      type: 'scatter',
      mode: isStep ? 'lines' : 'markers',
      name: 'Experimental Data (√N)',
      line: isStep
        ? {
            color: '#1d4ed8',
            width: 1.6,
            shape: 'hvh',
          }
        : undefined,
      marker: !isStep
        ? {
            color: '#1d4ed8',
            size: 4.5,
          }
        : undefined,
      hovertemplate: `t: %{x:.4g} ${unitSymbol}<br>Counts: %{y:.2f}<extra>Data</extra>`,
    };

    const binWidthStr = `${UnitManager.formatCompact(histogram.binWidth, 3)} ${unitSymbol}`;
    const xMinEdge =
      histogram.x.length > 0 ? histogram.x[0] - 0.5 * histogram.binWidth : 0;
    const xMaxEdge =
      histogram.x.length > 0
        ? histogram.x[histogram.x.length - 1] + 0.5 * histogram.binWidth
        : 10;
    const xSpan = Math.max(1e-12, xMaxEdge - xMinEdge);

    const layout: Partial<Layout> = {
      autosize: true,
      margin: { l: 64, r: 24, t: 44, b: 52 },
      paper_bgcolor: '#ffffff',
      plot_bgcolor: '#ffffff',
      font: {
        family: '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif',
        size: 12,
        color: '#0f172a',
      },
      title: {
        text: `Experimental Histogram — ${fileName} (Drain Mode) · Bin width: ${binWidthStr}`,
        font: { size: 13, color: '#1e293b' },
      },
      showlegend: true,
      legend: {
        x: 0.98,
        y: 0.97,
        xanchor: 'right',
        yanchor: 'top',
        bgcolor: 'rgba(255, 255, 255, 0.94)',
        bordercolor: '#cbd5e1',
        borderwidth: 1,
      },
      xaxis: {
        title: { text: `Time <i>t</i> [${unitSymbol}]`, font: { size: 13 } },
        showline: true,
        mirror: true,
        linecolor: '#475569',
        gridcolor: '#e2e8f0',
        zeroline: false,
        range: [xMinEdge - 0.015 * xSpan, xMaxEdge + 0.015 * xSpan],
      },
      yaxis: {
        title: { text: 'Counts', font: { size: 13.5 } },
        type: options.yScale,
        showline: true,
        mirror: true,
        linecolor: '#475569',
        gridcolor: '#e2e8f0',
        zeroline: false,
        rangemode: options.yScale === 'linear' ? 'tozero' : 'normal',
      },
    };

    return { data: [trace], layout };
  },

  /**
   * Build 3D Map figure (Surface, 2D Heatmap, or 3D Waterfall) for multi-histogram mapping.
   */
  buildMap3DFigure(
    mapResult: MapEvaluationResult,
    scanAxisLabel: string,
    unit: TimeUnitId,
    mapOptions: MapViewOptions,
    residualMode: ResidualMode
  ): { data: Data[]; layout: Partial<Layout> } {
    const unitSymbol = UnitManager.getSymbol(unit);
    const slices = mapResult.slices;
    if (slices.length === 0) {
      return { data: [], layout: { title: { text: 'No histograms loaded' } } };
    }

    const xGrid = slices[0].rebinned.x;
    const yGrid = slices.map((s) => s.scanValue);

    const zTitle =
      mapOptions.zMetric === 'model'
        ? 'Theoretical Model'
        : mapOptions.zMetric === 'residuals'
          ? getResidualAxisTitle(residualMode)
          : 'Counts';

    const zMatrix: number[][] = slices.map((slice) => {
      if (mapOptions.zMetric === 'model') {
        return slice.fitResult.binEval.total;
      }
      if (mapOptions.zMetric === 'residuals') {
        return computeResiduals(
          slice.rebinned,
          slice.fitResult.binEval.total,
          residualMode
        );
      }
      return slice.rebinned.y;
    });

    if (mapOptions.plotType === 'heatmap') {
      const trace: Data = {
        x: xGrid,
        y: yGrid,
        z: zMatrix,
        type: 'heatmap',
        colorscale: mapOptions.colorscale,
        colorbar: { title: { text: zTitle, side: 'right' } },
        hovertemplate: `t: %{x:.4g} ${unitSymbol}<br>${scanAxisLabel}: %{y}<br>${zTitle}: %{z:.2f}<extra></extra>`,
      };

      return {
        data: [trace],
        layout: {
          autosize: true,
          margin: { l: 72, r: 24, t: 36, b: 54 },
          paper_bgcolor: '#ffffff',
          plot_bgcolor: '#ffffff',
          title: {
            text: `2D Intensity Map — ${zTitle} vs Time & ${scanAxisLabel}`,
            font: { size: 13.5, color: '#1e293b' },
          },
          xaxis: {
            title: { text: `Time <i>t</i> [${unitSymbol}]` },
            showline: true,
            mirror: true,
            linecolor: '#475569',
          },
          yaxis: {
            title: { text: scanAxisLabel },
            showline: true,
            mirror: true,
            linecolor: '#475569',
          },
        },
      };
    }

    if (mapOptions.plotType === 'waterfall') {
      const traces: Data[] = slices.map((slice, idx) => {
        const isSelected = idx === mapOptions.selectedSliceIndex;
        return {
          x: slice.rebinned.x,
          y: slice.rebinned.x.map(() => slice.scanValue),
          z: zMatrix[idx],
          type: 'scatter3d',
          mode: 'lines',
          name: slice.label,
          line: {
            color: isSelected ? '#dc2626' : '#2563eb',
            width: isSelected ? 4.5 : 2,
          },
          opacity: isSelected ? 1 : 0.72,
          hovertemplate: `Slice: ${slice.label}<br>t: %{x:.4g} ${unitSymbol}<br>${zTitle}: %{z:.2f}<extra></extra>`,
        };
      });

      return {
        data: traces,
        layout: {
          autosize: true,
          margin: { l: 10, r: 10, t: 36, b: 10 },
          paper_bgcolor: '#ffffff',
          showlegend: false,
          title: {
            text: `3D Waterfall Map — ${zTitle} (${slices.length} spectra)`,
            font: { size: 13.5, color: '#1e293b' },
          },
          scene: {
            xaxis: { title: { text: `Time [${unitSymbol}]` } },
            yaxis: { title: { text: scanAxisLabel } },
            zaxis: { title: { text: zTitle } },
            camera: { eye: { x: 1.55, y: -1.65, z: 0.95 } },
          },
        },
      };
    }

    // Default: 3D Surface
    const surfaceTrace: Data = {
      x: xGrid,
      y: yGrid,
      z: zMatrix,
      type: 'surface',
      colorscale: mapOptions.colorscale,
      colorbar: { title: { text: zTitle, side: 'right' } },
      hovertemplate: `t: %{x:.4g} ${unitSymbol}<br>${scanAxisLabel}: %{y}<br>${zTitle}: %{z:.2f}<extra></extra>`,
    };

    return {
      data: [surfaceTrace],
      layout: {
        autosize: true,
        margin: { l: 12, r: 12, t: 36, b: 12 },
        paper_bgcolor: '#ffffff',
        title: {
          text: `3D Decay Surface Map — ${zTitle} (${slices.length} histograms)`,
          font: { size: 13.5, color: '#1e293b' },
        },
        scene: {
          xaxis: { title: { text: `Time [${unitSymbol}]` } },
          yaxis: { title: { text: scanAxisLabel } },
          zaxis: { title: { text: zTitle } },
          camera: { eye: { x: 1.5, y: -1.6, z: 0.95 } },
        },
      },
    };
  },

  /**
   * Build multi-histogram summary profile (Peak Counts & Reduced Chi2 vs Scan Coordinate).
   */
  buildParameterMapFigure(
    mapResult: MapEvaluationResult,
    scanAxisLabel: string
  ): { data: Data[]; layout: Partial<Layout> } {
    const scanVals = mapResult.slices.map((s) => s.scanValue);
    const peakCounts = mapResult.slices.map((s) => s.peakCounts);
    const totalCounts = mapResult.slices.map((s) => s.totalCounts);

    const traces: Data[] = [
      {
        x: scanVals,
        y: peakCounts,
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Peak Bin Counts',
        line: { color: '#1d4ed8', width: 2 },
        marker: { size: 6, color: '#1d4ed8' },
        yaxis: 'y',
      },
      {
        x: scanVals,
        y: totalCounts,
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Integrated Counts',
        line: { color: '#16a34a', width: 2, dash: 'dash' },
        marker: { size: 5.5, color: '#16a34a' },
        yaxis: 'y2',
      },
    ];

    const layout: Partial<Layout> = {
      autosize: true,
      margin: { l: 64, r: 68, t: 36, b: 52 },
      paper_bgcolor: '#ffffff',
      plot_bgcolor: '#ffffff',
      title: {
        text: `Histogram Yield Profile vs ${scanAxisLabel}`,
        font: { size: 13.5, color: '#1e293b' },
      },
      legend: {
        x: 0.02,
        y: 0.97,
        bgcolor: 'rgba(255,255,255,0.92)',
        bordercolor: '#cbd5e1',
        borderwidth: 1,
      },
      xaxis: {
        title: { text: scanAxisLabel },
        showline: true,
        mirror: true,
        linecolor: '#475569',
        gridcolor: '#e2e8f0',
      },
      yaxis: {
        title: { text: 'Peak Counts / Bin', font: { color: '#1d4ed8' } },
        showline: true,
        linecolor: '#475569',
        gridcolor: '#e2e8f0',
        rangemode: 'tozero',
      },
      yaxis2: {
        title: { text: 'Integrated Counts', font: { color: '#16a34a' } },
        overlaying: 'y',
        side: 'right',
        showline: true,
        linecolor: '#475569',
        rangemode: 'tozero',
      },
    };

    return { data: traces, layout };
  },
};

export function buildChi2Scan1DFigure(
  result: Chi2ScanResult,
  sliceIndex: number,
  metric: Chi2ScanMetric,
  confidenceSigma: 1 | 2 | 3,
  unit: TimeUnitId
): { data: Data[]; layout: Partial<Layout> } {
  const axis = result.axes[0];
  const slice = result.slices[sliceIndex];
  if (!axis || !slice || result.dimensions !== 1) {
    return { data: [], layout: { title: { text: 'No 1D χ² scan data' } } };
  }
  const xValues = axis.values.map((value) => scanDisplayValue(result, 0, value, unit));
  const yValues = Array.from(metric === 'chi2' ? slice.chi2 : slice.deltaChi2);
  const reference = metric === 'chi2' ? result.globalMinimum?.chi2 : 0;
  const shapes: Partial<Shape>[] = [];

  for (const threshold of [...result.confidenceThresholds].sort((a, b) => b.sigma - a.sigma)) {
    const fill = threshold.sigma === 1
      ? 'rgba(21,128,61,0.12)'
      : threshold.sigma === 2
        ? 'rgba(37,99,235,0.08)'
        : 'rgba(124,58,237,0.05)';
    for (const interval of getChi2ScanConfidenceIntervals(result, sliceIndex, threshold.sigma)) {
      shapes.push({
        type: 'rect', xref: 'x', yref: 'paper',
        x0: scanDisplayValue(result, 0, interval.min, unit),
        x1: scanDisplayValue(result, 0, interval.max, unit),
        y0: 0, y1: 1, fillcolor: fill, line: { width: 0 }, layer: 'below',
      });
    }
  }
  if (reference !== undefined && Number.isFinite(reference)) {
    shapes.push({
      type: 'line', xref: 'paper', yref: 'y', x0: 0, x1: 1,
      y0: reference, y1: reference,
      line: { color: '#b91c1c', width: 2, dash: 'dash' },
    });
    for (const threshold of result.confidenceThresholds) {
      shapes.push({
        type: 'line', xref: 'paper', yref: 'y', x0: 0, x1: 1,
        y0: reference + threshold.deltaChi2,
        y1: reference + threshold.deltaChi2,
        line: {
          color: confidenceColor(threshold.sigma),
          width: threshold.sigma === confidenceSigma ? 2 : 1,
          dash: threshold.sigma === confidenceSigma ? 'solid' : 'dot',
        },
      });
    }
  }
  if (result.globalMinimum) {
    const globalX = result.globalMinimum.parameterValues[axis.name];
    shapes.push({
      type: 'line', xref: 'x', yref: 'paper',
      x0: scanDisplayValue(result, 0, globalX, unit),
      x1: scanDisplayValue(result, 0, globalX, unit),
      y0: 0, y1: 1,
      line: { color: '#b91c1c', width: 1.5, dash: 'dash' },
    });
  }

  const data: Data[] = [{
    type: 'scatter', mode: 'lines+markers',
    name: metric === 'chi2' ? 'χ²' : 'Δχ²',
    x: xValues,
    y: yValues.map((value) => Number.isFinite(value) ? value : null),
    line: { color: '#1d4ed8', width: 2 },
    marker: { size: 5, color: '#1d4ed8' },
    hovertemplate: `${axis.label}: %{x:.5g}<br>${metric === 'chi2' ? 'χ²' : 'Δχ²'}: %{y:.6g}<extra></extra>`,
  }];
  if (result.globalMinimum?.sliceIndex === sliceIndex) {
    const index = result.globalMinimum.gridIndex;
    data.push({
      type: 'scatter', mode: 'markers', name: 'Global minimum',
      x: [scanDisplayValue(result, 0, axis.values[index], unit)],
      y: [metric === 'chi2' ? result.globalMinimum.chi2 : 0],
      marker: { symbol: 'star', size: 13, color: '#b91c1c', line: { color: '#ffffff', width: 1 } },
      hovertemplate: `Global minimum<br>χ²: ${result.globalMinimum.chi2.toPrecision(6)}<extra></extra>`,
    });
  }
  const symbol = axis.kind === 'time' ? UnitManager.getSymbol(unit) : axis.unit;
  return {
    data,
    layout: {
      autosize: true, margin: { l: 68, r: 22, t: 42, b: 62 },
      paper_bgcolor: '#ffffff', plot_bgcolor: '#ffffff',
      title: { text: `${metric === 'chi2' ? 'χ²' : 'Δχ²'} Scan — ${slice.label}`, font: { size: 14, color: '#1e293b' } },
      showlegend: true, legend: { orientation: 'h', y: 1.08 },
      xaxis: { title: { text: `${axis.label} [${symbol}]` }, showline: true, mirror: true, linecolor: '#475569', gridcolor: '#e2e8f0' },
      yaxis: { title: { text: metric === 'chi2' ? 'χ²' : 'Δχ² (global reference)' }, showline: true, mirror: true, linecolor: '#475569', gridcolor: '#e2e8f0', rangemode: 'tozero' },
      shapes,
    },
  };
}

export function buildChi2Scan2DFigure(
  result: Chi2ScanResult,
  sliceIndex: number,
  metric: Chi2ScanMetric,
  confidenceSigma: 1 | 2 | 3,
  unit: TimeUnitId
): { data: Data[]; layout: Partial<Layout> } {
  const slice = result.slices[sliceIndex];
  if (!slice || result.dimensions !== 2) {
    return { data: [], layout: { title: { text: 'No 2D χ² scan data' } } };
  }
  const xAxis = result.axes[0];
  const yAxis = result.axes[1];
  const nx = xAxis.values.length;
  const ny = yAxis.values.length;
  const x = xAxis.values.map((value) => scanDisplayValue(result, 0, value, unit));
  const y = yAxis.values.map((value) => scanDisplayValue(result, 1, value, unit));
  const source = metric === 'chi2' ? slice.chi2 : slice.deltaChi2;
  // Engine flattening is row-major with the last scan axis changing fastest.
  // Plotly heatmap rows are y values, so transpose while creating z.
  const z = Array.from({ length: ny }, (_, iy) =>
    Array.from({ length: nx }, (_, ix) => {
      const value = source[ix * ny + iy];
      return Number.isFinite(value) ? value : null;
    })
  );
  const data: Data[] = [{
    type: 'heatmap', x, y, z,
    colorscale: 'Viridis',
    colorbar: { title: { text: metric === 'chi2' ? 'χ²' : 'Δχ²' } },
    hovertemplate: `${xAxis.label}: %{x:.5g}<br>${yAxis.label}: %{y:.5g}<br>${metric === 'chi2' ? 'χ²' : 'Δχ²'}: %{z:.6g}<extra></extra>`,
  }];

  for (const threshold of result.confidenceThresholds) {
    const contour = buildContourCoordinates(x, y, slice.deltaChi2, nx, ny, threshold.deltaChi2);
    data.push({
      type: 'scatter', mode: 'lines',
      name: `${threshold.sigma}σ Δχ² = ${threshold.deltaChi2}`,
      x: contour.x, y: contour.y,
      line: {
        color: confidenceColor(threshold.sigma),
        width: threshold.sigma === confidenceSigma ? 3 : 1.5,
        dash: threshold.sigma === confidenceSigma ? 'solid' : 'dot',
      },
      hoverinfo: 'skip',
    });
  }
  if (result.globalMinimum?.sliceIndex === sliceIndex) {
    data.push({
      type: 'scatter', mode: 'markers',
      name: `Global minimum (${result.globalMinimum.sliceId})`,
      x: [scanDisplayValue(result, 0, result.globalMinimum.parameterValues[xAxis.name], unit)],
      y: [scanDisplayValue(result, 1, result.globalMinimum.parameterValues[yAxis.name], unit)],
      marker: { symbol: 'x', size: 12, color: '#b91c1c', line: { width: 2 } },
      hovertemplate: 'Global minimum coordinates<extra></extra>',
    });
  }

  const xSymbol = xAxis.kind === 'time' ? UnitManager.getSymbol(unit) : xAxis.unit;
  const ySymbol = yAxis.kind === 'time' ? UnitManager.getSymbol(unit) : yAxis.unit;
  return {
    data,
    layout: {
      autosize: true, margin: { l: 80, r: 28, t: 42, b: 66 },
      paper_bgcolor: '#ffffff', plot_bgcolor: '#ffffff',
      title: { text: `${metric === 'chi2' ? 'χ²' : 'Δχ²'} Scan — ${slice.label}`, font: { size: 14, color: '#1e293b' } },
      xaxis: { title: { text: `${xAxis.label} [${xSymbol}]` }, showline: true, mirror: true, linecolor: '#475569', gridcolor: '#e2e8f0' },
      yaxis: { title: { text: `${yAxis.label} [${ySymbol}]` }, showline: true, mirror: true, linecolor: '#475569', gridcolor: '#e2e8f0' },
    },
  };
}

export function buildChi2Scan3DFigure(
  result: Chi2ScanResult,
  sliceIndex: number,
  confidenceSigma: 1 | 2 | 3,
  unit: TimeUnitId
): { data: Data[]; layout: Partial<Layout> } {
  const slice = result.slices[sliceIndex];
  if (!slice || result.dimensions !== 3) {
    return { data: [], layout: { title: { text: 'No 3D χ² scan data' } } };
  }
  const axes = result.axes;
  const [nx, ny, nz] = result.gridShape;
  if (!axes[0] || !axes[1] || !axes[2] || slice.deltaChi2.length !== nx * ny * nz) {
    return { data: [], layout: { title: { text: 'Incomplete 3D χ² scan data' } } };
  }
  const x: number[] = [];
  const y: number[] = [];
  const z: number[] = [];
  const values: Array<number | null> = [];
  for (let ix = 0; ix < nx; ix++) {
    for (let iy = 0; iy < ny; iy++) {
      for (let iz = 0; iz < nz; iz++) {
        const index = ix * ny * nz + iy * nz + iz;
        x.push(scanDisplayValue(result, 0, axes[0].values[ix], unit));
        y.push(scanDisplayValue(result, 1, axes[1].values[iy], unit));
        z.push(scanDisplayValue(result, 2, axes[2].values[iz], unit));
        values.push(Number.isFinite(slice.deltaChi2[index]) ? slice.deltaChi2[index] : null);
      }
    }
  }

  const hasVolumeGrid = nx > 1 && ny > 1 && nz > 1;
  const data: Data[] = hasVolumeGrid ? result.confidenceThresholds.map((threshold) => {
    const band = Math.max(1e-6, threshold.deltaChi2 * 1e-5);
    // @types/plotly.js omits the isosurface-specific array type for `value`.
    return {
      type: 'isosurface',
      name: `${threshold.sigma}σ Δχ² = ${threshold.deltaChi2}`,
      x, y, z, value: values,
      isomin: Math.max(0, threshold.deltaChi2 - band),
      isomax: threshold.deltaChi2 + band,
      surface: { count: 1, show: true },
      caps: { x: { show: false }, y: { show: false }, z: { show: false } },
      colorscale: [[0, confidenceColor(threshold.sigma)], [1, confidenceColor(threshold.sigma)]],
      showscale: false,
      opacity: threshold.sigma === confidenceSigma ? 0.62 : 0.3,
      hovertemplate: `Δχ²: %{value:.5g}<extra>${threshold.sigma}σ confidence</extra>`,
    } as unknown as Data;
  }) : [{
    type: 'scatter3d', mode: 'markers', name: 'Δχ² grid points',
    x, y, z,
    marker: {
      size: 4, color: values as unknown as number[], colorscale: 'Viridis',
      showscale: true, colorbar: { title: { text: 'Δχ²' } },
    },
    hovertemplate: `Δχ²: %{marker.color:.5g}<extra>Grid point</extra>`,
  }];

  const minimum = result.globalMinimum;
  if (minimum?.sliceIndex === sliceIndex) {
    data.push({
      type: 'scatter3d', mode: 'markers', name: 'Global minimum',
      x: [scanDisplayValue(result, 0, minimum.parameterValues[axes[0].name], unit)],
      y: [scanDisplayValue(result, 1, minimum.parameterValues[axes[1].name], unit)],
      z: [scanDisplayValue(result, 2, minimum.parameterValues[axes[2].name], unit)],
      marker: { symbol: 'diamond', size: 7, color: '#b91c1c', line: { color: '#ffffff', width: 1 } },
      hovertemplate: `Global minimum<br>χ²: ${minimum.chi2.toPrecision(6)}<extra></extra>`,
    });
  }

  const axisTitle = (index: number) => {
    const axis = axes[index];
    const symbol = axis.kind === 'time' ? UnitManager.getSymbol(unit) : axis.unit;
    return `${axis.label} [${symbol}]`;
  };
  return {
    data,
    layout: {
      autosize: true, margin: { l: 0, r: 0, t: 42, b: 0 },
      paper_bgcolor: '#ffffff',
      title: {
        text: `3D Δχ² Scan — ${slice.label}${hasVolumeGrid ? '' : ' (grid points)'}`,
        font: { size: 14, color: '#1e293b' },
      },
      showlegend: true, legend: { orientation: 'h', y: 1.08 },
      scene: {
        xaxis: { title: { text: axisTitle(0) } },
        yaxis: { title: { text: axisTitle(1) } },
        zaxis: { title: { text: axisTitle(2) } },
        camera: { eye: { x: 1.55, y: -1.6, z: 1.05 } },
      },
    },
  };
}
