/** Runs bounded nonlinear least-squares fits off the UI thread. */
import { FittingEngine } from '../modules/FittingEngine';
import { ModelRegistry } from '../modules/ModelRegistry';
import { ParameterState, RebinnedHistogram } from '../types/analysis';
import { LeastSquaresProgress } from '../modules/BoundedLeastSquares';

export interface FitWorkerRequest {
  type: 'RUN_FIT' | 'CANCEL_FIT';
  requestId?: number;
  payload?: {
    histogram: RebinnedHistogram;
    modelId: string;
    parameters: ParameterState[];
  };
}

let cancelRequested = false;

self.onmessage = async (event: MessageEvent<FitWorkerRequest>) => {
  const { type, payload } = event.data;
  if (type === 'CANCEL_FIT') {
    cancelRequested = true;
    return;
  }
  if (type === 'RUN_FIT' && payload) {
    cancelRequested = false;
    const model = ModelRegistry.getModel(payload.modelId);
    try {
      const result = await FittingEngine.runFit(
        payload.histogram,
        model,
        payload.parameters,
        's',
        {
          isCancelled: () => cancelRequested,
          onProgress: (progress: LeastSquaresProgress) =>
            self.postMessage({ type: 'FIT_PROGRESS', requestId: event.data.requestId, payload: progress }),
          yieldControl: () => new Promise((resolve) => setTimeout(resolve, 0)),
        }
      );
      self.postMessage({ type: 'FIT_RESULT', requestId: event.data.requestId, payload: result });
      console.log(result)
    } catch (error) {
      self.postMessage({
        type: 'FIT_ERROR',
        requestId: event.data.requestId,
        message: error instanceof Error ? error.message : 'Unexpected fitting error.',
      });
    }
  }
};
