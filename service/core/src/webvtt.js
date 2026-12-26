// WebVTT, the one text subtitle format screens render (Agent Note
// 2026-10-07-capability-negotiation): what the node and the source plugins
// write, from cues or from SubRip.

const pad = (value, width = 2) => String(value).padStart(width, "0");

/** Seconds as a cue time, "hh:mm:ss.mmm"; a negative time is 0. */
export function vttTimestamp(seconds) {
  const millis = Math.max(0, Math.round(seconds * 1000));
  return `${pad(Math.floor(millis / 3_600_000))}:${pad(Math.floor(millis / 60_000) % 60)}:${pad(Math.floor(millis / 1000) % 60)}.${pad(millis % 1000, 3)}`;
}

/** WebVTT of `cues` ({ start, end, settings?, text }, seconds); the text goes in as it is. */
export function vttFromCues(cues) {
  return `WEBVTT\n\n${cues.map((cue) => `${vttTimestamp(cue.start)} --> ${vttTimestamp(cue.end)}${cue.settings ?? ""}\n${cue.text}`).join("\n\n")}\n`;
}

/** SubRip (SRT) as WebVTT: a header, LF line ends, and dots before milliseconds. */
export function srtToVtt(srt) {
  return `WEBVTT\n\n${String(srt)
    .replace(/^﻿/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2")}`;
}
