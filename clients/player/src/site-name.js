// The site a web video's link is on, by the name people call it, as the
// Apple apps name it (YoloKit's `MediaItem.site`): Bilibili, YouTube; another
// site by its name without the domain's end, capitalized. Null for a library
// item.

const SITES = [
  ["bilibili.com", "Bilibili"], ["b23.tv", "Bilibili"], ["youtube.com", "YouTube"], ["youtu.be", "YouTube"],
  ["vimeo.com", "Vimeo"], ["twitch.tv", "Twitch"], ["x.com", "X"], ["twitter.com", "X"],
  ["douyin.com", "Douyin"], ["tiktok.com", "TikTok"], ["instagram.com", "Instagram"], ["facebook.com", "Facebook"],
  ["nicovideo.jp", "Niconico"], ["ixigua.com", "Xigua"], ["weibo.com", "Weibo"], ["dailymotion.com", "Dailymotion"],
];
const ENDS = new Set(["co", "com", "net", "org", "ac", "gov"]);

export function siteName(source) {
  if (!source?.url) return null;
  let host;
  try {
    host = new URL(source.url).hostname.toLowerCase();
  } catch {
    return null;
  }
  const known = SITES.find(([domain]) => host === domain || host.endsWith(`.${domain}`));
  if (known) return known[1];
  if (/^[\d.]+$/.test(host)) return host;
  // The label before the domain's end: "video.example.co.uk" → Example.
  const labels = host.split(".");
  let index = labels.length - 2;
  if (index > 0 && ENDS.has(labels[index]) && labels.at(-1).length === 2) index -= 1;
  const label = labels[index];
  return label ? label[0].toUpperCase() + label.slice(1) : host;
}
