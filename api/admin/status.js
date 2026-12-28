import {
  getConfiguredStatusAdapter,
  readJsonBody,
  sendJson,
  validateStatusUpdate,
  verifyAdminAuthorization,
} from '../_statusStore.js';

/**
 * Factory creating the POST /api/admin/status handler.
 * Protected by server-side Bearer secret verified in constant time.
 * @param {{
 *   getAdapter?: () => ReturnType<typeof getConfiguredStatusAdapter>;
 *   getSecret?: () => string | undefined;
 * }} [deps]
 */
export function createAdminStatusHandler(deps = {}) {
  const getAdapter = deps.getAdapter || (() => getConfiguredStatusAdapter());
  const getSecret = deps.getSecret || (() => process.env.ADMIN_CONTROL_SECRET);

  /**
   * @param {import('node:http').IncomingMessage & { body?: unknown }} req
   * @param {import('node:http').ServerResponse} res
   */
  return async function handleAdminStatus(req, res) {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    const auth = verifyAdminAuthorization(req.headers.authorization, getSecret());
    if (!auth.ok) {
      return sendJson(res, auth.statusCode || 401, { error: auth.error });
    }

    const adapter = getAdapter();
    if (!adapter) {
      return sendJson(res, 503, {
        error: 'Remote status storage is not configured. Connect Vercel KV or Upstash Redis (KV_REST_API_URL and KV_REST_API_TOKEN) so pause/resume persists across instances without redeploying.',
      });
    }

    const parsed = await readJsonBody(req);
    if (!parsed.ok) {
      return sendJson(res, parsed.statusCode || 400, { error: parsed.error });
    }

    const validated = validateStatusUpdate(parsed.value);
    if (!validated.ok) {
      return sendJson(res, 400, { error: validated.error });
    }

    try {
      const saved = await adapter.setStatus(validated.value);
      return sendJson(res, 200, saved);
    } catch {
      return sendJson(res, 503, { error: 'Failed to persist status update on the server.' });
    }
  };
}

export default createAdminStatusHandler();
