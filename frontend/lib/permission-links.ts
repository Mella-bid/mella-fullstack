import type { PermissionDef } from '@/types/admin';

/** Mirrors the API: a permission brings everything it requires, transitively. */
export function withRequirements(catalog: PermissionDef[], keys: string[]): string[] {
  const req = new Map(catalog.map((p) => [p.key, p.requires ?? []]));
  const out = new Set<string>();
  const visit = (k: string) => { if (out.has(k)) return; out.add(k); (req.get(k) ?? []).forEach(visit); };
  keys.forEach(visit);
  return [...out];
}

/** Mirrors the API: removing a permission also removes everything that depends on it. */
export function withDependents(catalog: PermissionDef[], keys: string[]): string[] {
  const out = new Set(keys);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of catalog) if (!out.has(p.key) && (p.requires ?? []).some((r) => out.has(r))) { out.add(p.key); grew = true; }
  }
  return [...out];
}
