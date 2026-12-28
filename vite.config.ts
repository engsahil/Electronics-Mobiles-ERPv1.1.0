import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error -- ESM serverless handler written in JS (no @types/node in this lightweight repo)
import { createMemoryStatusAdapter, getConfiguredStatusAdapter, sendJson } from './api/_statusStore.js';
// @ts-expect-error -- ESM serverless handler written in JS (no @types/node in this lightweight repo)
import { createStatusHandler } from './api/status.js';
// @ts-expect-error -- ESM serverless handler written in JS (no @types/node in this lightweight repo)
import { createAdminStatusHandler } from './api/admin/status.js';

declare const process: { env: Record<string, string | undefined> };

function resolveBuildVersion(): { version: string; builtAt: string; appVersion: string } {
  const appVersion = process.env.npm_package_version || '1.1.0';
  const commit = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || '';
  const builtAt = new Date().toISOString();
  const shortCommit = commit ? commit.slice(0, 8) : '';
  const version = shortCommit ? `${appVersion}-${shortCommit}` : `${appVersion}-${Date.now().toString(36)}`;
  return { version, builtAt, appVersion };
}

function servixaRuntimePlugin(buildInfo: { version: string; builtAt: string; appVersion: string }): Plugin {
  // Dev/preview fallback adapter lives strictly inside the Vite dev/preview server
  // process (never bundled into client code, never used on Vercel production).
  const devAdapter = getConfiguredStatusAdapter() || createMemoryStatusAdapter({ status: 'ACTIVE' });
  const handleStatus = createStatusHandler({ getAdapter: () => devAdapter });
  const handleAdminStatus = createAdminStatusHandler({ getAdapter: () => devAdapter });

  const attachMiddlewares = (middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => void }) => {
    middlewares.use((req, res, next) => {
      const pathname = (req.url || '').split('?')[0];
      if (pathname === '/version.json') {
        sendJson(res, 200, buildInfo);
        return;
      }
      if (pathname === '/api/status') {
        void handleStatus(req, res);
        return;
      }
      if (pathname === '/api/admin/status') {
        void handleAdminStatus(req, res);
        return;
      }
      next();
    });
  };

  return {
    name: 'servixa-runtime',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(buildInfo, null, 2),
      });
    },
    configureServer(server) {
      attachMiddlewares(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddlewares(server.middlewares);
    },
  };
}

export default defineConfig(() => {
  const buildInfo = resolveBuildVersion();
  return {
    plugins: [react(), servixaRuntimePlugin(buildInfo)],
    define: {
      __APP_VERSION__: JSON.stringify(buildInfo.version),
    },
    // Accept the Arena preview host as well as local dev hosts. Production
    // hosting is Vercel static + /api serverless functions (see vercel.json).
    server: { host: '0.0.0.0', port: 5173, allowedHosts: true as unknown as string[] },
    preview: { host: '0.0.0.0', port: 4173, allowedHosts: true as unknown as string[] },
    build: {
      target: 'es2020',
      sourcemap: false,
      chunkSizeWarningLimit: 600,
    },
  };
});
