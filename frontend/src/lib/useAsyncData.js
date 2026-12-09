import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Runs loader(signal) on mount and whenever `deps` change, with optional polling.
 * Returns { data, loading, error, reload, refresh }:
 *   reload  = refetch with the loading spinner, refresh = silent refetch (used for polling).
 */
export function useAsyncData(loader, deps = [], { pollMs = 0 } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  // Bumped by every non-silent load; stale results (older loads) are dropped.
  const loadIdRef = useRef(0);

  const run = useCallback(async ({ silent = false, signal } = {}) => {
    if (!silent) {
      loadIdRef.current += 1;
      setLoading(true);
      setError(null);
    }
    const id = loadIdRef.current;
    try {
      const result = await loaderRef.current(signal);
      if (id !== loadIdRef.current) return;
      setData(result);
      setError(null);
    } catch (err) {
      if ((err && err.name === 'AbortError') || id !== loadIdRef.current) return;
      setError((err && err.message) || 'Something went wrong');
    } finally {
      if (!silent && id === loadIdRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    run({ signal: controller.signal });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (!pollMs) return undefined;
    const timer = setInterval(() => {
      if (!document.hidden) run({ silent: true });
    }, pollMs);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollMs, run, ...deps]);

  const reload = useCallback(() => run(), [run]);
  const refresh = useCallback(() => run({ silent: true }), [run]);
  return { data, loading, error, reload, refresh };
}