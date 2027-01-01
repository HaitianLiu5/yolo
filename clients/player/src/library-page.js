import { h } from "./dom.js";
import { language, t } from "./i18n.js";

// Every movie or every show on one page, from its row's See all (/movies,
// /shows), as the iPhone app's: a grid of posters and the orders to put it
// in. Every page of every library of the kind is read, since an order is of
// all of them; what has come shows meanwhile. browse.js gives it the cards
// and the requests.

const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 12l1.41 1.41L11 7.83V20h2V7.83l5.58 5.59L20 12l-8-8-8 8z"/></svg>';
// Cards drawn at a time: the grid grows as it nears its end, so a library of
// thousands costs the car no more than what was scrolled past.
const BATCH = 60;

// Picking the order in use turns it around; `ascending` is how each starts.
const ORDERS = [
  { id: "added", label: t("Date added"), ascending: false },
  { id: "title", label: t("Title"), ascending: true },
  { id: "year", label: t("Year"), ascending: false },
  { id: "unwatched", label: t("Unwatched"), ascending: true },
  { id: "random", label: t("Random"), ascending: true },
];

// Chinese titles sort by pinyin in Chinese; "Part 2" comes before "Part 10".
const collator = new Intl.Collator(language(), { numeric: true, sensitivity: "base" });
// Without leading marks such as 【 or quotes.
const sortTitle = (item) => String(item.title || "").replace(/^[^\p{L}\p{N}]+/u, "");

// Never played, then started, then watched.
function watchedRank(item) {
  if (item.episodes > 0) return item.watchedEpisodes >= item.episodes ? 2 : item.watchedEpisodes > 0 ? 1 : 0;
  if (item.watched) return 2;
  return item.resumeAt > 0 ? 1 : 0;
}

/** `items`, as Yolo lists them (the newest first), in an order. */
function sorted(items, { id, ascending }, places) {
  if (id === "random") {
    for (const item of items) if (!places.has(item.id)) places.set(item.id, Math.random());
    return [...items].sort((a, b) => places.get(a.id) - places.get(b.id));
  }
  if (id === "added") return ascending ? [...items].reverse() : items;
  const compare = {
    title: (a, b) => collator.compare(sortTitle(a), sortTitle(b)),
    year: (a, b) => (a.year || 0) - (b.year || 0),
    unwatched: (a, b) => watchedRank(a) - watchedRank(b),
  }[id];
  return [...items].sort((a, b) => (ascending ? compare(a, b) : compare(b, a)));
}

/**
 * @param {object} options
 * @param {HTMLElement} options.scroller  what scrolls the page
 * @param {() => Promise<object[]>} options.libraries  the owner's libraries
 * @param {(library: object, offset: number) => Promise<object>} options.page  one page of a library
 * @param {(library: object, page: object) => { next: number, done: boolean }} options.cursor  where it goes on
 * @param {(pages: object[]) => object[]} options.merge  pages' items, each once
 * @param {(grid: HTMLElement, items: object[], options: { type: string }) => void} options.append  cards at the grid's end
 * @param {(grid: HTMLElement) => void} options.skeletons  the grid while its first items are on their way
 */
export function createLibraryPage({ scroller, libraries, page, cursor, merge, append, skeletons }) {
  const title = document.getElementById("library-title");
  const orders = document.getElementById("library-orders");
  const grid = document.getElementById("library-grid");
  const end = document.getElementById("library-end");

  let type = null;
  let items = [];
  let order = { id: "added", ascending: false };
  let places = new Map();
  let list = []; // `items` in the order chosen
  let drawn = []; // what each card on the grid was drawn from
  let request = 0;
  let complete = false; // every page came
  let loading = false;

  const more = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) grow();
    }, { root: scroller, rootMargin: "0px 0px 100% 0px" })
    : null;

  function add(count) {
    const next = list.slice(drawn.length, drawn.length + count);
    if (next.length) append(grid, next, { type });
    drawn.push(...next.map((item) => JSON.stringify(item)));
    // Observed anew, so an end still near the screen is heard again.
    more?.disconnect();
    if (drawn.length < list.length) more?.observe(end);
  }

  const grow = () => add(more ? BATCH : Infinity);

  // Cards already in their place stay, so a grid that only got longer, or
  // came back from Yolo the same, neither moves nor loads a picture again.
  function draw() {
    list = sorted(items, order, places);
    const same = drawn.every((signature, index) => list[index] && signature === JSON.stringify(list[index]));
    if (same && drawn.length) {
      add(Math.max(0, BATCH - drawn.length));
      return;
    }
    const count = Math.max(BATCH, drawn.length);
    const { scrollTop } = scroller;
    drawn = [];
    grid.replaceChildren();
    add(more ? count : Infinity);
    scroller.scrollTop = scrollTop;
  }

  function drawOrders() {
    for (const button of orders.children) {
      const chosen = button.dataset.order === order.id;
      button.classList.toggle("pill-quiet", !chosen);
      button.classList.toggle("descending", chosen && !order.ascending);
      button.setAttribute("aria-pressed", String(chosen));
      const { label } = ORDERS.find((choice) => choice.id === button.dataset.order);
      if (chosen && order.id !== "random") button.setAttribute("aria-label", order.ascending ? t("{order}, ascending", { order: label }) : t("{order}, descending", { order: label }));
      else button.removeAttribute("aria-label");
    }
  }

  function choose(choice) {
    if (choice.id === "random") places = new Map();
    order = { id: choice.id, ascending: choice.id === order.id ? !order.ascending : choice.ascending };
    drawOrders();
    if (!items.length) return;
    drawn = [];
    draw();
    scroller.scrollTop = 0;
  }

  orders.replaceChildren(...ORDERS.map((choice) => h("button", {
    type: "button", class: "pill", "data-order": choice.id, onclick: () => choose(choice),
  }, choice.label, choice.id === "random" ? null : h("span", { class: "order-arrow", html: ARROW }))));

  function say(text, { retry = false } = {}) {
    end.replaceChildren(...(text ? [h("div", { class: "browse-message" },
      h("p", { text }),
      retry ? h("button", { type: "button", class: "browse-button", onclick: () => void load() }, t("Try again")) : null)] : []));
  }

  async function load() {
    const mine = ++request;
    const current = () => mine === request;
    const first = !items.length;
    loading = true;
    say("");
    if (first) {
      drawn = [];
      skeletons(grid);
      grid.setAttribute("aria-busy", "true");
    }
    // Shows items as they come only on a page with none yet, and only up to
    // the first library still on its way, so what is drawn stays in place.
    const show = (next) => {
      if (!next.length) return;
      items = next;
      draw();
      grid.removeAttribute("aria-busy");
    };
    try {
      const reads = (await libraries()).filter((library) => library.type === type).map((library) => ({ library, pages: [], done: false }));
      if (!current()) return;
      const soFar = () => {
        const open = reads.findIndex((read) => !read.done);
        return merge(reads.slice(0, open < 0 ? undefined : open + 1).flatMap((read) => read.pages));
      };
      const results = await Promise.allSettled(reads.map(async (read) => {
        for (let offset = 0; !read.done;) {
          const answer = await page(read.library, offset);
          if (!current()) return;
          read.pages.push(answer);
          ({ next: offset, done: read.done } = cursor(read.library, answer));
          if (first) show(soFar());
        }
      }));
      if (!current()) return;
      const failed = results.find((result) => result.status === "rejected");
      const all = merge(reads.flatMap((read) => read.pages));
      // A library that did not answer leaves what the page shows already.
      if (!failed || first) show(all);
      if (failed) throw failed.reason;
      complete = true;
      if (!all.length) {
        items = [];
        drawn = [];
        grid.replaceChildren();
        say(t("Nothing here yet"));
      }
    } catch (error) {
      if (!current()) return;
      console.warn("[library] Could not load every item:", error);
      if (!items.length) grid.replaceChildren();
      say(error.code === "node_offline" ? t("Your media node is offline") : t("Could not load everything: {message}", { message: error.message }), { retry: true });
    } finally {
      if (current()) {
        loading = false;
        grid.removeAttribute("aria-busy");
      }
    }
  }

  return {
    /**
     * Shows every item of `kind` ("movie" or "show"). The page opened last
     * keeps its items and order, and Yolo is asked again behind them, unless
     * `again` is false and they are here or on their way.
     */
    open(kind, { again = true } = {}) {
      if (kind !== type) {
        type = kind;
        items = [];
        places = new Map();
        order = { id: "added", ascending: false };
        complete = false;
        loading = false;
        title.textContent = kind === "movie" ? t("Movies") : t("TV Shows");
        drawOrders();
      }
      if (!again && (complete || loading)) return;
      void load();
    },
  };
}
