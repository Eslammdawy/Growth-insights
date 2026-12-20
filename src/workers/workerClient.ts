/**
 * Promise wrapper around `data.worker.ts` with progress callbacks.
 */
import {
  AllLevelsItemsResult,
  AnalysisQuery,
  AnalysisResult,
  DatasetMeta,
  GroupRow,
  ItemTarget,
  Level,
} from '../lib/aggregate';
import { DataError, DataErrorKind } from '../lib/columnar';
import { ParseProgress } from '../lib/parse';
import type { WorkerRequest, WorkerResponse } from './data.worker';

type Pending = {
  resolve: (val: unknown) => void;
  reject: (err: Error) => void;
  onProgress?: (p: ParseProgress) => void;
};

type WorkerPayload =
  | { type: 'load-url'; url: string }
  | { type: 'load-file'; file: File }
  | { type: 'analyze'; query: AnalysisQuery }
  | { type: 'items'; query: AnalysisQuery; target: ItemTarget }
  | { type: 'all-levels-items'; query: AnalysisQuery; levels?: Level[] };

class DataWorkerClient {
  private worker: Worker | null = null;
  private seq = 1;
  private pending = new Map<number, Pending>();
  private currentAnalyzeId: number | null = null;

  private handleWorkerFailure(message: string): void {
    const err = new DataError('format', message);
    for (const p of this.pending.values()) {
      p.reject(err);
    }
    this.pending.clear();
    this.currentAnalyzeId = null;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./data.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        const msg = ev.data;
        const p = this.pending.get(msg.id);
        if (!p) return;
        if (msg.type === 'progress') {
          p.onProgress?.(msg.progress);
          return;
        }
        this.pending.delete(msg.id);
        if (msg.type === 'error') {
          p.reject(new DataError((msg.kind as DataErrorKind) ?? 'format', msg.message, msg.details ?? []));
        } else if (msg.type === 'loaded') {
          p.resolve({ meta: msg.meta, sourceName: msg.sourceName });
        } else if (msg.type === 'analyzed') {
          p.resolve(msg.result);
        } else if (msg.type === 'items') {
          p.resolve(msg.rows);
        } else if (msg.type === 'all-levels-items') {
          p.resolve(msg.itemsByLevel);
        } else if (msg.type === 'cancelled') {
          p.reject(new DOMException('Aborted', 'AbortError'));
        }
      };
      this.worker.onerror = (ev: ErrorEvent) => {
        this.handleWorkerFailure(ev.message || 'Data worker crashed unexpectedly.');
      };
      this.worker.onmessageerror = () => {
        this.handleWorkerFailure('Failed to deserialize message from data worker.');
      };
    }
    return this.worker;
  }

  terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    const err = new DOMException('Worker terminated', 'AbortError');
    for (const p of this.pending.values()) {
      p.reject(err);
    }
    this.pending.clear();
    this.currentAnalyzeId = null;
  }

  private call<T>(req: WorkerPayload, onProgress?: (p: ParseProgress) => void): Promise<T> {
    const w = this.ensureWorker();
    const id = this.seq++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: (val) => resolve(val as T), reject, onProgress });
      w.postMessage({ ...req, id } as WorkerRequest);
    });
  }

  loadUrl(url: string, onProgress?: (p: ParseProgress) => void): Promise<{ meta: DatasetMeta; sourceName: string }> {
    const base =
      typeof document !== 'undefined' && document.baseURI
        ? document.baseURI
        : typeof window !== 'undefined'
          ? window.location.href
          : undefined;
    const resolvedUrl = base ? new URL(url, base).href : url;
    return this.call({ type: 'load-url', url: resolvedUrl }, onProgress);
  }

  loadFile(file: File, onProgress?: (p: ParseProgress) => void): Promise<{ meta: DatasetMeta; sourceName: string }> {
    return this.call({ type: 'load-file', file }, onProgress);
  }

  analyze(query: AnalysisQuery): Promise<AnalysisResult> {
    const w = this.ensureWorker();
    if (this.currentAnalyzeId !== null) {
      const prevId = this.currentAnalyzeId;
      const prevPending = this.pending.get(prevId);
      if (prevPending) {
        prevPending.reject(new DOMException('Aborted', 'AbortError'));
        this.pending.delete(prevId);
      }
      w.postMessage({ id: this.seq++, type: 'cancel', targetId: prevId } as WorkerRequest);
    }
    const id = this.seq++;
    this.currentAnalyzeId = id;
    return new Promise<AnalysisResult>((resolve, reject) => {
      this.pending.set(id, {
        resolve: (val) => {
          if (this.currentAnalyzeId === id) this.currentAnalyzeId = null;
          resolve(val as AnalysisResult);
        },
        reject: (err) => {
          if (this.currentAnalyzeId === id) this.currentAnalyzeId = null;
          reject(err);
        },
      });
      w.postMessage({ id, type: 'analyze', query } as WorkerRequest);
    });
  }

  /** Item breakdown of one table row. */
  items(query: AnalysisQuery, target: ItemTarget): Promise<GroupRow[]> {
    return this.call({ type: 'items', query, target });
  }

  /** Item breakdowns for all rows across multiple levels in one worker pass. */
  allLevelsItems(query: AnalysisQuery, levels?: Level[]): Promise<AllLevelsItemsResult> {
    return this.call({ type: 'all-levels-items', query, levels });
  }
}

export const workerClient = new DataWorkerClient();
