import { api, ApiError, authHeaders } from "./api.js";
import { agentStatus, askedAgent, chooseAgent, chosenAgent, loadAgentStatus, onAgentStatus, otherAgent, signedOutText } from "./agent-choice.js";
import { canRecord, createVoiceController } from "./voice.js";
import { dismissible } from "./dom.js";
import { language, requestLanguage, t } from "./i18n.js";

// Asking the owner's agent from this screen
// (Agent Note 2026-10-18-agent-from-the-screen): a few words go to Yolo,
// which hands them to the agent on the media node's machine; it finds and
// plays what was asked, and the play reaches this screen through the Hub like
// any other. Yolo keeps the conversation for the owner, so it is still there
// after the panel closes, the page reloads, or another screen opens Ask. Each
// answer shows one line for the step the agent is on, then its sentence or
// two, since the screen may be a car's while someone drives.
//
// The button shows only while Yolo says an agent can answer, and names the
// one this screen asks (agent-choice.js), which goes with each question.
// Closing the panel leaves an answer running; Stop, or asking again, stops
// it.
//
// The microphone shows when the media node has a transcriber and this
// browser can record (voice.js): tap to speak and tap again, or Send, to
// send, or hold it to talk and let go to send (slide away to cancel); a
// pause never sends. The words fill the field as they are said, after
// whatever it held, and are asked when they are sent; a long quiet leaves
// them there to send or add to. A tap on a question puts it back in the
// field to edit, stopping its answer if it still runs.
//
// Ask has one button in each place: the home header, a show's page, and over
// the player. In the car, where nobody types, it is a microphone and opens
// the panel already listening; elsewhere it opens on the field, with the
// microphone beside it.

// What the agent is doing, by the tool it calls, in the owner's words.
const STEPS = Object.freeze({
  search: t("Searching your libraries…"),
  browse: t("Looking through your libraries…"),
  WebSearch: t("Searching the web…"),
  WebFetch: t("Reading a page…"),
  play: t("Starting it…"),
  queue_add: t("Adding it to the queue…"),
  playlist_enqueue: t("Adding it to the queue…"),
  control: t("Controlling playback…"),
  seek: t("Moving to that point…"),
  skip: t("Skipping…"),
  set_tracks: t("Changing subtitles or audio…"),
  history: t("Checking what you watched…"),
  get_status: t("Checking what is playing…"),
});
// Tools after which something new plays here, so the panel can step aside.
const PLAYS = new Set(["play", "skip", "seek", "control", "transfer"]);
const STEP_AFTER_PLAY_MS = 1_500;
// The panel reopens on the last conversation until it is this old.
export const REMEMBER_MS = 6 * 60 * 60 * 1000;
const STORAGE_KEY = "yolo.ask.conversation";
const HISTORY_LIMIT = 30;

export function stepText(name) {
  return STEPS[name] ?? t("Working on it…");
}

// The NDJSON lines of a stream, as they arrive.
export async function* readLines(body) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (line) yield line;
    }
    if (done) break;
  }
  if (buffer.trim()) yield buffer.trim();
}

const blank = () => ({ id: null, title: "", agentId: null, messages: [] });

// A stored answer as the panel shows it. One with no status has not ended
// yet, or its screen went away before Yolo could record it.
function shown(message) {
  if (message.role !== "agent") return { role: "user", text: message.text };
  if (message.status === "done" || message.status === "error") return { role: "agent", text: message.text, kind: message.status };
  return { role: "agent", text: message.text || (message.status === "stopped" ? t("Stopped.") : t("No answer yet.")), kind: "stopped" };
}

// The conversation this screen shows, without the page: `request(id, body,
// signal)` posts a question (`id` "new" starts one), `load(id)` and
// `list()` read Yolo's. `onChange` gets the conversation after each change,
// `onPlayed` an answer that played something here, `onSignedOut` an agent that
// lost its sign-in.
export function createChat({
  request,
  load,
  list,
  storage = globalThis.localStorage,
  now = () => Date.now(),
  onChange = () => {},
  onPlayed = () => {},
  onSignedOut = () => {},
} = {}) {
  let current = blank();
  let running = null; // { controller, conversation }
  // Bumped by each question and each change of conversation, so a load that
  // resolves after one of them is dropped.
  let generation = 0;

  const change = () => onChange(current, Boolean(running && running.conversation === current));
  const remember = (conversation) => {
    try {
      if (conversation.id) storage?.setItem(STORAGE_KEY, JSON.stringify({ id: conversation.id, at: now() }));
      else storage?.removeItem(STORAGE_KEY);
    } catch {
      // Private browsing: the panel starts anew each time.
    }
  };
  const remembered = () => {
    try {
      const value = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null");
      return value && typeof value.id === "string" && now() - Number(value.at) < REMEMBER_MS ? value.id : null;
    } catch {
      return null;
    }
  };

  function stop() {
    running?.controller.abort();
    running = null;
  }

  // `agent` names the agent for this question alone, over the screen's choice.
  async function ask(text, language = null, agent = null) {
    generation += 1;
    stop();
    const conversation = current;
    const controller = new AbortController();
    running = { controller, conversation };
    const answer = { role: "agent", text: t("Asking…"), kind: "busy" };
    conversation.messages.push({ role: "user", text }, answer);
    change();
    let played = false;
    const end = (text, kind) => {
      answer.text = text;
      answer.kind = kind;
    };
    try {
      const response = await request(conversation.id ?? "new", { text, language, ...(agent ? { agent } : {}) }, controller.signal);
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error?.message || t("Yolo answered {status}", { status: response.status }));
      }
      for await (const line of readLines(response.body)) {
        if (controller.signal.aborted) break;
        let event;
        try {
          event = JSON.parse(line);
        } catch {
          continue;
        }
        if (event.type === "conversation") {
          conversation.id = event.id;
          conversation.title ||= event.title ?? text;
          if (conversation === current) remember(conversation);
        } else if (event.type === "tool") {
          if (PLAYS.has(event.name)) played = true;
          end(stepText(event.name), "busy");
        } else if (event.type === "done") {
          if (typeof event.agent === "string") conversation.agentId = event.agent;
          end(event.text || t("Done."), "done");
        } else if (event.type === "error") {
          if (event.error?.code === "agent_signed_out") {
            answer.signedOut = { agent: event.error.details?.agent ?? null, question: text };
            end(signedOutText(event.error.details), "error");
            onSignedOut();
          } else end(event.error?.message || t("The agent could not do that."), "error");
        }
        change();
      }
      if (controller.signal.aborted) end(t("Stopped."), "stopped");
      else if (answer.kind === "busy") end(t("The agent stopped without an answer."), "error");
      else if (answer.kind === "done" && played && conversation === current) onPlayed();
    } catch (error) {
      if (controller.signal.aborted) end(t("Stopped."), "stopped");
      else end(error?.message || t("Yolo could not reach the agent."), "error");
    } finally {
      if (running?.controller === controller) running = null;
      if (conversation.id && conversation === current) remember(conversation);
      change();
    }
  }

  // A conversation from Yolo. An answer still running in it keeps the
  // messages this screen has.
  async function open(id) {
    const asked = (generation += 1);
    if (running?.conversation.id === id) {
      current = running.conversation;
      change();
      return;
    }
    const conversation = await load(id);
    if (asked !== generation) return;
    current = { id: conversation.id, title: conversation.title, agentId: conversation.agentId ?? null, messages: conversation.messages.map(shown) };
    remember(current);
    change();
  }

  return {
    ask,
    stop,
    open,
    list: () => list(),
    get current() {
      return current;
    },
    get running() {
      return Boolean(running && running.conversation === current);
    },
    startNew() {
      generation += 1;
      current = blank();
      remember(current);
      change();
    },
    // On opening the panel: the last conversation, unless it is old or this
    // screen already shows one.
    async resume() {
      if (current.id || current.messages.length) return;
      const id = remembered();
      if (!id) return;
      const asked = generation + 1;
      try {
        await open(id);
      } catch {
        // Forget it only if nothing on this screen has moved on since.
        if (asked === generation) remember(blank());
      }
    },
  };
}

const ICON_SEND = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M6 6h12v12H6z"/></svg>';

function when(at) {
  const date = new Date(at);
  const today = new Date();
  return date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString(language(), { hour: "numeric", minute: "2-digit" })
    : date.toLocaleDateString(language(), { month: "short", day: "numeric" });
}

export function createAsk({
  doc = document,
  buttons = ["btn-ask", "eps-ask", "btn-player-ask"].map((id) => doc.getElementById(id)).filter(Boolean),
  dialog = doc.getElementById("ask"),
  form = doc.getElementById("ask-form"),
  input = doc.getElementById("ask-input"),
  send = doc.getElementById("ask-send"),
  title = doc.getElementById("ask-title"),
  newButton = doc.getElementById("ask-new"),
  historyButton = doc.getElementById("ask-history-button"),
  messages = doc.getElementById("ask-messages"),
  history = doc.getElementById("ask-history"),
  request = (id, body, signal) => fetch(`${location.origin}/v1/agent/conversations/${encodeURIComponent(id)}/messages`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ ...(chosenAgent() ? { agent: chosenAgent() } : {}), ...body }),
    signal,
  }),
  load = (id) => api(`/v1/agent/conversations/${encodeURIComponent(id)}`, { timeoutMs: 8_000, retries: 0 }),
  list = async () => (await api(`/v1/agent/conversations?limit=${HISTORY_LIMIT}`, { timeoutMs: 8_000, retries: 0 })).conversations,
  storage,
  mic = doc.getElementById("ask-mic"),
  // Whether Ask opens listening, where it can: in the car.
  speakFirst = () => false,
  voiceStatus = doc.getElementById("ask-voice-status"),
  transcribe = async (wav, signal) => {
    const language = requestLanguage() ? `?language=${encodeURIComponent(requestLanguage())}` : "";
    const response = await fetch(`${location.origin}/v1/agent/transcriptions${language}`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "audio/wav" }),
      body: wav,
      signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const error = data?.error;
      throw new ApiError(error?.message || t("Speech to text failed with {status}", { status: response.status }), { code: error?.code || "internal", status: response.status });
    }
    return data;
  },
  report = () => {},
  // Turns the player down while the microphone listens, and back up.
  duck = () => {},
  recordable = () => canRecord(),
} = {}) {
  let agentName = t("Ask");
  let closeTimer = null;
  let showingHistory = false;

  function render(conversation, busy) {
    title.textContent = conversation.title || agentName;
    messages.replaceChildren(...conversation.messages.map((message, index) => {
      const item = doc.createElement("li");
      item.className = "ask-message";
      item.dataset.role = message.role;
      if (message.kind) item.dataset.kind = message.kind;
      item.textContent = message.text;
      if (message.role === "user") item.title = t("Edit");
      // The newest answer, from an agent that lost its sign-in: ask another.
      const other = !busy && message.signedOut && index === conversation.messages.length - 1 ? otherAgent(message.signedOut.agent) : null;
      if (other) item.append(askOtherButton(other, message.signedOut.question));
      return item;
    }));
    messages.classList.toggle("hidden", showingHistory || !conversation.messages.length);
    messages.scrollTop = messages.scrollHeight;
    send.innerHTML = busy ? ICON_STOP : ICON_SEND;
    send.setAttribute("aria-label", busy ? t("Stop") : t("Send"));
    send.dataset.busy = busy ? "true" : "";
  }

  // A screen on Automatic stays on it: Yolo already asks an agent that lost
  // its sign-in last. A screen that chose that agent moves its choice along.
  function askOtherButton(other, question) {
    const ask = doc.createElement("button");
    ask.type = "button";
    ask.className = "pill ask-message-action";
    ask.textContent = t("Ask {agent}", { agent: other.title });
    ask.addEventListener("click", () => {
      if (chosenAgent()) chooseAgent(other.id);
      void chat.ask(question, null, other.id);
    });
    return ask;
  }

  const chat = createChat({
    request,
    load,
    list,
    ...(storage !== undefined ? { storage } : {}),
    onChange: render,
    onSignedOut: () => void loadAgentStatus().catch(() => {}),
    onPlayed: () => {
      clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        if (dialog.open) dialog.close();
      }, STEP_AFTER_PLAY_MS);
    },
  });

  function hideHistory() {
    showingHistory = false;
    history.classList.add("hidden");
    historyButton.setAttribute("aria-expanded", "false");
    render(chat.current, chat.running);
  }

  async function showHistory() {
    showingHistory = true;
    historyButton.setAttribute("aria-expanded", "true");
    render(chat.current, chat.running);
    const note = (text) => {
      const item = doc.createElement("li");
      item.className = "ask-history-note";
      item.textContent = text;
      history.replaceChildren(item);
    };
    // Rows of placeholders where the conversations will be, no words.
    history.replaceChildren(...[64, 48, 56].map((width, index) => {
      const item = doc.createElement("li");
      item.className = "ask-history-skeleton";
      item.setAttribute("aria-hidden", "true");
      item.style.setProperty("--skeleton-index", String(index));
      const bar = doc.createElement("span");
      bar.className = "skeleton skeleton-bar";
      bar.style.width = `${width}%`;
      item.append(bar);
      return item;
    }));
    history.classList.remove("hidden");
    let conversations;
    try {
      conversations = await chat.list();
    } catch (error) {
      note(error?.message || t("Yolo could not list your conversations."));
      return;
    }
    if (!showingHistory) return;
    if (!conversations.length) return note(t("No conversations yet."));
    history.replaceChildren(...conversations.map((conversation) => {
      const item = doc.createElement("li");
      const pick = doc.createElement("button");
      pick.type = "button";
      pick.className = "ask-history-item";
      const name = doc.createElement("span");
      name.textContent = conversation.title;
      const time = doc.createElement("span");
      time.className = "ask-history-time";
      time.textContent = when(conversation.updatedAt);
      pick.append(name, time);
      pick.addEventListener("click", async () => {
        clearTimeout(closeTimer);
        try {
          await chat.open(conversation.id);
          hideHistory();
        } catch (error) {
          note(error?.message || t("Yolo could not open that conversation."));
        }
      });
      item.append(pick);
      return item;
    }));
  }

  function askNow(text) {
    input.value = "";
    input.blur();
    clearTimeout(closeTimer);
    if (showingHistory) hideHistory();
    // A conversation has one agent, since agents share no session: one this
    // screen no longer asks gives way to a new conversation.
    const agent = chosenAgent();
    if (agent && chat.current.agentId && chat.current.agentId !== agent) chat.startNew();
    void chat.ask(text, requestLanguage());
  }

  // A question tapped goes back to the field to edit; its answer stops if
  // it still runs, since the question was the last one.
  messages.addEventListener("click", (event) => {
    const item = event.target.closest?.(".ask-message[data-role='user']");
    if (!item) return;
    voice.cancel();
    clearTimeout(closeTimer);
    const questions = messages.querySelectorAll(".ask-message[data-role='user']");
    if (chat.running && item === questions[questions.length - 1]) chat.stop();
    input.value = item.textContent;
    input.focus();
  });

  // --- Voice ---------------------------------------------------------------
  const VOICE_STATUS = {
    starting: t("Waiting for the microphone…"),
    recording: t("Listening"),
    stopped: t("Stopped listening"),
  };
  // A finger held on the microphone this far outside it cancels on letting go.
  const SLIDE_AWAY_PX = 48;
  let ducked = false;
  let away = false;
  const showVoiceStatus = (next = voice.state) => {
    let text = next.phase === "error" ? next.message : VOICE_STATUS[next.phase] ?? "";
    if (next.phase === "transcribing") text = next.sending ? t("Sending…") : t("Writing it down…");
    if (next.phase === "recording" && next.held) text = away ? t("Let go to cancel") : `${t("Let go to send")} · ${t("slide away to cancel")}`;
    voiceStatus.textContent = text;
    voiceStatus.classList.toggle("hidden", !text);
  };
  // What the field held when the microphone started, which the words follow.
  let kept = "";
  const afterKept = (text = "") => {
    if (!kept || !text) return kept || text;
    // Chinese and Japanese run on without a space.
    const close = /[\u3000-\u9fff\uff00-\uffef]$/u.test(kept) || /^[\u3000-\u9fff\uff00-\uffef]/u.test(text);
    return close ? kept + text : `${kept} ${text}`;
  };
  const voice = createVoiceController({
    transcribe,
    report,
    onSend: (text) => {
      const whole = afterKept(text);
      kept = "";
      askNow(whole);
    },
    onChange: (next) => {
      const listening = next.phase === "starting" || next.phase === "recording";
      if (next.phase === "starting" && !input.dataset.live) kept = input.value.trim();
      if (listening !== ducked) {
        ducked = listening;
        duck(listening);
      }
      mic.dataset.phase = next.phase;
      mic.dataset.held = next.held ? "true" : "";
      mic.setAttribute("aria-pressed", String(next.phase === "recording"));
      mic.setAttribute("aria-label", next.phase === "recording" ? t("Stop listening") : t("Speak"));
      mic.style.setProperty("--voice-level", String(next.phase === "recording" ? Math.min(1, (next.level ?? 0) * 8) : 0));
      // The words as they are said, and those seen when it failed, to send
      // by hand; nothing once it is cancelled or sent.
      const live = listening || next.phase === "transcribing";
      if (live || input.dataset.live) input.value = afterKept(next.text);
      input.dataset.live = live ? "true" : "";
      input.readOnly = live;
      if (!next.held) away = false;
      showVoiceStatus(next);
    },
  });
  const outside = (event) => {
    const box = mic.getBoundingClientRect();
    return event.clientX < box.left - SLIDE_AWAY_PX || event.clientX > box.right + SLIDE_AWAY_PX
      || event.clientY < box.top - SLIDE_AWAY_PX || event.clientY > box.bottom + SLIDE_AWAY_PX;
  };
  // Pressing starts at once, before the click a tap ends with; holding
  // talks until the finger lifts.
  mic.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    mic.setPointerCapture?.(event.pointerId);
    clearTimeout(closeTimer);
    if (showingHistory) hideHistory();
    away = false;
    void voice.press();
  });
  mic.addEventListener("pointermove", (event) => {
    if (!voice.state.held || outside(event) === away) return;
    away = !away;
    showVoiceStatus();
  });
  mic.addEventListener("pointerup", (event) => void voice.release({ cancel: outside(event) }));
  mic.addEventListener("pointercancel", () => void voice.release({ cancel: true }));
  mic.addEventListener("contextmenu", (event) => event.preventDefault());
  // A keyboard's Enter or Space, which sends a click without a pointer.
  mic.addEventListener("click", (event) => {
    event.preventDefault();
    if (event.detail !== 0) return;
    clearTimeout(closeTimer);
    if (showingHistory) hideHistory();
    void voice.toggle();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    // Send while it listens sends what is being said, and while those words
    // go it waits for them.
    if (voice.state.phase === "recording") return void voice.toggle();
    if (voice.state.phase === "transcribing" && voice.state.sending) return undefined;
    voice.cancel();
    if (chat.running && !input.value.trim()) return chat.stop();
    const text = input.value.trim();
    if (!text) return;
    askNow(text);
  });
  // While an answer runs the send button is Stop.
  send.addEventListener("click", (event) => {
    if (!chat.running || input.value.trim()) return;
    event.preventDefault();
    chat.stop();
  });
  // Anything the owner does in the panel keeps it open.
  input.addEventListener("input", () => clearTimeout(closeTimer));
  newButton.addEventListener("click", () => {
    clearTimeout(closeTimer);
    if (showingHistory) hideHistory();
    chat.startNew();
    input.focus();
  });
  historyButton.addEventListener("click", () => {
    clearTimeout(closeTimer);
    if (showingHistory) hideHistory();
    else void showHistory();
  });
  function open() {
    clearTimeout(closeTimer);
    if (!dialog.open) dialog.showModal();
    render(chat.current, chat.running);
  }
  // Listening starts still inside the tap the browser needs for the
  // microphone, without the keyboard.
  for (const button of buttons) {
    button.addEventListener("click", async () => {
      open();
      if (button.dataset.voice === "true") {
        if (showingHistory) hideHistory();
        // Closing the panel stops any recording, so this always starts one.
        void voice.toggle();
      } else input.focus();
      await chat.resume();
    });
  }
  dialog.addEventListener("close", () => {
    clearTimeout(closeTimer);
    voice.cancel();
    if (showingHistory) hideHistory();
  });
  // Escape or a tap on the backdrop closes the panel, as on the other menus.
  dismissible(dialog, () => dialog.close());

  // What Yolo says about its agents, and this screen's choice among them.
  function apply(status) {
    if (!status) return;
    const agent = askedAgent(status);
    const available = Boolean(status.available || agent?.available);
    const speech = Boolean(status.speech && recordable());
    mic.classList.toggle("hidden", !speech);
    agentName = agent?.title ? t("Ask {agent}", { agent: agent.title }) : t("Ask");
    for (const button of buttons) {
      button.classList.toggle("hidden", !available);
      button.dataset.voice = String(speech && speakFirst());
      button.setAttribute("aria-label", agentName);
    }
    input.setAttribute("aria-label", agentName);
    if (!chat.current.title) title.textContent = agentName;
  }
  onAgentStatus(apply);

  return {
    chat,
    // Whether an agent can answer now; on each connection to Yolo.
    async refresh() {
      try {
        await loadAgentStatus();
      } catch {
        // An older Yolo, or the node is away: keep the button as it was.
      }
    },
    // The page became the car's, or stopped being it.
    modeChanged: () => apply(agentStatus()),
    close() {
      if (dialog.open) dialog.close();
    },
  };
}
