import { hc } from "herdr";
import { queueScreen, press, reply } from "./queue.js";
import { activeQueue, claimQueue, queueAction, releaseQueue, recordQueue, QUEUE_PLACEHOLDER } from "./state.js";

const sleep = (cx, ms) => new Promise(resolve => cx.timer.after(ms, resolve));

// Shared state arbitrates terminal input across windows. A panel owns only
// its visible controls, read cancellation and which page it tried to open.
export class QueueController {
  sessions = new Map();

  constructor(onPage) { this.onPage = onPage; }

  has(id) { return this.sessions.has(id); }
  get(id) { return this.sessions.get(id)?.page; }

  card(ask) {
    const session = this.sessions.get(ask.id);
    const candidate = session?.page;
    const stale = candidate?.key && (candidate.key !== ask.queueKey || ask.submitted);
    const page = ask.gone_since || stale ? null : candidate;
    const preview = page?.hidden && page.total === 1 && !ask.queueKey &&
      ask.question !== QUEUE_PLACEHOLDER ? ask.question : null;
    const waiting = page?.hidden ? "Codex questions are folded." : "Reading Codex question…";
    return { ...ask, ...page, wizard: !page?.key, error: page?.error,
      sending: session?.phase === "sending" || queueAction(ask)?.kind === "send", options: page?.options ?? [],
      question: page?.question ?? preview ?? page?.error ?? waiting };
  }

  sync(asks, cx, initial) {
    const ids = new Set(asks.map(a => a.id));
    for (const id of this.sessions.keys()) if (!ids.has(id)) this.sessions.delete(id);
    for (const a of asks) if (!initial || !this.has(a.id) || this.sessions.get(a.id).phase === "paused") this.load(a, cx);
  }

  hide() {
    for (const s of this.sessions.values()) {
      s.opened = null;
      if (s.folded) {
        const { ask, token } = s.folded;
        s.folded = null;
        releaseQueue(ask, token);
      }
      if (s.phase !== "sending") {
        s.phase = "paused";
        s.read = null;
      }
    }
  }

  load(ask, cx, reopen = false) {
    const id = ask.id;
    let s = this.sessions.get(id);
    if (!s) {
      s = { phase: "waiting", opened: null };
      this.sessions.set(id, s);
    }
    if (s.read || s.phase === "sending") return;
    const start = activeQueue(ask);
    if (!start || queueAction(start)?.kind === "send") return;
    if (s.phase === "paused") { s.phase = "waiting"; s.page = null; }
    const read = s.read = {};
    const live = () => {
      if (this.sessions.get(id) !== s || s.read !== read) return null;
      const current = activeQueue(ask);
      // A different window may have advanced the page during this read.
      if (!current || current.queueKey !== start.queueKey || current.submitted !== start.submitted) return null;
      return queueAction(current)?.kind === "send" ? null : current;
    };
    cx.spawn(async cx => {
      let expansion;
      try {
        let page = await queueScreen(hc, ask);
        const current = live();
        if (!current) return;
        // A nonfinal submission can fold the next page under the same ask id.
        const stage = current.submitted ? "next" : "current";
        const auto = s.opened !== stage && (!current.submitted || current.moreQuestions);
        if (page?.hidden && (reopen || auto)) expansion = claimQueue(current, "expand", reopen);
        if (expansion) {
          s.opened = stage;
          await press(hc, ask, "shift+left");
          // hc acknowledges before Codex repaints. Poll the screen, never repeat the key.
          for (let i = 0; i < 4; i++) {
            await sleep(cx, 75);
            if (!live()) return;
            const next = await queueScreen(hc, ask);
            if (next?.key) { page = next; break; }
          }
        }
        const latest = live();
        if (!latest) return;
        if (page?.key) {
          s.folded = null;
          const saved = latest.queueKey === page.key && !latest.queueAction ? latest :
            recordQueue(ask, { type: "page", key: page.key, question: page.question });
          if (!saved) return;
          if (saved.submitted) {
            s.phase = "submitted";
            s.page = { error: "Submission unconfirmed. Check the terminal." };
            return;
          }
          s.opened = "current";
          this.onPage(ask, page);
          s.phase = "ready";
        } else {
          if (expansion && page?.hidden) s.folded = { ask, token: expansion };
          s.phase = page?.hidden ? "folded" : "waiting";
        }
        s.page = page ?? { error: "Waiting for a readable Codex question…" };
      } catch (error) {
        if (this.sessions.get(id) === s && s.read === read) { s.phase = "error"; s.page = { error: String(error) }; }
      } finally {
        if (expansion) releaseQueue(ask, expansion, s.folded?.token === expansion);
        if (s.read === read) s.read = null;
        cx.notify();
      }
    });
  }

  submit(ask, choice, cx, onSent) {
    const s = this.sessions.get(ask.id);
    if (s?.phase !== "ready" || !ask.key || s.page.key !== ask.key) return;
    const currentPage = activeQueue(ask);
    if (currentPage?.queueKey !== ask.key) return;
    const token = claimQueue(currentPage, "send");
    if (!token) return;
    const more = s.page.index < s.page.total;
    const allowed = () => {
      const current = activeQueue(ask);
      return current?.queueKey === ask.key && !current.submitted && queueAction(current)?.token === token;
    };
    s.read = null;
    s.phase = "sending";
    cx.spawn(async cx => {
      try {
        await reply(hc, ask, choice, ms => sleep(cx, ms), allowed);
        recordQueue(ask, { type: "submitted", token, more, key: ask.key, answer: choice.label ?? choice.text });
        s.phase = "submitted";
        s.page = { error: "Waiting for Codex…" };
        onSent();
      } catch (error) {
        releaseQueue(ask, token);
        s.phase = "error";
        s.page = { error: String(error) };
      } finally {
        cx.notify();
      }
    });
  }
}
