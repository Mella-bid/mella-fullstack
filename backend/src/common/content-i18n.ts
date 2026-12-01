import { Transform } from 'class-transformer';
import { registerDecorator, ValidationOptions } from 'class-validator';
import { SUPPORTED_LANGUAGES, type Language } from './validators';

/**
 * Translations of content that staff write (auction titles, descriptions, category names).
 * The original text stays in its own columns (written in English or any language); other languages are
 * stored as `{ am: { title, summary, … }, ti: {…}, om: {…} }`. A missing translation falls back to the original.
 */
export const CONTENT_LANGUAGES = SUPPORTED_LANGUAGES.filter((l) => l !== 'en') as Exclude<Language, 'en'>[];
export type ContentTranslations = Partial<Record<Exclude<Language, 'en'>, Record<string, string>>>;

/** The language a client asked for (X-Mella-Lang header), or English. */
export function requestLanguage(header: unknown): Language {
  const v = Array.isArray(header) ? header[0] : header;
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(String(v)) ? (v as Language) : 'en';
}

/** The fields in the requested language, each falling back to the original. */
export function localize<F extends string>(row: Record<F, string | null> & { translations?: unknown }, lang: Language, fields: readonly F[]): Record<F, string | null> {
  const tr = lang === 'en' ? undefined : (row.translations as ContentTranslations | null | undefined)?.[lang];
  return Object.fromEntries(fields.map((f) => [f, tr?.[f]?.trim() ? tr[f] : row[f]])) as Record<F, string | null>;
}

/** Trims every value and drops empty ones and unknown languages/fields, so blank inputs do not hide the original. */
export const CleanTranslations = (fields: readonly string[]) => Transform(({ value }) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const out: ContentTranslations = {};
  for (const lang of CONTENT_LANGUAGES) {
    const entry = (value as Record<string, unknown>)[lang];
    if (!entry || typeof entry !== 'object') continue;
    const kept = Object.fromEntries(fields.flatMap((f) => {
      const s = (entry as Record<string, unknown>)[f];
      return typeof s === 'string' && s.trim() ? [[f, s.trim()]] : [];
    }));
    if (Object.keys(kept).length) out[lang] = kept;
  }
  return out;
});

/** Each value must be text within its field's length limit. */
export function IsTranslations(limits: Record<string, number>, options?: ValidationOptions) {
  return (object: object, propertyName: string) => registerDecorator({
    name: 'isTranslations', target: object.constructor, propertyName,
    options: { message: 'Translations are too long or not text.', ...options },
    validator: {
      validate: (v: unknown) => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
        return Object.values(v as Record<string, Record<string, unknown>>).every((entry) =>
          Object.entries(entry).every(([f, s]) => f in limits && typeof s === 'string' && s.length <= limits[f]));
      },
    },
  });
}
