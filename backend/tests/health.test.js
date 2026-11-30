/**
 * RETAILQ - Health Check Test
 * Basic smoke test to confirm the app boots and routes respond.
 */
const request = require('supertest');
const app = require('../src/app');

describe('Health Check', () => {
  it('GET / should return API running status', async () => {
    const res = await request(app).get('/');
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('GET /api/v1/health should return healthy status', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.message).toMatch(/healthy/i);
  });

  it('GET /api/v1/unknown-route should return 404', async () => {
    const res = await request(app).get('/api/v1/unknown-route');
    expect(res.statusCode).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
