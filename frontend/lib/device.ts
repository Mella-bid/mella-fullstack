/** Same labelling rules as the API so activity and session lists read consistently. */
export function describeDevice(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const os = /Windows/i.test(userAgent) ? 'Windows' : /Android/i.test(userAgent) ? 'Android'
    : /iPhone|iPad|iOS/i.test(userAgent) ? 'iOS' : /Mac OS X|Macintosh/i.test(userAgent) ? 'macOS'
    : /Linux/i.test(userAgent) ? 'Linux' : 'Unknown OS';
  const browser = /Edg\//i.test(userAgent) ? 'Edge' : /OPR\/|Opera/i.test(userAgent) ? 'Opera'
    : /Firefox\//i.test(userAgent) ? 'Firefox' : /Chrome\//i.test(userAgent) ? 'Chrome'
    : /Safari\//i.test(userAgent) ? 'Safari' : 'Browser';
  return `${browser} on ${os}`;
}
