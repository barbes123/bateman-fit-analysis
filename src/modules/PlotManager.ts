import type { Data, Layout, Shape } from 'plotly.js';
import {
  FitResult,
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
