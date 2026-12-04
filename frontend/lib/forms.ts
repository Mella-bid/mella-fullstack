import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from './api';
import { fieldErrorText } from './error-text';

/** Copies API field errors onto the form. Returns true when at least one field was set. */
export function applyApiErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fieldMap: Record<string, Path<T>> = {},
): boolean {
  if (!(error instanceof ApiError) || !error.fieldErrors) return false;
  let any = false;
  for (const [field, messages] of Object.entries(error.fieldErrors)) {
    const target = (fieldMap[field] ?? field) as Path<T>;
    setError(target, { type: 'server', message: fieldErrorText(error, messages[0]) });
    any = true;
  }
  return any;
}

/** Error text for display, in the page's language (see lib/error-text.ts). */
export { errorText as errorMessage } from './error-text';
