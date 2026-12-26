import { state } from "./state.js";
import { h } from "./dom.js";
import { t } from "./i18n.js";
import { setTracks } from "./playback.js";
import { closeMenus, showPlaybackNotice } from "./controls.js";
import { leaveView } from "./player-menu.js";

// The player's subtitle and audio menus: their choices, drawn from the
// tracks Yolo sent (state.tracks), with the chosen ones checked. controls.js
// opens and closes them, the audio tracks' in the gear's menu; a choice goes to Yolo, which saves it for the item
// and sends the tracks again.

const btnSubs = document.getElementById("btn-subs");
const subsPanel = document.getElementById("subs-panel");
const subsList = document.getElementById("subs-list");
const btnAudio = document.getElementById("btn-audio");
const audioList = document.getElementById("audio-list");

// A language's name in that language ("中文", "English", "日本語"), or "".
function nativeLanguageName(tag) {
  if (!tag || /^und\b/i.test(tag)) return "";
  try {
    const name = new Intl.DisplayNames([tag], { type: "language" }).of(tag);
    return name && name !== tag ? name.charAt(0).toLocaleUpperCase(tag) + name.slice(1) : "";
  } catch {
    return "";
  }
}

// One choice in a menu: pressed while it is chosen, which the check mark
// shows (style.css).
export function choice({ label, detail = null, chosen, onChoose }) {
  return h("button", {
    type: "button",
    "aria-pressed": String(chosen),
    onclick: (event) => {
      event.stopPropagation();
      onChoose();
    },
  }, label, detail ? h("small", {}, detail) : null);
}

// The source's name for the track, else its language's own name; a
// machine-made track carries an AI badge rather than words in its name.
function subtitleLabel(track) {
  const name = track.name || nativeLanguageName(track.language) || track.language || t("Unknown");
  return h("span", {}, name, track.auto ? h("span", { class: "track-ai", "aria-label": t("automatic") }, "AI") : null);
}

export function updateSubsUI() {
  const subtitles = state.tracks.subtitles || [];
  if (!subtitles.length) {
    btnSubs.classList.add("hidden");
    subsPanel.classList.add("hidden");
    return;
  }
  btnSubs.classList.remove("hidden");
  const selected = new Set(state.tracks.selected?.subtitles || []);
  btnSubs.classList.toggle("active", selected.size > 0);
  // Text tracks can be shown together (two languages at once); a burned-in
  // track replaces whatever else is shown.
  const toggle = (track) => {
    if (track.delivery !== "vtt" || [...selected].some((id) => subtitles.find((candidate) => candidate.id === id)?.delivery !== "vtt")) {
      chooseSubtitles(selected.has(track.id) ? [] : [track.id]);
      return;
    }
    const next = new Set(selected);
    if (next.has(track.id)) next.delete(track.id);
    else next.add(track.id);
    chooseSubtitles([...next]);
  };
  subsList.replaceChildren(
    h("div", { class: "track-heading" }, t("Subtitles")),
    choice({ label: h("span", {}, t("Off")), chosen: !selected.size, onChoose: () => chooseSubtitles([]) }),
    ...subtitles.map((track) => choice({ label: subtitleLabel(track), chosen: selected.has(track.id), onChoose: () => toggle(track) })),
  );
}

let trackRequest = 0;

// The choice is Yolo's: it saves it for this item (and as the default for
// the next), then sends `tracks` (or a new stream when the picture changes).
async function chooseSubtitles(ids) {
  subsPanel.classList.add("hidden");
  const request = ++trackRequest;
  try {
    await setTracks({ subtitles: ids });
  } catch (error) {
    if (request !== trackRequest) return;
    // A line over the picture, which plays on: the menu is there to try again.
    showPlaybackNotice(t("Could not change subtitles: {message}", { message: error.message }));
  }
}

// The track that plays, on the menu's row.
function showAudioName(track) {
  btnAudio.querySelector(".menu-value").textContent = track ? track.name || track.language || t("Unknown") : "";
}

// Audio renditions inside the stream itself (an HLS playlist's), which the
// <video> engine switches without a new stream; only when the source lists
// no audio tracks of its own (Agent Note 2026-10-12-two-playback-engines).
function updateRenditionUI(renditions) {
  btnAudio.classList.remove("hidden");
  showAudioName(renditions.find((rendition) => rendition.active));
  audioList.replaceChildren(...renditions.map((rendition) => choice({
    label: h("span", {}, rendition.name || nativeLanguageName(rendition.language) || rendition.language || t("Unknown")),
    chosen: Boolean(rendition.active),
    onChoose: () => {
      closeMenus();
      state.player?.selectAudioRendition?.(rendition.id);
      updateAudioUI();
    },
  })));
}

// A share link's page plays the audio its stream has: another of the
// source's tracks would need a stream that is the owner's to choose
// (share.js). The stream's own renditions still switch here.
const onSharePage = () => document.documentElement.dataset.share !== undefined;

export function updateAudioUI() {
  const tracks = state.tracks.audio || [];
  const hasTrackSelection = tracks.length > 1 && !onSharePage();
  const renditions = !tracks.length ? state.player?.audioRenditions?.() || [] : [];
  if (renditions.length > 1) {
    updateRenditionUI(renditions);
    return;
  }

  // The button opens a list to choose from: with one track, or none this
  // page may choose, it stays hidden.
  if (!hasTrackSelection) {
    btnAudio.classList.add("hidden");
    leaveView("audio");
    return;
  }
  btnAudio.classList.remove("hidden");

  const active = state.tracks.selected?.audio ?? tracks.find((track) => track.default)?.id ?? null;
  showAudioName(tracks.find((track) => String(active) === String(track.id)));
  audioList.replaceChildren(...tracks.map((track) => choice({
    label: h("span", {}, track.name || nativeLanguageName(track.language) || track.language || t("Unknown")),
    detail: track.detail,
    chosen: String(active) === String(track.id),
    onChoose: () => {
      closeMenus();
      setTracks({ audio: track.id }).catch((error) => showPlaybackNotice(t("Could not change audio: {message}", { message: error.message })));
    },
  })));
}
