import { ParameterState } from '../types/analysis';
import { Chi2ScanSliceInput, estimateChi2Scan, runChi2Scan } from '../modules/Chi2ScanEngine';
import { ModelRegistry } from '../modules/ModelRegistry';

type Chi2ScanWorkerRequest =
  | {
      type: 'RUN_CHI2_SCAN';
      requestId: number;
      payload: {
        modelId: string;
        parameters: ParameterState[];
        optimizeMap: boolean;
        slices: Chi2ScanSliceInput[];
      };
    }
  | { type: 'CANCEL_CHI2_SCAN'; requestId: number };

let activeRequestId: number | null = null;
let cancelRequested = false;

function collectTransferables(result: Awaited<ReturnType<typeof runChi2Scan>>): ArrayBuffer[] {
  const buffers: ArrayBuffer[] = [];
  for (const slice of result.slices) {
    if (slice.chi2.buffer instanceof ArrayBuffer) buffers.push(slice.chi2.buffer);
    if (slice.deltaChi2.buffer instanceof ArrayBuffer) buffers.push(slice.deltaChi2.buffer);
    if (slice.optimizedValues) {
      buffers.push(...Object.values(slice.optimizedValues)
        .map((values) => values.buffer)
        .filter((buffer): buffer is ArrayBuffer => buffer instanceof ArrayBuffer));
    }
  }
  return buffers;
}

self.onmessage = async (event: MessageEvent<Chi2ScanWorkerRequest>) => {
  const request = event.data;
  if (request.type === 'CANCEL_CHI2_SCAN') {
    if (request.requestId === activeRequestId) cancelRequested = true;
    return;
  }

  const { requestId, payload } = request;
  activeRequestId = requestId;
  cancelRequested = false;
  try {
    const model = ModelRegistry.getModel(payload.modelId);
    const estimate = estimateChi2Scan(payload.parameters, payload.slices.length);
    if (estimate.error) throw new Error(estimate.error);
    const totalEvaluations = estimate.totalEvaluations;
    const progressEvery = Math.max(1, Math.floor(totalEvaluations / 100));

    const result = await runChi2Scan(
      payload.slices,
      model,
      payload.parameters,
      {
        optimizeMap: payload.optimizeMap,
        isCancelled: () => cancelRequested,
        yieldControl: () => new Promise((resolve) => setTimeout(resolve, 0)),
        onProgress: (progress) => {
          const shouldReportOptimization = progress.optimizationIteration !== undefined && (
            progress.optimizationIteration % 10 === 0 ||
            progress.optimizationIteration === progress.maxIterations
          );
          const shouldReportGrid = progress.optimizationIteration === undefined && (
            progress.completedEvaluations === 1 ||
            progress.completedEvaluations % progressEvery === 0 ||
            progress.completedEvaluations === progress.totalEvaluations
          );
          if (shouldReportOptimization || shouldReportGrid) {
            self.postMessage({ type: 'CHI2_SCAN_PROGRESS', requestId, payload: progress });
          }
        },
      }
    );

    self.postMessage(
      {
        type: result.status === 'cancelled' ? 'CHI2_SCAN_CANCELLED' : 'CHI2_SCAN_RESULT',
        requestId,
        payload: result,
      },
      { transfer: collectTransferables(result) }
    );
  } catch (error) {
    self.postMessage({
      type: 'CHI2_SCAN_ERROR',
      requestId,
      message: error instanceof Error ? error.message : 'Unexpected χ² scan error.',
    });
  } finally {
    if (activeRequestId === requestId) activeRequestId = null;
    cancelRequested = false;
  }
};
