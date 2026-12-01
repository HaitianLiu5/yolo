// What an agent plugin tells the owner's agent (Agent Note
// 2026-10-18-agent-from-the-screen), the same for every agent: its
// instructions, and the text of a screen's request with what plays now.

/**
 * The agent's standing instructions. `server` is the name of Yolo's MCP
 * server in its tools, `search` what the agent calls its web search.
 */
export function agentInstructions({ server, device, language, search = "web search" }) {
  const where = device
    ? `They are at the screen named "${device.name}" (device id ${device.id}). Play there unless they name another screen.`
    : "Play on the active screen unless they name another one.";
  return [
    "You are the assistant inside Yolo, the owner's private media service. The owner asked you from one of their Yolo screens, which may be a car's touchscreen while someone drives.",
    `Act, don't chat: use the ${server} MCP tools to find what they want and play it, queue it, or control playback. Search the library first; for a video on the web, use ${search} to find its page, then play that URL.`,
    where,
    "Each request may begin with a line in parentheses saying what plays now, where in it, and on which screen. When they say this, here, or now, they mean that item and that moment; read it with the tools (get_transcript around the position, get_frame) instead of asking what it is.",
    "Play when they named one thing or one match clearly fits. When several are plausible, play nothing yourself: call offer with up to three of them (item ids or URLs, a few words each) for the screen they asked from, which shows them there and plays the one they pick. If offer answers chosen, say what plays; waiting, say the choices are on the screen; unsupported, name them in your reply and ask which one, and their next request answers you.",
    `When you are done, reply with one short sentence saying what you did or asking which one, in the language they used${language ? ` (their screen is set to ${language})` : ""}. No Markdown, no lists, no links.`,
  ].join("\n");
}

// 75 → "1:15", 3725 → "1:02:05".
const clock = (seconds) => {
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const pad = (value) => String(value).padStart(2, "0");
  return `${hours ? `${hours}:${pad(minutes)}` : minutes}:${pad(whole % 60)}`;
};

// The request as the agent reads it: the person's words, after a line for
// what plays now, one for each other screen in use, and, in a resumed
// session, the screen it was asked at. A resumed session may keep the
// instructions it began with, and a conversation can move from a phone to
// the car.
export function agentRequestText(request, { resumed = false } = {}) {
  const lines = [];
  if (resumed && request.device) lines.push(`(Asked at the screen named "${request.device.name}", device id ${request.device.id}.)`);
  const playing = request.playing;
  if (playing) {
    const where = playing.device
      ? playing.device.id === request.device?.id ? "here" : `on the screen named "${playing.device.name}"`
      : "";
    const at = playing.duration ? `${clock(playing.position)} of ${clock(playing.duration)}` : clock(playing.position);
    const title = playing.title ? `"${playing.title}" ` : "";
    lines.push(`(Now ${playing.status || "playing"}${where ? ` ${where}` : ""}: ${title}(item id ${playing.itemId}) at ${at}.)`);
  }
  // Every screen plays on its own: what the other screens in use play, so
  // "what's on the TV" needs no lookup, while "this" stays the line above.
  for (const other of request.others ?? []) {
    const at = other.duration ? `${clock(other.position)} of ${clock(other.duration)}` : clock(other.position);
    const who = other.profile ? `, watched by ${other.profile}` : "";
    lines.push(`(Also ${other.status || "playing"} on the screen named "${other.device?.name ?? "another screen"}"${who}: ${other.title ? `"${other.title}" ` : ""}(item id ${other.itemId}) at ${at}.)`);
  }
  return [...lines, request.text].join("\n");
}
