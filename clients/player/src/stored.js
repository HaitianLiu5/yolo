// What this screen keeps in the browser between loads: every read and write
// of localStorage and sessionStorage goes through here. A private window, a
// full quota, or storage the browser blocks makes them throw; then a read
// finds nothing and a write is lost, so what it kept lasts for this page
// only. `session: true` is the tab's sessionStorage, which a reload keeps
// and a new tab does not.

function area(session) {
  try {
    return (session ? globalThis.sessionStorage : globalThis.localStorage) ?? null;
  } catch {
    return null;
  }
}

/** The text kept under `key`, or null. */
export function readStored(key, { session = false } = {}) {
  try {
    return area(session)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/**
 * Keep `value` (text) under `key`; null, undefined, or "" removes it. False
 * when the browser refused, a full quota included.
 */
export function writeStored(key, value, { session = false } = {}) {
  const store = area(session);
  if (!store) return false;
  try {
    if (value == null || value === "") store.removeItem(key);
    else store.setItem(key, String(value));
    return true;
  } catch {
    return false;
  }
}

/** The JSON value kept under `key`, or null when there is none or it does not parse. */
export function readStoredJson(key, options) {
  try {
    return JSON.parse(readStored(key, options) ?? "null");
  } catch {
    return null;
  }
}

/** Keep `value` as JSON under `key`; null or undefined removes it. */
export function writeStoredJson(key, value, options) {
  return writeStored(key, value == null ? null : JSON.stringify(value), options);
}

/** Remove every key that starts with `prefix`, but `except`. */
export function removeStored(prefix, { except = null, session = false } = {}) {
  const store = area(session);
  if (!store) return;
  try {
    for (let index = store.length - 1; index >= 0; index -= 1) {
      const key = store.key(index);
      if (key?.startsWith(prefix) && key !== except) store.removeItem(key);
    }
  } catch {
    // Blocked: nothing was kept.
  }
}
