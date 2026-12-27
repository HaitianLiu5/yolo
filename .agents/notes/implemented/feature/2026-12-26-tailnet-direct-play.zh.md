# Agent Note：经用户本人的 Tailscale 网络直连播放

Status: implemented

[English](2026-12-26-tailnet-direct-play.md) | 中文

## 问题

用户本人在节点的机器上和外面的电脑上都运行着 Tailscale，自然以为 Yolo 会用它。以前并不会：页面和媒体都走控制面的公网地址，节点没有监听任何 Tailscale 地址；远程直连又关着，所以那台电脑经[中转](../architecture/2026-10-13-media-off-the-worker.zh.md)播放，最高 4.8 Mbps、720p，而这两台机器本来就能互相连通。

## 决策

节点的机器上运行着 Tailscale 时，节点也在它的 Tailscale 地址上提供 `/m/*`，作为一条单独的媒体路径 `tailnet`，排在 `lan` 和 `wan` 之间。它不需要任何设置，设置里也没有开关。

- **节点**（[`service/node/src/tailnet.js`](../../../../service/node/src/tailnet.js)）每分钟在 Tailscale 自己的网络接口（`tailscale0`、`Tailscale` 或 macOS 的 `utun`）上查找 `100.64.0.0/10` 里的地址；其他接口上的这个网段是运营商级 NAT。它用[局域网直连播放](2026-10-12-lan-direct-play.zh.md)的那种监听端口在 `TAILNET_PORT`（9445；0 表示关闭）上监听，只回答这个网段里的对端。私钥和证书在 `.lan/tailnet/` 里。
- **控制面**（[`edge/lan.js`](../../../../service/control/src/edge/lan.js) 里的 `maintainTailnet()`）每次 cron 运行时向节点询问这个地址，有地址才把它命名为 `yolo-tail-<8 位十六进制>.<zone>`，保持一条指向它的仅 DNS 记录，并申请证书，做法和局域网的名字相同。状态保存在 KV 的 `yolo:tailnet` 下。Tailscale 停止时，welcome 不再列出这条路径，名字和证书留着等它回来。这条路径出现之前的节点回答 404，不会得到名字。
- **屏幕**把它和其他路径一起探测，最多等 4 秒，局域网没有回答时就用它。Chrome 把这个网段算作本地网络，要求和局域网相同的权限，这一点 2026-12-26 在 Chrome 里验证过：被拒绝时，页面得不到回答，改走下一条路径。所以「Home network」（家庭网络）开关同时控制两者；车上这个开关默认关闭，因此从不探测它。Apple App 用它不需要权限。
- **画质**和远程直连播放相同：上限 20 Mbps（`TAILNET_MAX_VIDEO_KBPS`），因为离开家时用的是同一条上行带宽；换档按[自适应清晰度](2026-10-11-adaptive-quality.zh.md)。起步按屏幕测得的带宽：只有这个监听端口还回答 `GET /edge/speed`，内容是 8 MB 的随机数据，或 `bytes` 要求的大小，屏幕选中这条路径时给它计时；它慢的时候，由更快的中转承载流（[媒体不经过 Worker](../architecture/2026-10-13-media-off-the-worker.zh.md#path-selection-on-a-device)）。来源插件看到的是 `tunnel`，和局域网以外的每条路径一样。
- **分享链接**从不提供它：朋友不在这个 tailnet 里。

这条记录公开了节点的 Tailscale 地址，只有 tailnet 里的设备才能连上它，正如局域网的记录公开了节点的私有地址。协议号都不变：旧客户端会忽略它不认识的路径。

## 曾考虑的替代方案

**把 Tailscale 地址作为局域网名字的第二条记录。** 浏览器先试一个地址，等一段时间才试另一个，比探测的超时还长；两条路径需要的上限也不同。

**经子网路由使用局域网的监听端口。** 用户本人通告了家里的子网时它可行，但很少有人这样做，而且之后每台设备都会把那个子网经 Tailscale 转发。

**用 `tailscale cert` 和机器的 MagicDNS 名字。** 它不需要 DNS 区域，也能服务没有域名的实例，但要求 tailnet 打开 HTTPS、节点的机器上有 `tailscale` 命令，还要为监听端口多一种取得证书的方式。没有域名的实例目前没有 tailnet 路径，这个方案留给它们。

**设置里的一个开关。** 只有用户本人已经在节点上运行 Tailscale 时才有这条路径，而 `TAILNET_PORT=0` 可以关掉它。

## 后果

用户本人 tailnet 里的电脑或手机，不用路由器端口就能直接从节点播放。速度取决于家里的上行带宽，也取决于 Tailscale 是直接连到节点，还是经它自己的中继；Yolo 看不到这一点，只测量吞吐并随之调整。在 Chrome 里第一次播放需要本地网络权限。Worker 每次 cron 运行多一次对节点的请求，实例多一张要续期的证书。
