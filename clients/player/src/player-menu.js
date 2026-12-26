import { DANMAKU_OPACITY_STEPS } from "@useyolo/core";
import { closeMenus, showControls, showPlaybackNotice } from "./controls.js";
import { h, segmented, switchButton } from "./dom.js";
import { t } from "./i18n.js";
import { choice } from "./track-menus.js";
import { state } from "./state.js";

// The player's gear (Agent Note 2026-07-13-in-car-design-principles): one menu
// of what can change about what plays, as the Apple apps' gear has it. Its
// rows are in index.html; each opens its choices in the menu's place. The
// speed's are controls.js's and the audio tracks' track-menus.js's; quality
// and danmaku are drawn here. The settings of the screen and of Yolo stay on
// the home screen.

const menu = document.getElementById("player-menu");
const views = [...menu.querySelectorAll(".menu-view")];
const rowFor = (view) => menu.querySelector(`.menu-row[data-view="${view}"]`);
const setValue = (view, text) => {
  rowFor(view).querySelector(".menu-value").textContent = text;
};

function showView(name, { focus = false } = {}) {
  const from = views.find((view) => !view.classList.contains("hidden"))?.dataset.view;
  for (const view of views) view.classList.toggle("hidden", view.dataset.view !== name);
  menu.scrollTop = 0;
  if (!focus) return;
  if (name === "root") rowFor(from)?.focus();
  else menu.querySelector(`.menu-view[data-view="${name}"] .menu-back`)?.focus();
}

// The rungs offered (quality.js), by the picture such a rate usually carries.
// The sources choose the picture for a rate themselves, so the rate stands
// beside it.
const PICTURES = new Map([[700, "360p"], [1500, "480p"], [4000, "720p"], [9000, "1080p"]]);
const rateText = (kbps) => (kbps >= 1000 ? `${kbps / 1000} Mbps` : `${kbps} kbps`);
const STANDARD_HEIGHTS = [240, 360, 480, 720, 1080, 1440, 2160];

/** The name of a picture's size ("720p"): of the 16:9 picture it fills, so a wide film's is not smaller. */
export function pictureName(width, height) {
  if (!(width > 0) || !(height > 0)) return null;
  const lines = width >= height ? Math.max(height, (width * 9) / 16) : width;
  return `${STANDARD_HEIGHTS.reduce((best, step) => (Math.abs(step - lines) < Math.abs(best - lines) ? step : best))}p`;
}

function playingPicture() {
  const { video, canvas } = state.player ?? {};
  return pictureName(video?.videoWidth || canvas?.width, video?.videoHeight || canvas?.height);
}

/**
 * @param {object} options
 * @param {object} options.quality  the page's controller (quality.js)
 * @param {(cap: number | null | undefined) => Promise<void>} options.chooseQuality  quality-monitor.js
 * @param {object} options.danmakuSettings  danmaku-settings.js
 * @param {() => boolean} options.danmakuAvailable  whether the item has comments
 * @param {() => boolean} options.homeNetworkHelps  whether this screen is on the relay and could try the home network
 */
export function initPlayerMenu({ quality, chooseQuality, danmakuSettings, danmakuAvailable, homeNetworkHelps }) {
  const qualityList = document.getElementById("quality-list");
  const qualityNote = document.getElementById("quality-note");
  const danmakuOptions = document.getElementById("danmaku-options");

  function drawQuality() {
    const chosen = quality.chosen;
    const playing = playingPicture();
    const name = chosen === undefined ? t("Auto") : chosen === null ? t("Highest") : PICTURES.get(chosen);
    // What plays now, beside a choice that does not name it.
    setValue("quality", chosen > 0 || !playing ? name : `${name} · ${playing}`);
    const option = (value, label, detail = null) => choice({ label: h("span", {}, label), detail, chosen: chosen === value, onChoose: () => void pick(value) });
    qualityList.replaceChildren(
      option(undefined, t("Auto")),
      option(null, t("Highest")),
      ...quality.choices.filter((kbps) => PICTURES.has(kbps)).reverse().map((kbps) => option(kbps, PICTURES.get(kbps), rateText(kbps))),
    );
    const helps = homeNetworkHelps();
    qualityNote.classList.toggle("hidden", !helps);
    qualityNote.textContent = helps ? t("The relay limits quality. At home, check Media path in Settings.") : "";
  }

  async function pick(value) {
    if (value === quality.chosen) return;
    closeMenus();
    try {
      await chooseQuality(value);
    } catch (error) {
      showPlaybackNotice(t("Could not change the quality: {message}", { message: error.message }));
    }
  }

  function danmakuChoice(key, title, options, selected) {
    const id = `danmaku-${key}`;
    return h("div", { class: "row row-stack" },
      h("p", { class: "row-title", id: `${id}-title` }, title),
      segmented({ name: id, labelledBy: `${id}-title`, options, selected, onChoose: (value) => change({ [key]: value }, `[name="${id}"]:checked`) }));
  }

  // A change draws the view again, so focus goes back to its control.
  function change(patch, selector) {
    danmakuSettings.update(patch);
    danmakuOptions.querySelector(selector)?.focus({ preventScroll: true });
    showControls();
  }

  function drawDanmaku() {
    const settings = danmakuSettings.get();
    const available = danmakuAvailable();
    rowFor("danmaku").classList.toggle("hidden", !available);
    if (!available && !menu.querySelector('.menu-view[data-view="danmaku"]').classList.contains("hidden")) showView("root");
    setValue("danmaku", settings.enabled ? t("On") : t("Off"));
    danmakuOptions.replaceChildren(...[
      h("div", { class: "row" },
        h("p", { class: "row-title", id: "danmaku-enabled-title" }, t("Show danmaku")),
        h("div", { class: "row-actions" }, switchButton({
          id: "danmaku-enabled", on: settings.enabled, labelledBy: "danmaku-enabled-title", onToggle: () => change({ enabled: !settings.enabled }, "#danmaku-enabled"),
        }))),
      ...(settings.enabled ? [
        danmakuChoice("density", t("Density"), [{ value: "low", label: t("Fewer") }, { value: "normal", label: t("Normal") }, { value: "high", label: t("All") }], settings.density),
        danmakuChoice("area", t("Area"), [{ value: "full", label: t("Full") }, { value: "half", label: t("Half") }, { value: "quarter", label: t("Quarter") }], settings.area),
        danmakuChoice("opacity", t("Opacity"), DANMAKU_OPACITY_STEPS.map((value) => ({ value, label: `${Math.round(value * 100)}%` })),
          DANMAKU_OPACITY_STEPS.reduce((best, value) => (Math.abs(value - settings.opacity) < Math.abs(best - settings.opacity) ? value : best))),
        danmakuChoice("fontSize", t("Text size"), [{ value: "small", label: t("Small") }, { value: "normal", label: t("Normal") }, { value: "large", label: t("Large") }], settings.fontSize),
      ] : []),
    ]);
  }

  // `detail` 0 is a click from a keyboard or a TV remote, which needs focus moved.
  menu.addEventListener("click", (event) => {
    event.stopPropagation();
    const row = event.target.closest(".menu-row");
    if (row?.dataset.view) {
      if (row.dataset.view === "quality") drawQuality();
      showView(row.dataset.view, { focus: event.detail === 0 });
      showControls();
    } else if (event.target.closest(".menu-back")) {
      showView("root", { focus: event.detail === 0 });
      showControls();
    } else if (row && !row.hasAttribute("aria-busy")) {
      // About, Share, and AirPlay open something of their own.
      closeMenus();
    }
  });

  danmakuSettings.subscribe(drawDanmaku);
  drawDanmaku();

  return {
    /** The gear is about to open it: from its first view, with what plays now. */
    opening() {
      showView("root");
      drawQuality();
    },
    danmakuChanged: drawDanmaku,
  };
}

/** Back on a TV's remote: out of a view, or out of the menu. */
export function menuBack() {
  if (menu.classList.contains("hidden")) return false;
  const back = menu.querySelector(".menu-view:not(.hidden) .menu-back");
  if (back) back.click();
  else {
    closeMenus();
    document.getElementById("btn-player-settings").focus();
  }
  return true;
}

/** A view whose choices went away (the audio tracks', a live stream's speed) gives way to the first. */
export function leaveView(name) {
  if (!menu.querySelector(`.menu-view[data-view="${name}"]`).classList.contains("hidden")) showView("root");
}
