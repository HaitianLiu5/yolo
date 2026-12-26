import { createServer as createHttpsServer } from "node:https";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";
import { YoloError } from "@useyolo/core";
import { createEdgeListener } from "./edge.js";
import { ADDRESS_CHECK_MS } from "./lan.js";
import { silentLogger } from "./log.js";
import { DEFAULT_WAN_MAX_VIDEO_KBPS } from "./wan.js";

// The node's tailnet listener (Agent Note 2026-12-26-tailnet-direct-play),
// one of the media listeners of edge.js: HTTPS on this machine's Tailscale
// address, for the owner's devices on the same tailnet, wherever they are.
// It exists only while Tailscale runs here: with no such address the node
// answers `address: null`, and the control plane names nothing. The control
// plane configures it through /internal/v1/tailnet as it does the LAN
// listener, and the key and certificate live under <runtime>/.lan/tailnet/.

export const DEFAULT_TAILNET_PORT = 9445;
// Tailscale's own interface: `tailscale0` on Linux, `Tailscale` on Windows,
// and a numbered utun on macOS. An address in its range on any other
// interface is the internet provider's carrier-grade NAT, not a tailnet.
const TAILSCALE_INTERFACES = /^(?:tailscale|utun)/i;

/** An address in 100.64.0.0/10, which Tailscale gives its devices. */
export function isTailnetIPv4(address) {
  const match = /^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(String(address));
  return Boolean(match) && Number(match[1]) >= 64 && Number(match[1]) <= 127;
}

/** This machine's Tailscale IPv4 address, or null while Tailscale is not up. */
export function detectTailnetAddress(interfaces = networkInterfaces()) {
  for (const [name, entries] of Object.entries(interfaces)) {
    if (!TAILSCALE_INTERFACES.test(name)) continue;
    const found = (entries || []).find((entry) => (entry.family === "IPv4" || entry.family === 4) && isTailnetIPv4(entry.address));
    if (found) return found.address;
  }
  return null;
}

/**
 * @param {object} options
 * @param {string} options.runtimeDir  keys and certificates go to <runtimeDir>/.lan/tailnet/
 * @param {object} options.media  the media pipeline
 * @param {Record<string, string | undefined>} [options.env]  TAILNET_PORT, TAILNET_MAX_VIDEO_KBPS
 */
export function createTailnet({
  runtimeDir,
  media,
  env = process.env,
  logger = silentLogger,
  now = () => Date.now(),
  interfaces = () => networkInterfaces(),
  createServer = createHttpsServer,
}) {
  const portValue = Number(env.TAILNET_PORT ?? DEFAULT_TAILNET_PORT);
  const port = Number.isInteger(portValue) && portValue >= 0 && portValue <= 65_535 ? portValue : DEFAULT_TAILNET_PORT;
  const ceiling = Number(env.TAILNET_MAX_VIDEO_KBPS);
  const maxVideoKbps = Number.isFinite(ceiling) && ceiling >= 500 ? Math.floor(ceiling) : DEFAULT_WAN_MAX_VIDEO_KBPS;
  const address = () => (port === 0 ? null : detectTailnetAddress(interfaces()));
  const listener = createEdgeListener({
    path: "tailnet",
    dir: resolve(runtimeDir, ".lan", "tailnet"),
    port,
    addresses: () => [address()],
    media,
    speed: true,
    refusePeer: (peer) => (isTailnetIPv4(peer) ? null : new YoloError("forbidden", "Only devices on the tailnet")),
    logger,
    now,
    createServer,
  });
  let watcher = null;

  return {
    maxVideoKbps,

    // Listen when the saved name, key, and chain are complete, and follow
    // Tailscale as it starts, stops, or changes its address.
    async start() {
      listener.load();
      await listener.reconcile();
      watcher ??= setInterval(() => {
        listener.reconcile().catch((failure) => logger.warn({ err: failure.message }, "Tailnet listener check failed"));
      }, ADDRESS_CHECK_MS);
      watcher.unref?.();
    },

    async close() {
      clearInterval(watcher);
      watcher = null;
      await listener.close();
    },

    /** Whether a stream may be served on the tailnet path now. */
    ready: () => listener.ready(),
    origin: () => (listener.ready() ? listener.origin() : null),

    status: () => ({ ...listener.status(), address: address() }),

    // PUT /internal/v1/tailnet: the name and the allowed page origin.
    // Answers the status and a certificate request for the name.
    async configure({ name, allowOrigin } = {}) {
      if (!address()) throw new YoloError("invalid_request", "Tailscale is not running on this node, or TAILNET_PORT=0");
      const csr = await listener.configure({ name, allowOrigin });
      return { ...this.status(), csr };
    },

    // PUT /internal/v1/tailnet/certificate: the chain for the configured
    // name and this node's key.
    async install(input = {}) {
      await listener.install(input);
      return this.status();
    },
  };
}
