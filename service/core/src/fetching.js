// The parts of a bounded, cancellable HTTP request that the player and the
// media node share (Agent Note 2026-12-01-canonical-implementations): which
// answers are worth asking again, how long a Retry-After asks to wait, a
// wait or a promise that an AbortSignal cuts short, and a body read with a
// size limit. Each side keeps its own retry policy around them.

/** The signal's own reason when it is an Error, else `fallback`. */
export function abortReason(signal, fallback) {
  return signal?.reason instanceof Error ? signal.reason : fallback;
}

/**
 * An answer that may pass if asked again: a timeout, too early, too many
 * requests, or a server error. A denied request (401, 403) never does with
 * the same credentials and URL.
 */
export const isRetryableStatus = (status) => status === 408 || status === 425 || status === 429 || status >= 500;

/**
 * The wait a Retry-After header asks for, in milliseconds: seconds, or an
 * HTTP date; null when absent or unreadable.
 */
export function retryAfterMs(value, now = Date.now()) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) return Math.ceil(Number(text) * 1000);
  const at = Date.parse(text);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

/** `promise`, unless `signal` aborts first: then its reason, or an Error saying `fallbackMessage`. */
export function raceWithAbort(promise, signal, fallbackMessage) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortReason(signal, new Error(fallbackMessage)));
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      reject(abortReason(signal, new Error(fallbackMessage)));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    Promise.resolve(promise).then((value) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      resolve(value);
    }, (error) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      reject(error);
    });
  });
}

/** Wait `ms`, unless `signal` aborts first. */
export function abortableWait(ms, signal, fallbackMessage = "Aborted") {
  if (!ms) return signal?.aborted ? Promise.reject(abortReason(signal, new Error(fallbackMessage))) : Promise.resolve();
  let timer;
  const waited = new Promise((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return raceWithAbort(waited, signal, fallbackMessage).finally(() => clearTimeout(timer));
}

/**
 * A response's body as bytes, read until `signal` aborts or it passes
 * `maxBytes`, when `tooLarge()` makes the error to throw (the declared
 * length is checked first). The reader is cancelled on any failure.
 */
export async function readBoundedBytes(response, { signal, maxBytes, tooLarge, abortMessage = "Body read aborted" }) {
  const declaredBytes = Number(response.headers?.get?.("content-length"));
  if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
    await response.body?.cancel?.().catch(() => {});
    throw tooLarge();
  }
  if (!response.body?.getReader) {
    const bytes = new Uint8Array(await raceWithAbort(response.arrayBuffer(), signal, abortMessage));
    if (bytes.byteLength > maxBytes) throw tooLarge();
    return bytes;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { value, done } = await raceWithAbort(reader.read(), signal, abortMessage);
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) throw tooLarge();
      chunks.push(value);
    }
  } catch (error) {
    try { await reader.cancel(error); } catch {}
    throw error;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
