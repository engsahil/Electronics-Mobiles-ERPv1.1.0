import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BrandMark } from '../components/Brand';

export type AppOperationalStatus = 'ACTIVE' | 'PAUSED';

export interface RemoteStatus {
  status: AppOperationalStatus;
  message: string;
  updatedAt: string | null;
  updatedBy: string | null;
  configured: boolean;
}

interface RuntimeContextValue {
  online: boolean;
  connectionError: string | null;
  checking: boolean;
  initialized: boolean;
  remoteStatus: RemoteStatus;
  currentVersion: string;
  availableVersion: string | null;
  updatePending: boolean;
  busyReason: string | null;
  checkNow: (opts?: { includeVersion?: boolean }) => Promise<void>;
  updateRemoteStatus: (args: {
    secret: string;
    status: AppOperationalStatus;
    message?: string;
    updatedBy?: string;
  }) => Promise<{ ok: true; state: RemoteStatus } | { ok: false; error: string }>;
  applyUpdateNow: (force?: boolean) => void;
  setBusyGuard: (key: string, reason: string | null) => void;
}

const DEFAULT_STATUS: RemoteStatus = {
  status: 'ACTIVE',
  message: '',
  updatedAt: null,
  updatedBy: null,
  configured: false,
};

const CURRENT_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
const STATUS_POLL_MS = 30_000;       // Lightweight ~120-byte GET while tab is visible
const VERSION_POLL_MS = 180_000;     // Check for new deployments every 3 minutes while visible
const FOCUS_THROTTLE_MS = 20_000;    // Prevent redundant checks on rapid tab switching
const FETCH_TIMEOUT_MS = 8_000;
const UPDATE_PARAM = '__v';

const RuntimeContext = createContext<RuntimeContextValue | null>(null);

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, cache: 'no-store', signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

function getAttemptedUpdateVersion(): string | null {
  try {
    return new URL(window.location.href).searchParams.get(UPDATE_PARAM);
  } catch {
    return null;
  }
}

function clearUpdateParamIfMatched() {
  try {
    const url = new URL(window.location.href);
    const param = url.searchParams.get(UPDATE_PARAM);
    if (param && param === CURRENT_VERSION) {
      url.searchParams.delete(UPDATE_PARAM);
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  } catch { /* ignore history API edge cases */ }
}

function reloadToVersion(targetVersion: string) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set(UPDATE_PARAM, targetVersion);
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

export function RuntimeProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState<boolean>(() => navigator.onLine);
  const [connectionError, setConnectionError] = useState<string | null>(() =>
    navigator.onLine ? null : 'No internet connection detected.',
  );
  const [checking, setChecking] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [remoteStatus, setRemoteStatus] = useState<RemoteStatus>(DEFAULT_STATUS);
  const [availableVersion, setAvailableVersion] = useState<string | null>(null);
  const [autoReloadBlocked, setAutoReloadBlocked] = useState(false);
  const [busyMap, setBusyMap] = useState<Map<string, string>>(() => new Map());

  const lastCheckAtRef = useRef(0);
  const lastVersionCheckAtRef = useRef(0);
  const isReloadingRef = useRef(false);

  useEffect(() => {
    clearUpdateParamIfMatched();
  }, []);

  const setBusyGuard = useCallback((key: string, reason: string | null) => {
    setBusyMap(prev => {
      const has = prev.has(key);
      if (!reason && !has) return prev;
      if (reason && prev.get(key) === reason) return prev;
      const next = new Map(prev);
      if (reason) next.set(key, reason);
      else next.delete(key);
      return next;
    });
  }, []);

  const busyReason = useMemo(() => {
    const first = busyMap.values().next();
    return first.done ? null : first.value;
  }, [busyMap]);

  const checkStatus = useCallback(async () => {
    if (!navigator.onLine) {
      setOnline(false);
      setConnectionError('No internet connection detected.');
      setInitialized(true);
      return;
    }

    try {
      const res = await fetchWithTimeout(`/api/status?_=${Date.now()}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        setConnectionError(`Unable to reach the server status service (HTTP ${res.status}).`);
        setOnline(false);
        return;
      }
      const data = await res.json();
      setRemoteStatus({
        status: data?.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
        message: typeof data?.message === 'string' ? data.message : '',
        updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : null,
        updatedBy: typeof data?.updatedBy === 'string' ? data.updatedBy : null,
        configured: Boolean(data?.configured),
      });
      setOnline(true);
      setConnectionError(null);
    } catch {
      setOnline(false);
      setConnectionError(
        navigator.onLine
          ? 'The Servixa backend is currently unreachable. Please check your connection and try again.'
          : 'No internet connection detected. Connect to the internet to continue.',
      );
    } finally {
      setInitialized(true);
    }
  }, []);

  const checkVersion = useCallback(async () => {
    if (!navigator.onLine) return;
    lastVersionCheckAtRef.current = Date.now();
    try {
      const res = await fetchWithTimeout(`/version.json?_=${Date.now()}`, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const data = await res.json();
      const latest = typeof data?.version === 'string' ? data.version.trim() : '';
      if (latest && latest !== CURRENT_VERSION) {
        setAvailableVersion(latest);
        if (getAttemptedUpdateVersion() === latest) {
          // Guard against reload loop if hosting edge briefly serves stale HTML.
          setAutoReloadBlocked(true);
        }
      }
    } catch {
      // Version check is non-fatal; connectivity failures are surfaced by checkStatus.
    }
  }, []);

  const checkNow = useCallback(async (opts?: { includeVersion?: boolean }) => {
    setChecking(true);
    lastCheckAtRef.current = Date.now();
    try {
      await checkStatus();
      if (opts?.includeVersion !== false) {
        await checkVersion();
      }
    } finally {
      setChecking(false);
    }
  }, [checkStatus, checkVersion]);

  const applyUpdateNow = useCallback((force = false) => {
    if (!availableVersion || isReloadingRef.current) return;
    if (!force && busyReason) return;
    isReloadingRef.current = true;
    reloadToVersion(availableVersion);
  }, [availableVersion, busyReason]);

  // Auto-apply update when a new version is detected and the user has no active
  // sale, payment, or unsaved form input.
  useEffect(() => {
    if (!availableVersion || autoReloadBlocked || busyReason || !online || isReloadingRef.current) return;
    const timer = window.setTimeout(() => {
      if (!isReloadingRef.current) {
        isReloadingRef.current = true;
        reloadToVersion(availableVersion);
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [availableVersion, autoReloadBlocked, busyReason, online]);

  // Initial check + listeners for online/offline, visibility, focus, and Vite preload errors.
  useEffect(() => {
    void checkNow({ includeVersion: true });

    const onOffline = () => {
      setOnline(false);
      setConnectionError('No internet connection detected. Reconnect to continue using Servixa.');
    };
    const onOnline = () => {
      void checkNow({ includeVersion: true });
    };
    const onAttention = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastCheckAtRef.current < FOCUS_THROTTLE_MS) return;
      const includeVersion = now - lastVersionCheckAtRef.current >= FOCUS_THROTTLE_MS;
      void checkNow({ includeVersion });
    };
    const onPreloadError = (event: Event) => {
      // A dynamic import chunk went missing because a newer deployment replaced it.
      event.preventDefault();
      void checkVersion();
    };

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onAttention);
    document.addEventListener('visibilitychange', onAttention);
    window.addEventListener('vite:preloadError', onPreloadError);

    const statusTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void checkStatus();
      }
    }, STATUS_POLL_MS);

    const versionTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void checkVersion();
      }
    }, VERSION_POLL_MS);

    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onAttention);
      document.removeEventListener('visibilitychange', onAttention);
      window.removeEventListener('vite:preloadError', onPreloadError);
      window.clearInterval(statusTimer);
      window.clearInterval(versionTimer);
    };
  }, [checkNow, checkStatus, checkVersion]);

  const updateRemoteStatus = useCallback<RuntimeContextValue['updateRemoteStatus']>(
    async ({ secret, status, message, updatedBy }) => {
      if (!navigator.onLine) {
        return { ok: false, error: 'Internet connection is required to change application status.' };
      }
      try {
        const res = await fetchWithTimeout('/api/admin/status', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${secret}`,
          },
          body: JSON.stringify({ status, message: message || '', updatedBy }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data?.error || `Request failed with HTTP ${res.status}.` };
        }
        const next: RemoteStatus = {
          status: data?.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE',
          message: typeof data?.message === 'string' ? data.message : '',
          updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : null,
          updatedBy: typeof data?.updatedBy === 'string' ? data.updatedBy : null,
          configured: Boolean(data?.configured),
        };
        setRemoteStatus(next);
        setOnline(true);
        setConnectionError(null);
        return { ok: true, state: next };
      } catch {
        return { ok: false, error: 'Unable to reach the server control endpoint.' };
      }
    },
    [],
  );

  const value = useMemo<RuntimeContextValue>(() => ({
    online,
    connectionError,
    checking,
    initialized,
    remoteStatus,
    currentVersion: CURRENT_VERSION,
    availableVersion,
    updatePending: Boolean(availableVersion),
    busyReason,
    checkNow,
    updateRemoteStatus,
    applyUpdateNow,
    setBusyGuard,
  }), [
    online,
    connectionError,
    checking,
    initialized,
    remoteStatus,
    availableVersion,
    busyReason,
    checkNow,
    updateRemoteStatus,
    applyUpdateNow,
    setBusyGuard,
  ]);

  const blocked = !online || remoteStatus.status === 'PAUSED';

  return (
    <RuntimeContext.Provider value={value}>
      {/* Keep the app mounted while blocked so active in-memory work (e.g. a POS cart)
          is never lost on a transient network interruption or temporary pause. */}
      <div
        style={!initialized || blocked ? { display: 'none' } : { display: 'contents' }}
        aria-hidden={!initialized || blocked || undefined}
      >
        {children}
      </div>
      {!initialized && <LoadingGate />}
      {initialized && !online && (
        <ConnectionErrorScreen
          error={connectionError || 'Connection to the server was lost.'}
          checking={checking}
          onRetry={() => void checkNow({ includeVersion: true })}
        />
      )}
      {initialized && online && remoteStatus.status === 'PAUSED' && (
        <PausedScreen
          status={remoteStatus}
          checking={checking}
          onCheck={() => void checkNow({ includeVersion: false })}
          onResume={updateRemoteStatus}
        />
      )}
    </RuntimeContext.Provider>
  );
}

export function useRuntime(): RuntimeContextValue {
  const ctx = useContext(RuntimeContext);
  if (!ctx) throw new Error('useRuntime must be used inside RuntimeProvider');
  return ctx;
}

/**
 * Registers a critical-work or unsaved-input guard so automatic deployment
 * updates wait until the user finishes their active sale, payment, or form.
 */
export function useUnsavedGuard(key: string, active: boolean, reason: string) {
  const ctx = useContext(RuntimeContext);
  const setBusyGuard = ctx?.setBusyGuard;
  useEffect(() => {
    if (!setBusyGuard) return;
    setBusyGuard(key, active ? reason : null);
  }, [setBusyGuard, key, active, reason]);
  useEffect(() => {
    if (!setBusyGuard) return;
    return () => setBusyGuard(key, null);
  }, [setBusyGuard, key]);
}

function LoadingGate() {
  return (
    <div className="runtime-screen" role="status" aria-live="polite">
      <BrandMark variant="primary" size={64} />
      <p className="small muted" style={{ marginTop: 14 }}>Connecting to Servixa…</p>
    </div>
  );
}

function ConnectionErrorScreen({ error, checking, onRetry }: { error: string; checking: boolean; onRetry: () => void }) {
  return (
    <div className="runtime-screen" role="alert">
      <div className="runtime-card">
        <BrandMark variant="primary" size={50} />
        <h1 style={{ marginTop: 16, fontSize: 23 }}>Connection Required</h1>
        <p className="runtime-desc">{error}</p>
        <p className="small muted" style={{ lineHeight: 1.6 }}>
          Servixa operates strictly online and will not silently switch to offline mode.
          Any unsaved in-memory work in this tab will resume automatically once connectivity returns.
        </p>
        <button className="btn primary" style={{ marginTop: 20, width: '100%', justifyContent: 'center' }} onClick={onRetry} disabled={checking}>
          {checking ? 'Checking connection…' : 'Retry Connection'}
        </button>
      </div>
    </div>
  );
}

function PausedScreen({
  status,
  checking,
  onCheck,
  onResume,
}: {
  status: RemoteStatus;
  checking: boolean;
  onCheck: () => void;
  onResume: RuntimeContextValue['updateRemoteStatus'];
}) {
  const [showAdmin, setShowAdmin] = useState(false);
  const [secret, setSecret] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState('');

  const handleResume = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secret.trim()) return;
    setSubmitting(true);
    setErr('');
    const result = await onResume({ secret: secret.trim(), status: 'ACTIVE', message: '' });
    setSubmitting(false);
    setSecret('');
    if (!result.ok) setErr(result.error);
  };

  return (
    <div className="runtime-screen" role="alert">
      <div className="runtime-card">
        <BrandMark variant="primary" size={50} />
        <div className="badge b-red" style={{ marginTop: 16 }}>TEMPORARILY UNAVAILABLE</div>
        <h1 style={{ marginTop: 10, fontSize: 23 }}>Application Paused</h1>
        <p className="runtime-desc">
          {status.message || 'Servixa has been temporarily paused by an administrator. Access will be restored automatically once resumed.'}
        </p>
        {status.updatedAt && (
          <p className="small muted">
            Paused at {new Date(status.updatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
        )}
        <p className="small muted" style={{ marginTop: 8, lineHeight: 1.6 }}>
          No business records have been deleted or modified.
        </p>
        <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button className="btn primary" onClick={onCheck} disabled={checking}>
            {checking ? 'Checking…' : 'Check Status'}
          </button>
          <button className="btn" onClick={() => { setShowAdmin(v => !v); setErr(''); }}>
            {showAdmin ? 'Hide Admin Resume' : 'Administrator Resume'}
          </button>
        </div>

        {showAdmin && (
          <form onSubmit={handleResume} style={{ marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--border)', textAlign: 'left' }}>
            {err && <div className="err" style={{ marginBottom: 10 }}>{err}</div>}
            <label className="field">
              <span>Admin Control Secret</span>
              <input
                className="inp"
                type="password"
                autoComplete="off"
                value={secret}
                onChange={e => setSecret(e.target.value)}
                placeholder="Enter server-configured secret"
                required
              />
            </label>
            <button className="btn accent" type="submit" style={{ marginTop: 10, width: '100%', justifyContent: 'center' }} disabled={submitting}>
              {submitting ? 'Resuming…' : 'Resume Application'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function UpdateBanner() {
  const { availableVersion, busyReason, applyUpdateNow } = useRuntime();
  if (!availableVersion) return null;

  const handleManualUpdate = () => {
    if (busyReason) {
      if (!window.confirm(`You have unsaved work (${busyReason}). Update now and reload?`)) return;
    }
    applyUpdateNow(true);
  };

  return (
    <div className="status-banner update" role="status" aria-live="polite">
      <span>
        {busyReason
          ? <><b>New version available:</b> waiting for your {busyReason.toLowerCase()} to finish before updating automatically.</>
          : <><b>New version available:</b> updating to the latest release…</>}
      </span>
      <button className="btn sm primary" onClick={handleManualUpdate}>Update Now</button>
    </div>
  );
}
