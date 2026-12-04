'use client';

import { CheckCircle2, CircleAlert, X } from 'lucide-react';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Tone = 'success' | 'error';
interface Toast { id: number; tone: Tone; message: string }
interface ToastApi { success: (m: string) => void; error: (m: string) => void }

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((tone: Tone, message: string) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-3), { id, tone, message }]);
    setTimeout(() => dismiss(id), tone === 'error' ? 7000 : 4500);
  }, [dismiss]);

  const api = useMemo<ToastApi>(() => ({ success: (m) => push('success', m), error: (m) => push('error', m) }), [push]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4 sm:items-end" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'pointer-events-auto flex w-full max-w-sm animate-rise items-start gap-3 rounded-xl border bg-white p-3.5 pr-2 shadow-[var(--shadow-pop)]',
              t.tone === 'success' ? 'border-leaf-500/30' : 'border-coral-500/40',
            )}
          >
            {t.tone === 'success'
              ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-leaf-500" aria-hidden />
              : <CircleAlert className="mt-0.5 size-5 shrink-0 text-coral-500" aria-hidden />}
            <p className="flex-1 text-sm font-medium text-indigo-ink">{t.message}</p>
            <button type="button" onClick={() => dismiss(t.id)} className="rounded-md p-1 text-ink-muted hover:bg-paper" aria-label={document.documentElement.lang === 'am' ? 'መልእክቱን ዝጋ' : 'Dismiss message'}>
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
