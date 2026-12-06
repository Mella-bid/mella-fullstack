'use client';

import { CalendarClock, X } from 'lucide-react';
import { useId, useState } from 'react';
import { useErrorText } from '@/hooks/use-error-text';
import { cn } from '@/lib/utils';
import { ethiopianClockText, formatAddis, fromAddisInput, spanFromNow } from '@/lib/time';

/**
 * A date and time in Addis Ababa time, whatever the staff member's device is set to.
 * The value is "2026-12-13T15:00" (Addis Ababa) or "" for none. The pieces are a calendar day,
 * an hour, minutes and AM/PM, so nobody has to type a time; quick picks fill common ones.
 * Underneath, a plain check of what was picked: the date in words, the Ethiopian clock and how far away it is.
 */
export interface QuickPick { label: string; value: string }

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const pad = (n: number) => String(n).padStart(2, '0');

function split(v: string) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(v);
  if (!m) return null;
  const h24 = Number(m[2]);
  return { date: m[1], hour: h24 % 12 || 12, minute: Number(m[3]), pm: h24 >= 12 };
}

const control = 'h-11 rounded-[0.7rem] border border-line-strong bg-white px-3 text-[0.97rem] text-indigo-ink hover:border-blue-300 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/15 disabled:bg-paper disabled:text-ink-muted';

export function AddisTimeField({ label, value, onChange, error, warning, disabled, optional, picks = [] }: {
  label: string; value: string; onChange: (v: string) => void; error?: string; warning?: string;
  disabled?: boolean; optional?: boolean; picks?: QuickPick[];
}) {
  const id = useId();
  const errorText = useErrorText();
  // The time the staff member chose before picking a day; used once a day is picked.
  const [time, setTime] = useState({ hour: 9, minute: 0, pm: false });
  const parts = split(value) ?? { date: '', ...time };

  function emit(next: Partial<typeof parts>) {
    const p = { ...parts, ...next };
    setTime({ hour: p.hour, minute: p.minute, pm: p.pm });
    if (!p.date) { onChange(''); return; }
    const h24 = (p.hour % 12) + (p.pm ? 12 : 0);
    onChange(`${p.date}T${pad(h24)}:${pad(p.minute)}`);
  }

  const iso = value ? fromAddisInput(value) : undefined;
  const past = iso ? new Date(iso).getTime() < Date.now() : false;
  const minutes = MINUTES.includes(parts.minute) ? MINUTES : [...MINUTES, parts.minute].sort((a, b) => a - b);
  const problem = errorText(error) || warning;

  return (
    <fieldset className="w-full min-w-0" disabled={disabled} aria-describedby={`${id}-check`}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <legend className="text-sm font-semibold text-indigo-ink">{label}</legend>
        {optional && value && !disabled && (
          <button type="button" onClick={() => onChange('')} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted hover:text-coral-700"><X className="size-3" aria-hidden />Clear</button>
        )}
        {optional && !value && <span className="text-xs text-ink-muted">Optional</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <input type="date" aria-label={`${label}: day`} value={parts.date} onChange={(e) => emit({ date: e.target.value })}
          className={cn(control, 'min-w-0 flex-[1_1_9.5rem]', problem && 'border-coral-500')} />
        <div className="flex flex-[1_1_12rem] gap-1.5">
          <select aria-label={`${label}: hour`} value={parts.hour} onChange={(e) => emit({ hour: Number(e.target.value) })} className={cn(control, 'flex-1 px-2')}>
            {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
          </select>
          <select aria-label={`${label}: minutes`} value={parts.minute} onChange={(e) => emit({ minute: Number(e.target.value) })} className={cn(control, 'flex-1 px-2')}>
            {minutes.map((m) => <option key={m} value={m}>:{pad(m)}</option>)}
          </select>
          <select aria-label={`${label}: AM or PM`} value={parts.pm ? 'PM' : 'AM'} onChange={(e) => emit({ pm: e.target.value === 'PM' })} className={cn(control, 'flex-1 px-2')}>
            <option value="AM">AM</option><option value="PM">PM</option>
          </select>
        </div>
      </div>
      {!disabled && picks.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {picks.map((p) => (
            <button key={p.label} type="button" onClick={() => onChange(p.value)}
              className={cn('rounded-full border px-2.5 py-1 text-xs font-semibold', p.value === value ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-line text-ink-soft hover:border-blue-300 hover:text-blue-800')}>
              {p.label}
            </button>
          ))}
        </div>
      )}
      <div id={`${id}-check`} className="mt-2 text-[0.82rem]">
        {iso ? (
          <p className={cn('flex items-start gap-1.5', past && !disabled ? 'text-coral-700' : 'text-ink-soft')}>
            <CalendarClock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              <b className="font-semibold text-indigo-ink">{formatAddis(iso)}</b> Addis Ababa time
              <span className="text-ink-muted"> · local clock {ethiopianClockText(iso)} · </span>
              {spanFromNow(iso)}{past && !disabled ? ' (already passed)' : ''}
            </span>
          </p>
        ) : <p className="text-ink-muted">{optional ? 'Not set.' : 'Pick a day.'}</p>}
        {problem && <p role="alert" className="mt-1 font-medium text-coral-700">{problem}</p>}
      </div>
    </fieldset>
  );
}
