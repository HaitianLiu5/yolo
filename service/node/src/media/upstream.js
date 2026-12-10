// Upstream HTTP helpers for the media pipeline: bounded retries for transient statuses, a response-header timeout,
// bounded bodies, and an inactivity timeout for streamed bodies.

import { abortableWait, abortReason, isRetryableStatus, raceWithAbort, readBoundedBytes } from "@useyolo/core";

const silent = { warn() {}, info() {}, debug() {}, error() {} };

export const DEFAULT_UPSTREAM_RESPONSE_TIMEOUT_MS = 15_000;
export const DEFAULT_UPSTREAM_BODY_MAX_BYTES = 4 * 1024 * 1024;
const DEFAULT_RETRY_DELAYS_MS = [500, 1_000, 2_000, 4_000, 5_000];

function createAttemptController(signal, timeoutMs, label) {
  const controller = new AbortController();
  const combinedSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  const timer = setTimeout(() => {
    const error = new Error(`${label} upstream response timed out after ${timeoutMs}ms`);
    error.code = "UPSTREAM_RESPONSE_TIMEOUT";
    controller.abort(error);
  }, timeoutMs);
  return {
    controller,
    signal: combinedSignal,
    cleanup() {
      clearTimeout(timer);
    },
  };
}

async function readResponseBytes(response, signal, maxBytes, label) {
  const bytes = await readBoundedBytes(response, {
    signal,
    maxBytes,
    abortMessage: "Upstream body read aborted",
    tooLarge: () => Object.assign(new Error(`${label} upstream body exceeds ${maxBytes} bytes`), { code: "UPSTREAM_BODY_TOO_LARGE" }),
  });
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export async function fetchWithRetry(url, options = {}, {
  retries = 3,
  label = "fetch",
  responseTimeoutMs = DEFAULT_UPSTREAM_RESPONSE_TIMEOUT_MS,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  fetchFn = globalThis.fetch,
  logger = silent,
} = {}) {
  let lastResponse = null;
  let lastError = null;
  const retryCount = Math.max(0, Number(retries) || 0);

  for (let attempt = 0; attempt <= retryCount; attempt += 1) {
    if (options.signal?.aborted) throw abortReason(options.signal, new Error("Fetch aborted"));
    const attemptState = createAttemptController(options.signal, responseTimeoutMs, label);
    try {
      const response = await raceWithAbort(
        fetchFn(url, { ...options, signal: attemptState.signal }),
        attemptState.signal,
        `${label} aborted`,
      );
      if (response.ok || response.status === 206) return response;
      if (!isRetryableStatus(response.status) || attempt >= retryCount) return response;

      await response.body?.cancel?.().catch(() => {});
      lastResponse = response;
      logger?.warn?.({ label, status: response.status, attempt: attempt + 1, retries: retryCount }, "Retrying fetch");
    } catch (error) {
      if (options.signal?.aborted) throw abortReason(options.signal, error);
      lastError = attemptState.signal.aborted
        ? abortReason(attemptState.signal, error)
        : error;
      if (attempt >= retryCount) break;
      logger?.warn?.({ label, err: lastError?.message, attempt: attempt + 1, retries: retryCount }, "Retrying fetch after error");
    } finally {
      attemptState.cleanup();
    }

    const delayMs = retryDelaysMs[Math.min(attempt, retryDelaysMs.length - 1)] || 0;
    await abortableWait(delayMs, options.signal, "Fetch aborted");
  }

  if (lastError) throw lastError;
  if (lastResponse) return lastResponse;
  throw new Error(`${label} failed`);
}

export async function fetchTextWithRetry(url, options = {}, retryOptions = {}) {
  const { response, bytes } = await fetchBytesWithRetry(url, options, retryOptions);
  return { response, body: bytes.toString("utf8") };
}

export async function fetchBytesWithRetry(url, options = {}, {
  timeoutMs = DEFAULT_UPSTREAM_RESPONSE_TIMEOUT_MS,
  maxBytes = DEFAULT_UPSTREAM_BODY_MAX_BYTES,
  ...retryOptions
} = {}) {
  const timeoutController = new AbortController();
  const forwardAbort = () => timeoutController.abort(abortReason(options.signal, new Error("Fetch aborted")));
  options.signal?.addEventListener("abort", forwardAbort, { once: true });
  const timer = setTimeout(() => {
    const error = new Error(`${retryOptions.label || "fetch"} upstream body timed out after ${timeoutMs}ms`);
    error.code = "UPSTREAM_BODY_TIMEOUT";
    timeoutController.abort(error);
  }, timeoutMs);

  try {
    const response = await fetchWithRetry(
      url,
      { ...options, signal: timeoutController.signal },
      { ...retryOptions, responseTimeoutMs: timeoutMs },
    );
    const bytes = await readResponseBytes(
      response,
      timeoutController.signal,
      maxBytes,
      retryOptions.label || "fetch",
    );
    return { response, bytes };
  } catch (error) {
    if (options.signal?.aborted) throw abortReason(options.signal, error);
    if (timeoutController.signal.aborted) throw abortReason(timeoutController.signal, error);
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", forwardAbort);
  }
}
