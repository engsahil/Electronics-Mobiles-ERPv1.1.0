import crypto from 'node:crypto';

export const STATUS_KEY = 'servixa:app_status';
export const VALID_STATUSES = ['ACTIVE', 'PAUSED'];
export const MAX_MESSAGE_LENGTH = 240;
export const MAX_ACTOR_LENGTH = 80;
export const MIN_SECRET_LENGTH = 16;
export const MAX_BODY_BYTES = 4096;

export const NO_STORE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  Expires: '0',
};

/**
 * Normalize raw stored state into a safe response shape.
 * @param {unknown} raw
 * @param {boolean} configured
 */
export function normalizeStatusState(raw, configured) {
  if (!raw || typeof raw !== 'object') {
    return { status: 'ACTIVE', message: '', updatedAt: null, updatedBy: null, configured };
  }
  const obj = /** @type {Record<string, unknown>} */ (raw);
  const status = obj.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE';
  const message = typeof obj.message === 'string' ? obj.message.slice(0, MAX_MESSAGE_LENGTH) : '';
  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt : null;
  const updatedBy = typeof obj.updatedBy === 'string' ? obj.updatedBy.slice(0, MAX_ACTOR_LENGTH) : null;
  return { status, message, updatedAt, updatedBy, configured };
}

/**
 * Validate an incoming status update payload.
 * @param {unknown} body
 */
export function validateStatusUpdate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = /** @type {Record<string, unknown>} */ (body);
  if (typeof obj.status !== 'string' || !VALID_STATUSES.includes(obj.status)) {
    return { ok: false, error: 'Invalid status. Must be "ACTIVE" or "PAUSED".' };
  }
  const message = typeof obj.message === 'string' ? obj.message.trim().slice(0, MAX_MESSAGE_LENGTH) : '';
  const updatedBy = typeof obj.updatedBy === 'string' && obj.updatedBy.trim()
    ? obj.updatedBy.trim().slice(0, MAX_ACTOR_LENGTH)
    : 'Administrator';
  return {
    ok: true,
    value: {
      status: /** @type {'ACTIVE' | 'PAUSED'} */ (obj.status),
      message,
      updatedBy,
      updatedAt: new Date().toISOString(),
    },
  };
}

/**
 * Constant-time bearer secret verification using SHA-256 digests so token
 * lengths are never leaked through timing differences.
 * @param {string | string[] | undefined} authHeader
 * @param {string | undefined} expectedSecret
 */
export function verifyAdminAuthorization(authHeader, expectedSecret) {
  if (typeof expectedSecret !== 'string' || expectedSecret.length < MIN_SECRET_LENGTH) {
    return { ok: false, statusCode: 503, error: 'ADMIN_CONTROL_SECRET is not configured on the server (minimum 16 characters required).' };
  }
  const header = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return { ok: false, statusCode: 401, error: 'Unauthorized: missing Bearer token.' };
  }
  const provided = header.slice('Bearer '.length).trim();
  if (!provided) {
    return { ok: false, statusCode: 401, error: 'Unauthorized: empty Bearer token.' };
  }
  const a = crypto.createHash('sha256').update(provided).digest();
  const b = crypto.createHash('sha256').update(expectedSecret).digest();
  if (!crypto.timingSafeEqual(a, b)) {
    return { ok: false, statusCode: 401, error: 'Unauthorized: invalid admin control secret.' };
  }
  return { ok: true };
}

/**
 * Create a zero-dependency Upstash Redis / Vercel KV REST adapter.
 * @param {string} restUrl
 * @param {string} restToken
 * @param {typeof fetch} [fetchImpl]
 */
export function createKvRestAdapter(restUrl, restToken, fetchImpl = fetch) {
  const baseUrl = restUrl.replace(/\/+$/, '');
  const authHeaders = {
    Authorization: `Bearer ${restToken}`,
    'Content-Type': 'application/json',
  };

  return {
    configured: true,
    async getStatus() {
      const res = await fetchImpl(`${baseUrl}/get/${encodeURIComponent(STATUS_KEY)}`, {
        method: 'GET',
        headers: authHeaders,
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`Status store read failed with HTTP ${res.status}`);
      }
      const data = /** @type {{ result?: unknown }} */ (await res.json());
      if (data.result == null) {
        return normalizeStatusState(null, true);
      }
      const parsed = typeof data.result === 'string' ? JSON.parse(data.result) : data.result;
      return normalizeStatusState(parsed, true);
    },
    async setStatus(nextState) {
      const payload = JSON.stringify(nextState);
      const res = await fetchImpl(`${baseUrl}/set/${encodeURIComponent(STATUS_KEY)}`, {
        method: 'POST',
        headers: authHeaders,
        body: payload,
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`Status store write failed with HTTP ${res.status}`);
      }
      return normalizeStatusState(nextState, true);
    },
  };
}

/**
 * In-memory adapter used strictly by automated tests and local Vite dev/preview.
 * Never used as the production Vercel backing store.
 * @param {Record<string, unknown> | null} [initial]
 */
export function createMemoryStatusAdapter(initial = null) {
  let state = normalizeStatusState(initial, true);
  return {
    configured: true,
    async getStatus() {
      return { ...state };
    },
    async setStatus(nextState) {
      state = normalizeStatusState(nextState, true);
      return { ...state };
    },
  };
}

/**
 * Resolve the authoritative server-side status adapter from environment variables.
 * Supports both Vercel KV (`KV_REST_API_*`) and Upstash Redis (`UPSTASH_REDIS_REST_*`).
 * @param {Record<string, string | undefined>} [env]
 */
export function getConfiguredStatusAdapter(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL || '';
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!url || !token) return null;
  return createKvRestAdapter(url, token);
}

/**
 * Send a JSON response with strict no-store headers (works with both Node
 * ServerResponse and Vercel serverless response objects).
 * @param {import('node:http').ServerResponse & { status?: (c: number) => any; json?: (b: any) => any }} res
 * @param {number} statusCode
 * @param {unknown} payload
 */
export function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  for (const [k, v] of Object.entries(NO_STORE_HEADERS)) {
    res.setHeader(k, v);
  }
  res.end(body);
}

/**
 * Parse a JSON request body safely with a strict byte cap.
 * @param {import('node:http').IncomingMessage & { body?: unknown }} req
 */
export async function readJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) {
        return { ok: false, statusCode: 413, error: 'Request payload too large.' };
      }
      try {
        return { ok: true, value: JSON.parse(req.body) };
      } catch {
        return { ok: false, statusCode: 400, error: 'Invalid JSON body.' };
      }
    }
    return { ok: true, value: req.body };
  }

  return new Promise(resolve => {
    let size = 0;
    /** @type {Buffer[]} */
    const chunks = [];
    let settled = false;
    req.on('data', chunk => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > MAX_BODY_BYTES) {
        settled = true;
        resolve({ ok: false, statusCode: 413, error: 'Request payload too large.' });
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({ ok: false, statusCode: 400, error: 'Empty request body.' });
        return;
      }
      try {
        resolve({ ok: true, value: JSON.parse(text) });
      } catch {
        resolve({ ok: false, statusCode: 400, error: 'Invalid JSON body.' });
      }
    });
    req.on('error', () => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, statusCode: 400, error: 'Failed to read request body.' });
    });
  });
}
