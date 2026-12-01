// Subtitle text as WebVTT, the one text format screens render (Agent Note
// 2026-10-07-capability-negotiation).

/** SubRip (SRT) as WebVTT: a header, LF line ends, and dots before milliseconds. */
export function srtToVtt(srt) {
  return `WEBVTT\n\n${String(srt)
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2")}`;
}
