import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalysisQuery } from '../lib/aggregate';
import { DataError } from '../lib/columnar';
import type { WorkerRequest, WorkerResponse } from './data.worker';
import { workerClient } from './workerClient';

class MockWorker {
  static instances: MockWorker[] = [];
  onmessage: ((ev: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((ev: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  posted: WorkerRequest[] = [];
  terminated = false;

  constructor(_url: URL, _opts?: WorkerOptions) {
    MockWorker.instances.push(this);
  }

  postMessage(msg: WorkerRequest): void {
    this.posted.push(msg);
  }

  terminate(): void {
    this.terminated = true;
  }

  emitMessage(data: WorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<WorkerResponse>);
  }

  emitError(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }

  emitMessageError(): void {
    this.onmessageerror?.();
  }
}

const dummyQuery: AnalysisQuery = {
  period: { cyYear: 2026, pyYear: 2025, quarter: null, month: null, likeForLike: true },
  txTypes: ['Sales', 'Return Sales'],
  line: null,
  brands: [],
  items: [],
  mainTypes: [],
  drill: [],
};

describe('workerClient lifecycle and cancellation', () => {
  beforeEach(() => {
    MockWorker.instances = [];
    vi.stubGlobal('Worker', MockWorker);
  });

  afterEach(() => {
    workerClient.terminate();
    vi.unstubAllGlobals();
  });

  it('streams progress events and resolves loadUrl metadata', async () => {
    const progressEvents: number[] = [];
    const p = workerClient.loadUrl('./data/sales.json.gz', (prog) => {
      progressEvents.push(prog.ratio);
    });

    const w = MockWorker.instances[0];
    expect(w).toBeDefined();
    const req = w.posted[0] as Extract<WorkerRequest, { type: 'load-url' }>;
    expect(req.type).toBe('load-url');

    w.emitMessage({ id: req.id, type: 'progress', progress: { phase: 'directory', ratio: 0.25, rows: 0 } });
    w.emitMessage({ id: req.id, type: 'progress', progress: { phase: 'finalizing', ratio: 1, rows: 5 } });
    const mockMeta = {
      rowCount: 5,
      columns: [],
      availability: { years: [2025, 2026], monthsByYear: { 2025: [7], 2026: [7] } },
      lines: [],
      mainTypes: [],
      subTypes: [],
      distributors: [],
      territories: [],
      channels: [],
      products: [],
      transactionTypes: [],
    };
    w.emitMessage({ id: req.id, type: 'loaded', meta: mockMeta, sourceName: 'test-ds' });

    const res = await p;
    expect(progressEvents).toEqual([0.25, 1]);
    expect(res).toEqual({ meta: mockMeta, sourceName: 'test-ds' });
  });

  it('aborts superseded analyze() calls and sends cancel message for previous targetId', async () => {
    const p1 = workerClient.analyze(dummyQuery);
    const p2 = workerClient.analyze(dummyQuery);

    const w = MockWorker.instances[0];
    const req1 = w.posted[0] as Extract<WorkerRequest, { type: 'analyze' }>;
    const cancelMsg = w.posted[1] as Extract<WorkerRequest, { type: 'cancel' }>;
    const req2 = w.posted[2] as Extract<WorkerRequest, { type: 'analyze' }>;

    expect(cancelMsg.type).toBe('cancel');
    expect(cancelMsg.targetId).toBe(req1.id);
    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });

    const fakeResult = { matchedRows: 42 } as unknown as Awaited<typeof p2>;
    w.emitMessage({ id: req2.id, type: 'analyzed', result: fakeResult });
    expect(await p2).toEqual(fakeResult);
  });

  it('rejects pending requests on worker error, terminates crashed worker, and recovers on next call', async () => {
    const p1 = workerClient.analyze(dummyQuery);
    const w1 = MockWorker.instances[0];

    w1.emitError('Worker crashed OOM');
    await expect(p1).rejects.toBeInstanceOf(DataError);
    await expect(p1).rejects.toThrow('Worker crashed OOM');
    expect(w1.terminated).toBe(true);

    const p2 = workerClient.analyze(dummyQuery);
    const w2 = MockWorker.instances[1];
    expect(w2).toBeDefined();
    expect(w2).not.toBe(w1);

    const req2 = w2.posted[0] as Extract<WorkerRequest, { type: 'analyze' }>;
    const fakeResult = { matchedRows: 7 } as unknown as Awaited<typeof p2>;
    w2.emitMessage({ id: req2.id, type: 'analyzed', result: fakeResult });
    expect(await p2).toEqual(fakeResult);
  });

  it('rejects pending requests on messageerror and resets worker', async () => {
    const p = workerClient.items(dummyQuery, { level: 'subtype', value: 'Chain' });
    const w = MockWorker.instances[0];

    w.emitMessageError();
    await expect(p).rejects.toBeInstanceOf(DataError);
    expect(w.terminated).toBe(true);
  });

  it('terminate() aborts in-flight requests and allows clean re-creation', async () => {
    const p1 = workerClient.analyze(dummyQuery);
    const w1 = MockWorker.instances[0];

    workerClient.terminate();
    expect(w1.terminated).toBe(true);
    await expect(p1).rejects.toMatchObject({ name: 'AbortError' });

    const p2 = workerClient.analyze(dummyQuery);
    const w2 = MockWorker.instances[1];
    const req2 = w2.posted[0] as Extract<WorkerRequest, { type: 'analyze' }>;
    const fakeResult = { matchedRows: 1 } as unknown as Awaited<typeof p2>;
    w2.emitMessage({ id: req2.id, type: 'analyzed', result: fakeResult });
    expect(await p2).toEqual(fakeResult);
  });
});
