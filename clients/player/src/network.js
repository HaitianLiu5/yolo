import { abortableWait, abortReason, isRetryableStatus, raceWithAbort, readBoundedBytes } from "@useyolo/core";

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_BODY_BYTES = 4 * 1024 * 1024;
const DEFAULT_RETRY_DELAYS_MS = [300, 900];

export class NetworkRequestError extends Error {
  constructor(message, { code = "NETWORK_REQUEST_FAILED", status = null, cause = null } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = "NetworkRequestError";
    this.code = code;
    this.status = status;
  }
}

// A failed fetch (no answer at all) or a timeout, as opposed to an error
// the server returned.
export function isNetworkFailure(error) {
  if (!error) return false;
  if (typeof error.status === "number" && error.status > 0) return false;
  if (error.name === "TypeError" || error.name === "AbortError") return true;
  return ["REQUEST_TIMEOUT", "NETWORK_REQUEST_FAILED", "HTTP_RETRYABLE"].includes(error.code);
}

function isIdempotent(method) {
  return ["GET", "HEAD", "OPTIONS"].includes(String(method || "GET").toUpperCase());
}

const readBody = (response, { maxBytes, label, signal }) => readBoundedBytes(response, {
  signal,
  maxBytes,
  abortMessage: `${label} body read aborted`,
  tooLarge: () => new NetworkRequestError(`${label} response is too large`, { code: "RESPONSE_TOO_LARGE", status: response.status }),
});

async function runAttempt(input, init, {
  timeoutMs,
  maxBytes,
  label,
  fetchFn,
}) {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const forwardAbort = () => controller.abort(abortReason(externalSignal, new Error(`${label} aborted`)));
  externalSignal?.addEventListener("abort", forwardAbort, { once: true });
  const timeout = setTimeout(() => {
    const error = new NetworkRequestError(`${label} timed out after ${timeoutMs}ms`, {
      code: "REQUEST_TIMEOUT",
    });
    controller.abort(error);
  }, timeoutMs);

  try {
    const response = await raceWithAbort(
      fetchFn(input, { ...init, signal: controller.signal }),
      controller.signal,
      `${label} aborted`,
    );
    const bytes = await readBody(response, { maxBytes, label, signal: controller.signal });
    return { response, bytes };
  } catch (error) {
    if (externalSignal?.aborted) throw abortReason(externalSignal, error);
    if (controller.signal.aborted) throw abortReason(controller.signal, error);
    throw error;
  } finally {
    clearTimeout(timeout);
    externalSignal?.removeEventListener("abort", forwardAbort);
  }
}

// `retryStatus(status)` says which answers are tried again (by default 408,
// 425, 429, and 5xx); an answer it leaves out is returned as it is.
export async function requestBytes(input, init = {}, {
  timeoutMs = DEFAULT_TIMEOUT_MS,
  retries = isIdempotent(init.method) ? DEFAULT_RETRY_DELAYS_MS.length : 0,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  retryStatus = isRetryableStatus,
  maxBytes = DEFAULT_MAX_BODY_BYTES,
  label = "Request",
  fetchFn = globalThis.fetch,
} = {}) {
  if (typeof fetchFn !== "function") throw new TypeError("fetch is unavailable");
  const retryCount = Math.max(0, Number(retries) || 0);
  let lastError = null;

  for (let attempt = 0; attempt <= retryCount; attempt += 1) {
    if (init.signal?.aborted) throw abortReason(init.signal, new Error(`${label} aborted`));
    try {
      const result = await runAttempt(input, init, { timeoutMs, maxBytes, label, fetchFn });
      if (retryStatus(result.response.status) && attempt < retryCount) {
        lastError = new NetworkRequestError(`${label} failed with ${result.response.status}`, {
          code: "HTTP_RETRYABLE",
          status: result.response.status,
        });
      } else {
        return result;
      }
    } catch (error) {
      lastError = error;
      if (init.signal?.aborted || error?.code === "RESPONSE_TOO_LARGE" || attempt >= retryCount) throw error;
    }
    const delayMs = retryDelaysMs[Math.min(attempt, retryDelaysMs.length - 1)] || 0;
    await abortableWait(delayMs, init.signal, `${label} aborted`);
  }
  throw lastError || new NetworkRequestError(`${label} failed`);
}

function decodeBody(bytes) {
  return new TextDecoder().decode(bytes);
}

export async function requestText(input, init = {}, options = {}) {
  const { response, bytes } = await requestBytes(input, init, options);
  return {
    ok: response.ok,
    status: response.status,
    headers: response.headers,
    text: decodeBody(bytes),
  };
}

export async function requestJson(input, init = {}, options = {}) {
  const result = await requestText(input, init, options);
  let data = null;
  if (result.text) {
    try {
      data = JSON.parse(result.text);
    } catch (cause) {
      throw new NetworkRequestError(`${options.label || "Request"} returned invalid JSON`, {
        code: "INVALID_JSON",
        status: result.status,
        cause,
      });
    }
  }
  return { ...result, data };
}
