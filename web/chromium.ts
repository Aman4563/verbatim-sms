/**
 * From this version on, Chromium knows the header `Connection-Allowlist`. It closes the one way out of the frame that we
 * know of and that no page can close by itself. In an older one the page says that this way is open.
 */
export const CLOSED_SINCE = 152;

/** The version of the Chromium in a browser, or null. Edge and others name it too, and Chrome on an iPhone has none. */
export function versionOf(userAgent: string): number | null {
  const version = /Chrome\/(\d+)/.exec(userAgent)?.[1];
  return version === undefined ? null : Number(version);
}
