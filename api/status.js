import { getConfiguredStatusAdapter, normalizeStatusState, sendJson } from './_statusStore.js';

/**
 * Factory creating the GET /api/status handler. Supports dependency injection
 * for automated tests and local dev/preview middleware.
 * @param {{ getAdapter?: () => ReturnType<typeof getConfiguredStatusAdapter> }} [deps]
 */
export function createStatusHandler(deps = {}) {
  const getAdapter = deps.getAdapter || (() => getConfiguredStatusAdapter());

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   */
  return async function handleStatus(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    const adapter = getAdapter();
    if (!adapter) {
      // No external status store connected yet: report ACTIVE with configured=false
      // so initial deployments stay accessible while clearly prompting setup.
      return sendJson(res, 200, normalizeStatusState(null, false));
    }

    try {
      const state = await adapter.getStatus();
      return sendJson(res, 200, state);
    } catch {
      return sendJson(res, 503, { error: 'Authoritative status service is temporarily unavailable.' });
    }
  };
}

export default createStatusHandler();
