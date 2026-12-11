import { analyzeProject, type LintOptions, type LintResult } from './lint';
import type { Project } from '../types';

interface WorkerResponse {
  ok: boolean;
  result?: LintResult;
  error?: string;
}

/**
 * Chạy kiểm lỗi trong Web Worker để giao diện không bị treo.
 * Nếu môi trường không có Worker (ví dụ lúc kiểm thử), chạy trực tiếp.
 */
export function runLintInWorker(
  project: Project,
  options?: LintOptions,
): Promise<LintResult> {
  if (typeof Worker === 'undefined') {
    return Promise.resolve(analyzeProject(project, options));
  }
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('../workers/lint.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      fn();
    };
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const data = event.data;
      if (data.ok && data.result) {
        finish(() => resolve(data.result as LintResult));
      } else {
        finish(() => reject(new Error(data.error ?? 'Worker kiểm lỗi trả về lỗi.')));
      }
    };
    worker.onerror = (event) => {
      finish(() =>
        reject(new Error(event.message || 'Không chạy được Web Worker kiểm lỗi.')),
      );
    };
    worker.postMessage({ project, options });
  });
}
