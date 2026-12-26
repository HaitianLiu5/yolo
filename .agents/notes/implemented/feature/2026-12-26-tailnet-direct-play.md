# Agent Note: Play directly over the owner's Tailscale network

Status: implemented

English | [中文](2026-12-26-tailnet-direct-play.zh.md)

## Problem

An owner who runs Tailscale on the node's machine and on a computer away from home expects Yolo to use it. It did not: the page and its media go to the control plane's public address, the node listened on no Tailscale address, and with remote direct play off the computer played through [the relay](../architecture/2026-10-13-media-off-the-worker.md), at 4.8 Mbps and 720p at most, while the two machines could already reach each other.

## Decision

While Tailscale runs on the node's machine, the node also serves `/m/*` on its Tailscale address, as a media path of its own, `tailnet`, between `lan` and `wan`. It needs no setup and no switch in settings.

- **The node** ([`service/node/src/tailnet.js`](../../../../service/node/src/tailnet.js)) looks every minute for an address in `100.64.0.0/10` on Tailscale's own interface (`tailscale0`, `Tailscale`, or a macOS `utun`); that range on any other interface is an internet provider's carrier-grade NAT. It listens there on `TAILNET_PORT` (9445; 0 turns it off) with the listener [LAN direct play](2026-10-12-lan-direct-play.md) uses, and answers only peers in that range. Its key and certificate are in `.lan/tailnet/`.
- **The control plane** (`maintainTailnet()` in [`edge/lan.js`](../../../../service/control/src/edge/lan.js)) asks the node for the address on each cron run, and only then names it `yolo-tail-<8 hex digits>.<zone>`, keeps a DNS-only record of the address, and orders a certificate, as for the LAN name. Its state is under `yolo:tailnet` in KV. When Tailscale stops, the path leaves the welcome and the name and certificate stay for its return. A node from before this path answers 404 and gets no name.
- **A screen** probes it beside the others, for at most 4 seconds, and takes it when the LAN does not answer. Chrome counts the range as the local network and asks the same permission as for the LAN, checked in Chrome on 2026-12-26: refused, the page gets no answer and plays by the next path. So the "Home network" switch governs both, and a car, where it is off by default, never probes. The Apple apps need no permission for it.
- **Quality** is remote direct play's: a ceiling of 20 Mbps (`TAILNET_MAX_VIDEO_KBPS`), since away from home it is the same upload, and the steps of [adaptive quality](2026-10-11-adaptive-quality.md). It starts at what the screen measures: this listener alone also answers `GET /edge/speed`, 8 MB of noise or the `bytes` asked for, which the screen times when it takes the path; where it is slow, a faster relay carries the streams ([media off the Worker](../architecture/2026-10-13-media-off-the-worker.md#path-selection-on-a-device)). A source plugin sees `tunnel`, as on every path but the LAN.
- **Share links** never offer it: a friend is not on the tailnet.

The record publishes the node's Tailscale address, which only devices on the tailnet can reach, as the LAN record publishes its private one. No protocol number changes: an older client ignores a path it does not know.

## Alternatives considered

**The Tailscale address as a second record of the LAN name.** A browser tries one address and waits before the other, longer than the probe does, and the two paths need different ceilings.

**The LAN listener through a subnet router.** It works where the owner advertises the home's subnet, but few do, and every device then routes that subnet through Tailscale.

**`tailscale cert` and the machine's MagicDNS name.** It needs no zone and would serve an instance without a domain, but it needs HTTPS turned on for the tailnet, the `tailscale` command on the node's machine, and a second way to certify a listener. It stays open for an instance without a domain, which has no tailnet path.

**A switch in settings.** The path exists only where the owner already runs Tailscale on the node, and `TAILNET_PORT=0` turns it off.

## Consequences

A computer or phone on the owner's tailnet plays from the node without a router port. How fast depends on the home's upload, and on Tailscale reaching the node directly rather than through one of its own relays, which Yolo does not see: it measures the throughput and adapts. The first play in Chrome needs the local network permission. The Worker makes one more node request per cron run, and the instance has one more certificate to renew.
