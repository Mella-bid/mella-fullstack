import { LoggerService } from '@nestjs/common';

const SENSITIVE = /pass(word)?|token|secret|authorization|cookie|hash|otp/i;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE.test(k) ? '[redacted]' : redact(v, depth + 1);
  }
  return out;
}

/** Structured logger: one JSON object per line, secrets redacted. */
export class JsonLogger implements LoggerService {
  constructor(private readonly silent = false) {}

  private write(level: string, message: unknown, context?: string, extra?: Record<string, unknown>) {
    if (this.silent) return;
    const line = JSON.stringify({
      time: new Date().toISOString(),
      level,
      context,
      message: typeof message === 'string' ? message : redact(message),
      ...(extra ?? {}),
    });
    (level === 'error' ? process.stderr : process.stdout).write(line + '\n');
  }
  log(message: unknown, context?: string) { this.write('info', message, context); }
  error(message: unknown, stack?: string, context?: string) { this.write('error', message, context, stack ? { stack } : undefined); }
  warn(message: unknown, context?: string) { this.write('warn', message, context); }
  debug(message: unknown, context?: string) { this.write('debug', message, context); }
  verbose(message: unknown, context?: string) { this.write('verbose', message, context); }
}
