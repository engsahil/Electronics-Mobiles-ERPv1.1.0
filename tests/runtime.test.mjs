import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import {
  createKvRestAdapter,
  createMemoryStatusAdapter,
  getConfiguredStatusAdapter,
  normalizeStatusState,
  validateStatusUpdate,
  verifyAdminAuthorization,
  MAX_MESSAGE_LENGTH,
} from '../api/_statusStore.js';
import { createStatusHandler } from '../api/status.js';
import { createAdminStatusHandler } from '../api/admin/status.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEST_SECRET = 'test-admin-secret-at-least-16-chars';

function mockReq({ method = 'GET', headers = {}, body = undefined } = {}) {
  const req = body !== undefined && typeof body === 'string'
    ? Readable.from([Buffer.from(body)])
    : Readable.from([]);
  req.method = method;
  req.headers = headers;
  if (body !== undefined && typeof body !== 'string') {
    req.body = body;
  }
  return req;
}

function mockRes() {
  const headers = {};
  let raw = '';
  return {
    statusCode: 200,
    headers,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    end(chunk = '') { raw += String(chunk); },
    json() { return raw ? JSON.parse(raw) : null; },
    raw() { return raw; },
  };
}

/* ---------------- _statusStore unit tests ---------------- */

test('normalizeStatusState defaults safely and sanitizes fields', () => {
  assert.deepEqual(normalizeStatusState(null, false), {
    status: 'ACTIVE',
    message: '',
    updatedAt: null,
    updatedBy: null,
    configured: false,
  });

  const normalized = normalizeStatusState(
    {
      status: 'PAUSED',
      message: 'x'.repeat(MAX_MESSAGE_LENGTH + 50),
      updatedAt: '2026-12-28T00:00:00.000Z',
      updatedBy: 'Owner',
    },
    true,
  );
  assert.equal(normalized.status, 'PAUSED');
  assert.equal(normalized.message.length, MAX_MESSAGE_LENGTH);
  assert.equal(normalized.configured, true);

  assert.equal(normalizeStatusState({ status: 'UNKNOWN' }, true).status, 'ACTIVE');
});

test('validateStatusUpdate accepts ACTIVE/PAUSED and rejects invalid input', () => {
  assert.equal(validateStatusUpdate(null).ok, false);
  assert.equal(validateStatusUpdate([]).ok, false);
  assert.equal(validateStatusUpdate({ status: 'MAINTENANCE' }).ok, false);
  assert.equal(validateStatusUpdate({}).ok, false);

  const ok = validateStatusUpdate({ status: 'PAUSED', message: '  Scheduled upgrade  ', updatedBy: '  Admin  ' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.status, 'PAUSED');
  assert.equal(ok.value.message, 'Scheduled upgrade');
  assert.equal(ok.value.updatedBy, 'Admin');
  assert.ok(ok.value.updatedAt);
});

test('verifyAdminAuthorization enforces secret length and timing-safe match', () => {
  assert.equal(verifyAdminAuthorization(`Bearer ${TEST_SECRET}`, undefined).statusCode, 503);
  assert.equal(verifyAdminAuthorization('Bearer short', 'short').statusCode, 503);
  assert.equal(verifyAdminAuthorization(undefined, TEST_SECRET).statusCode, 401);
  assert.equal(verifyAdminAuthorization('Basic abc', TEST_SECRET).statusCode, 401);
  assert.equal(verifyAdminAuthorization('Bearer ', TEST_SECRET).statusCode, 401);
  assert.equal(verifyAdminAuthorization('Bearer wrong', TEST_SECRET).statusCode, 401);
  assert.equal(verifyAdminAuthorization(`Bearer ${TEST_SECRET}x`, TEST_SECRET).statusCode, 401);
  assert.deepEqual(verifyAdminAuthorization(`Bearer ${TEST_SECRET}`, TEST_SECRET), { ok: true });
});

test('getConfiguredStatusAdapter supports KV and Upstash env vars and returns null when unset', () => {
  assert.equal(getConfiguredStatusAdapter({}), null);
  assert.equal(getConfiguredStatusAdapter({ KV_REST_API_URL: 'https://kv.example' }), null);
  assert.ok(getConfiguredStatusAdapter({ KV_REST_API_URL: 'https://kv.example', KV_REST_API_TOKEN: 'tok' }));
  assert.ok(getConfiguredStatusAdapter({ UPSTASH_REDIS_REST_URL: 'https://upstash.example', UPSTASH_REDIS_REST_TOKEN: 'tok' }));
});

test('createKvRestAdapter reads/writes Redis REST API with Bearer auth and no-store', async () => {
  const calls = [];
  let stored = null;
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('/get/')) {
      return { ok: true, status: 200, json: async () => ({ result: stored }) };
    }
    if (url.includes('/set/')) {
      stored = init.body;
      return { ok: true, status: 200, json: async () => ({ result: 'OK' }) };
    }
    return { ok: false, status: 500, json: async () => ({}) };
  };

  const adapter = createKvRestAdapter('https://kv.example/', 'secret-tok', fakeFetch);
  const initial = await adapter.getStatus();
  assert.equal(initial.status, 'ACTIVE');
  assert.equal(initial.configured, true);

  const saved = await adapter.setStatus({
    status: 'PAUSED',
    message: 'Maintenance',
    updatedAt: '2026-12-28T01:00:00.000Z',
    updatedBy: 'Owner',
  });
  assert.equal(saved.status, 'PAUSED');

  const reread = await adapter.getStatus();
  assert.equal(reread.status, 'PAUSED');
  assert.equal(reread.message, 'Maintenance');

  for (const call of calls) {
    assert.equal(call.init.headers.Authorization, 'Bearer secret-tok');
    assert.equal(call.init.cache, 'no-store');
  }

  const failingAdapter = createKvRestAdapter('https://kv.example', 'secret-tok', async () => ({ ok: false, status: 502 }));
  await assert.rejects(() => failingAdapter.getStatus(), /HTTP 502/);
});

/* ---------------- HTTP handler tests ---------------- */

test('GET /api/status handles unconfigured, failure, method, and no-store headers', async () => {
  const unconfigured = createStatusHandler({ getAdapter: () => null });
  const r1 = mockRes();
  await unconfigured(mockReq({ method: 'GET' }), r1);
  assert.equal(r1.statusCode, 200);
  assert.match(r1.getHeader('cache-control'), /no-store/);
  assert.deepEqual(r1.json(), { status: 'ACTIVE', message: '', updatedAt: null, updatedBy: null, configured: false });

  const rMethod = mockRes();
  await unconfigured(mockReq({ method: 'POST' }), rMethod);
  assert.equal(rMethod.statusCode, 405);
  assert.match(rMethod.getHeader('allow'), /GET/);

  const failing = createStatusHandler({
    getAdapter: () => ({
      configured: true,
      async getStatus() { throw new Error('KV down'); },
      async setStatus() { throw new Error('KV down'); },
    }),
  });
  const rFail = mockRes();
  await failing(mockReq({ method: 'GET' }), rFail);
  assert.equal(rFail.statusCode, 503);
  assert.match(rFail.getHeader('cache-control'), /no-store/);
});

test('Remote PAUSE and RESUME cycle works end-to-end with auth protection', async () => {
  const adapter = createMemoryStatusAdapter();
  const handleGet = createStatusHandler({ getAdapter: () => adapter });
  const handlePost = createAdminStatusHandler({ getAdapter: () => adapter, getSecret: () => TEST_SECRET });

  // 1. Initial ACTIVE
  let res = mockRes();
  await handleGet(mockReq({ method: 'GET' }), res);
  assert.equal(res.json().status, 'ACTIVE');

  // 2. Unauthorized attempt rejected
  res = mockRes();
  await handlePost(mockReq({ method: 'POST', headers: { authorization: 'Bearer wrong-token' }, body: { status: 'PAUSED' } }), res);
  assert.equal(res.statusCode, 401);

  // 3. Invalid status rejected
  res = mockRes();
  await handlePost(mockReq({ method: 'POST', headers: { authorization: `Bearer ${TEST_SECRET}` }, body: { status: 'OFFLINE' } }), res);
  assert.equal(res.statusCode, 400);

  // 4. Oversized payload rejected
  res = mockRes();
  await handlePost(mockReq({ method: 'POST', headers: { authorization: `Bearer ${TEST_SECRET}` }, body: JSON.stringify({ status: 'PAUSED', message: 'a'.repeat(5000) }) }), res);
  assert.equal(res.statusCode, 413);

  // 5. Authorized PAUSE succeeds and GET immediately reflects PAUSED
  res = mockRes();
  await handlePost(mockReq({
    method: 'POST',
    headers: { authorization: `Bearer ${TEST_SECRET}` },
    body: JSON.stringify({ status: 'PAUSED', message: 'Scheduled maintenance', updatedBy: 'Owner' }),
  }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().status, 'PAUSED');
  assert.match(res.getHeader('cache-control'), /no-store/);

  res = mockRes();
  await handleGet(mockReq({ method: 'GET' }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().status, 'PAUSED');
  assert.equal(res.json().message, 'Scheduled maintenance');

  // 6. Authorized RESUME succeeds and GET reflects ACTIVE
  res = mockRes();
  await handlePost(mockReq({
    method: 'POST',
    headers: { authorization: `Bearer ${TEST_SECRET}` },
    body: { status: 'ACTIVE', message: '', updatedBy: 'Owner' },
  }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().status, 'ACTIVE');

  res = mockRes();
  await handleGet(mockReq({ method: 'GET' }), res);
  assert.equal(res.json().status, 'ACTIVE');

  // 7. Unconfigured store fails closed with 503 on POST
  const unconfiguredPost = createAdminStatusHandler({ getAdapter: () => null, getSecret: () => TEST_SECRET });
  res = mockRes();
  await unconfiguredPost(mockReq({ method: 'POST', headers: { authorization: `Bearer ${TEST_SECRET}` }, body: { status: 'PAUSED' } }), res);
  assert.equal(res.statusCode, 503);
});

/* ---------------- Build & online-only invariants ---------------- */

test('Production build removes PWA/SW, emits version.json, and exposes no secrets', () => {
  const distDir = path.join(ROOT, 'dist');
  assert.ok(fs.existsSync(distDir), 'dist/ directory must exist (run npm run build first)');

  // No PWA manifest or service worker in build output
  assert.equal(fs.existsSync(path.join(distDir, 'sw.js')), false, 'sw.js must not exist in dist/');
  assert.equal(fs.existsSync(path.join(distDir, 'manifest.webmanifest')), false, 'manifest.webmanifest must not exist in dist/');

  // version.json exists with valid schema
  const versionPath = path.join(distDir, 'version.json');
  assert.ok(fs.existsSync(versionPath), 'dist/version.json must exist');
  const versionInfo = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
  assert.ok(typeof versionInfo.version === 'string' && versionInfo.version.length > 0);
  assert.ok(typeof versionInfo.appVersion === 'string' && versionInfo.appVersion.length > 0);
  assert.ok(!Number.isNaN(Date.parse(versionInfo.builtAt)));

  // index.html has no PWA manifest / install meta tags
  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /manifest\.webmanifest/i);
  assert.doesNotMatch(html, /mobile-web-app-capable/i);
  assert.doesNotMatch(html, /apple-mobile-web-app-capable/i);
  assert.doesNotMatch(html, /apple-touch-icon/i);

  // Built JS bundle does not register a SW or leak server secret variable names/values
  const assetsDir = path.join(distDir, 'assets');
  const jsFiles = fs.readdirSync(assetsDir).filter(f => f.endsWith('.js'));
  assert.ok(jsFiles.length > 0);
  for (const file of jsFiles) {
    const code = fs.readFileSync(path.join(assetsDir, file), 'utf8');
    assert.doesNotMatch(code, /serviceWorker\.register/);
    assert.doesNotMatch(code, /servixa-v1/);
  }
});

test('vercel.json configures SPA rewrites and strict cache-control headers', () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  assert.equal(cfg.outputDirectory, 'dist');
  assert.ok(Array.isArray(cfg.rewrites) && cfg.rewrites.length > 0);
  assert.match(cfg.rewrites[0].source, /api\//);
  assert.match(cfg.rewrites[0].source, /version/);

  const headerFor = source => cfg.headers.find(h => h.source === source)?.headers || [];
  const cacheVal = source => headerFor(source).find(h => h.key.toLowerCase() === 'cache-control')?.value || '';
  assert.match(cacheVal('/assets/(.*)'), /immutable/);
  assert.match(cacheVal('/'), /no-store/);
  assert.match(cacheVal('/index.html'), /no-store/);
  assert.match(cacheVal('/version.json'), /no-store/);
  assert.match(cacheVal('/api/(.*)'), /no-store/);
});
