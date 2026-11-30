/**
 * RETAILQ - AI Insights Job Registry
 * Tracks "Retrain All" runs so the HTTP request can return a job id
 * immediately and the frontend can poll for progress - the same shape the
 * Import Center and Videos pages already use - instead of holding one
 * request open for the several minutes six sequential training calls take.
 *
 * In-memory by design: a job is only meaningful while this process is
 * running it (the underlying training itself persists its results and a
 * row per run in `ml_models`). Finished jobs are evicted after a TTL, and
 * the registry is capped, so it cannot grow without bound.
 */
const { randomUUID } = require('crypto');

const JOB_TTL_MS = 60 * 60 * 1000; // keep finished jobs for 1 hour
const MAX_JOBS = 50;

class JobRegistry {
  constructor({ ttlMs = JOB_TTL_MS, maxJobs = MAX_JOBS, now = () => Date.now() } = {}) {
    this.ttlMs = ttlMs;
    this.maxJobs = maxJobs;
    this.now = now;
    this.jobs = new Map();
  }

  /** @param {string[]} models - ordered list of model keys the job will run */
  create(models) {
    this.evict();
    const job = {
      id: randomUUID(),
      status: 'RUNNING', // RUNNING | COMPLETED | PARTIAL | FAILED
      models: [...models],
      total: models.length,
      completed: 0,
      current: null,
      results: {},
      startedAt: new Date(this.now()).toISOString(),
      finishedAt: null,
    };
    this.jobs.set(job.id, job);
    return job;
  }

  get(id) {
    return this.jobs.get(id) || null;
  }

  /** The job currently RUNNING, if any (only one Retrain All at a time). */
  findRunning() {
    for (const job of this.jobs.values()) {
      if (job.status === 'RUNNING') return job;
    }
    return null;
  }

  markStarted(job, model) {
    job.current = model;
  }

  recordResult(job, model, result) {
    job.results[model] = result;
    job.completed += 1;
    job.current = null;
  }

  /** COMPLETED = all succeeded, PARTIAL = some failed, FAILED = all failed. */
  finish(job) {
    const outcomes = Object.values(job.results);
    const failures = outcomes.filter((r) => !r.success).length;
    if (!outcomes.length || failures === outcomes.length) job.status = 'FAILED';
    else if (failures > 0) job.status = 'PARTIAL';
    else job.status = 'COMPLETED';
    job.current = null;
    job.finishedAt = new Date(this.now()).toISOString();
    return job;
  }

  /** Drops finished jobs past the TTL, then the oldest finished ones beyond the cap. */
  evict() {
    const cutoff = this.now() - this.ttlMs;
    for (const [id, job] of this.jobs) {
      if (job.finishedAt && Date.parse(job.finishedAt) < cutoff) this.jobs.delete(id);
    }
    if (this.jobs.size >= this.maxJobs) {
      const finished = [...this.jobs.values()]
        .filter((j) => j.finishedAt)
        .sort((a, b) => Date.parse(a.finishedAt) - Date.parse(b.finishedAt));
      for (const job of finished) {
        if (this.jobs.size < this.maxJobs) break;
        this.jobs.delete(job.id);
      }
    }
  }
}

module.exports = { JobRegistry, registry: new JobRegistry() };
