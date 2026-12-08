import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DASHBOARD_NAMESPACES } from '@/i18n/client-messages';

const ROOT = resolve(__dirname, '..');

/** Resolves an `@/…` or relative import to a source file, if it is one of ours. */
function resolveImport(spec: string, from: string): string | null {
  const base = spec.startsWith('@/') ? join(ROOT, spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  for (const f of [`${base}.tsx`, `${base}.ts`, join(base, 'index.tsx'), join(base, 'index.ts')]) if (existsSync(f)) return f;
  return null;
}

/** Translation namespaces used by everything a set of entry files imports, following our own imports. */
function namespacesReachableFrom(entries: string[]) {
  const seen = new Map<string, boolean>();
  const used = new Map<string, string>();
  const queue: [string, boolean][] = entries.map((e) => [e, false]);
  while (queue.length) {
    const [file, importedByClient] = queue.pop()!;
    const src = readFileSync(file, 'utf8');
    // Server components read their text on the server. A file is client code if it says so or a client file imports it.
    const client = importedByClient || /^\s*['"]use client['"]/.test(src);
    if (seen.get(file) === true || (seen.has(file) && !client)) continue;
    seen.set(file, client);
    if (client) for (const m of src.matchAll(/useTranslations\(\s*['"]([\w-]+)/g)) used.set(m[1], file.slice(ROOT.length + 1));
    for (const m of src.matchAll(/from\s+['"]((?:@\/|\.)[^'"]+)['"]/g)) {
      const next = resolveImport(m[1], file);
      if (next) queue.push([next, client]);
    }
  }
  return used;
}

function pagesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? pagesUnder(p) : /\.(tsx|ts)$/.test(name) ? [p] : [];
  });
}

describe('dashboard translations', () => {
  it('ship every namespace the dashboard’s client components use', () => {
    const used = namespacesReachableFrom(pagesUnder(join(ROOT, 'app', 'dashboard')));
    const missing = [...used].filter(([ns]) => !(DASHBOARD_NAMESPACES as readonly string[]).includes(ns)).map(([ns, file]) => `${ns} (${file})`);
    expect(missing).toEqual([]);
  }, 30_000); // reads every dashboard source file: slow when the whole suite runs at once
});
