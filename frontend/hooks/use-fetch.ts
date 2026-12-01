'use client';

import { useLocale } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/lib/forms';

interface State<T> { data: T | null; error: string | null; loading: boolean }

/**
 * Minimal data loader with loading/error states and a manual reload.
 * It also reloads when the language changes, because the API returns translated content.
 */
export function useFetch<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const locale = useLocale();
  const [state, setState] = useState<State<T>>({ data: null, error: null, loading: true });
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await loaderRef.current();
      setState({ data, error: null, loading: false });
    } catch (e) {
      setState((s) => ({ data: s.data, error: errorMessage(e), loading: false }));
    }
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [...deps, locale]);

  return { ...state, reload: load, setData: (data: T) => setState((s) => ({ ...s, data })) };
}
