/**
 * RETAILQ - AI Insights Job Registry Tests
 * The "Retrain All" job state the frontend polls.
 */
const { JobRegistry } = require('../src/modules/ai-insights/ai-insights.jobs');

const MODELS = ['sales-forecast', 'inventory', 'segmentation'];

describe('JobRegistry', () => {
  it('creates a RUNNING job with progress counters', () => {
    const registry = new JobRegistry();
    const job = registry.create(MODELS);

    expect(job.id).toBeTruthy();
    expect(job).toMatchObject({ status: 'RUNNING', total: 3, completed: 0, current: null, finishedAt: null });
    expect(registry.get(job.id)).toBe(job);
  });

  it('tracks the current model and completed count as work progresses', () => {
    const registry = new JobRegistry();
    const job = registry.create(MODELS);

    registry.markStarted(job, 'sales-forecast');
    expect(job.current).toBe('sales-forecast');

    registry.recordResult(job, 'sales-forecast', { success: true, data: {} });
    expect(job).toMatchObject({ completed: 1, current: null });
    expect(job.results['sales-forecast'].success).toBe(true);
  });

  it('finishes COMPLETED when every model succeeded', () => {
    const registry = new JobRegistry();
    const job = registry.create(['a', 'b']);
    registry.recordResult(job, 'a', { success: true });
    registry.recordResult(job, 'b', { success: true });

    expect(registry.finish(job).status).toBe('COMPLETED');
    expect(job.finishedAt).toBeTruthy();
  });

  it('finishes PARTIAL when only some models failed', () => {
    const registry = new JobRegistry();
    const job = registry.create(['a', 'b']);
    registry.recordResult(job, 'a', { success: true });
    registry.recordResult(job, 'b', { success: false, message: 'boom' });

    expect(registry.finish(job).status).toBe('PARTIAL');
  });

  it('finishes FAILED when every model failed (or none ran)', () => {
    const registry = new JobRegistry();
    const allFailed = registry.create(['a', 'b']);
    registry.recordResult(allFailed, 'a', { success: false });
    registry.recordResult(allFailed, 'b', { success: false });
    const noneRan = registry.create(['a']);

    expect(registry.finish(allFailed).status).toBe('FAILED');
    expect(registry.finish(noneRan).status).toBe('FAILED');
  });

  it('findRunning returns only a job that is still RUNNING', () => {
    const registry = new JobRegistry();
    expect(registry.findRunning()).toBeNull();

    const job = registry.create(['a']);
    expect(registry.findRunning()).toBe(job);

    registry.recordResult(job, 'a', { success: true });
    registry.finish(job);
    expect(registry.findRunning()).toBeNull();
  });

  it('evicts finished jobs after the TTL but keeps running ones', () => {
    let clock = Date.parse('2026-10-05T00:00:00Z');
    const registry = new JobRegistry({ ttlMs: 1000, now: () => clock });
    const done = registry.create(['a']);
    registry.recordResult(done, 'a', { success: true });
    registry.finish(done);
    const running = registry.create(['a']);

    clock += 5000;
    registry.evict();

    expect(registry.get(done.id)).toBeNull();
    expect(registry.get(running.id)).toBe(running);
  });

  it('caps the registry by dropping the oldest finished jobs', () => {
    let clock = Date.parse('2026-10-05T00:00:00Z');
    const registry = new JobRegistry({ maxJobs: 2, ttlMs: 1e12, now: () => clock });

    const ids = [];
    for (let i = 0; i < 4; i += 1) {
      clock += 1000;
      const job = registry.create(['a']);
      registry.recordResult(job, 'a', { success: true });
      registry.finish(job);
      ids.push(job.id);
    }

    expect(registry.jobs.size).toBeLessThan(4);
    expect(registry.get(ids[0])).toBeNull(); // oldest dropped
    expect(registry.get(ids[3])).not.toBeNull(); // newest kept
  });
});
