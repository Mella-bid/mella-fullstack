'use client';

import { useEffect, useRef } from 'react';

/** Calls `fn` every `ms` milliseconds while the tab is visible. Pass `null` to stop. */
export function usePolling(fn: () => void, ms: number | null) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!ms) return;
    const id = setInterval(() => { if (document.visibilityState === 'visible') ref.current(); }, ms);
    return () => clearInterval(id);
  }, [ms]);
}
