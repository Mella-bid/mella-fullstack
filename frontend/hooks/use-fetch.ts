'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { errorMessage } from '@/lib/forms';

interface State<T> { data: T | null; error: string | null; loading: boolean; notFound: boolean }

/** Minimal data loader with loading/error states and a manual reload. */
export function useFetch<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<State<T>>({ data: null, error: null, loading: true, notFound: false });
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await loaderRef.current();
      setState({ data, error: null, loading: false, notFound: false });
    } catch (e) {
      setState((s) => ({ data: s.data, error: errorMessage(e), loading: false, notFound: e instanceof ApiError && e.status === 404 }));
    }
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, deps);

  return { ...state, reload: load, setData: (data: T) => setState((s) => ({ ...s, data })) };
}
