import { runBatch } from './batch';
import type { Model } from './types';

self.onmessage = (ev: MessageEvent<{ model: Model; runs: number }>) => {
  const { model, runs } = ev.data;
  try {
    const result = runBatch(model, runs, (done) => self.postMessage({ type: 'progress', done }));
    self.postMessage({ type: 'done', result });
  } catch (e) {
    self.postMessage({ type: 'error', message: (e as Error).message });
  }
};
