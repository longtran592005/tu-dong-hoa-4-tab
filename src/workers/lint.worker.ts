import { analyzeProject, type LintOptions } from '../lib/lint';
import type { Project } from '../types';

interface LintRequest {
  project: Project;
  options?: LintOptions;
}

const post = (self as unknown as { postMessage: (message: unknown) => void }).postMessage;

self.addEventListener('message', (event: MessageEvent<LintRequest>) => {
  try {
    const result = analyzeProject(event.data.project, event.data.options);
    post({ ok: true, result });
  } catch (error) {
    post({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
});
