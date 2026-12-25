// Shared state and helpers for the Asks mods. The same file lives in mods/glass-rail-asks/ and
// mods/glass-rail-tabs/ (mods import only their own folder). Keep both copies identical.
import { shared, setShared, readTextFile, appHome, terminals, agents, exec } from "herdr";

export const KEY = "asks.state";
export const SCHEMA = 1;
export const MAX_ASKS = 60;
export const KEEP_MS = 24 * 3600 * 1000;
export const DEFAULTS = { label: "Asks", toast: false, log: "~/.config/herdr-app/decisions/{space}.md", classify: "off", classifier: "auto", model: "haiku", codex_model: "", trailing_questions: false };
// toast is off: Herdr already posts "needs you" for a blocked agent; true adds a second toast with the question.

// Claude Code's AskUserQuestion with several questions (a "wizard") draws a tab bar over the
// dialog: "←  ☐ Focus  ☐ Skill doctor  ✔ Submit  →". Its status report names only the first
// question and never changes from tab to tab, so a number key plus Enter would answer the next
// question with whatever is highlighted. The panel never presses keys while that bar is up.
const TABBAR = /^\s*←\s+(.*[☐☒].*?)\s+→\s*$/;
export function wizardOn(text) {
  const lines = (text ?? "").replace(/\r/g, "").split("\n").slice(-40);
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = TABBAR.exec(lines[i]);
    if (m) return m[1].split(/\s{2,}/).map((s) => s.trim().replace(/^[☐☒]\s*/, "")).filter((s) => s && !/^✔/.test(s));
  }
  return null;
}
// The person said no to the dialog in the terminal: not an answer, whatever the status says.
export function declinedOn(text) {
  // Only the current turn counts: the lines after the person's last sent prompt (a dialog's
  // cursor line "❯ 1. Yes" is not a prompt), so an interruption from an earlier turn is ignored.
  const lines = (text ?? "").replace(/\r/g, "").split("\n");
  let start = Math.max(0, lines.length - 15);
  for (let i = lines.length - 1; i >= 0; i--) if (/^❯\s+\S/.test(lines[i]) && !/^❯\s*\d{1,2}\.\s/.test(lines[i])) { start = i; break; }
  return /User declined to answer|doesn't want to proceed|Request interrupted|Interrupted ·/.test(lines.slice(start).join("\n"));
}

// One line per answer in the decisions log; used by every path that marks a card delivered.
// `~/…` is the person's home; `{space}` the space's name, `{repo}` the agent's folder; a
// relative path is inside the agent's folder.
export async function logAnswer(ask, config, at, note) {
  const slug = (s) => (s ?? "").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "") || "space";
  const rel = (config?.log ?? DEFAULTS.log).replace(/\{space\}/g, slug(ask.space_name)).replace(/\{repo\}/g, slug((ask.cwd ?? "").split("/").pop()));
  if (!rel) return;
  if (!rel.startsWith("/") && !rel.startsWith("~/") && !ask.cwd) return;
  const path = rel.startsWith("/") || rel.startsWith("~/") ? rel : `${ask.cwd}/${rel}`;
  const one = (s) => (s ?? "").replace(/\s+/g, " ").trim();
  const d = new Date(at), p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const repo = (ask.cwd ?? "").split("/").pop();
  const line = `- ${stamp} · ${one(ask.agent)}${repo ? ` @ ${repo}` : ""} · ${ask.kind} · ${one(ask.question)} → ${one(ask.answer)}${note ? ` (${note})` : ""}`;
  try { await exec("sh", ["-c", 'case "$2" in "~/"*) p="$HOME/${2#\\~/}";; *) p="$2";; esac; d=$(dirname "$p"); mkdir -p "$d" && printf "%s\\n" "$1" >> "$p"', "asks", line, path]); } catch {}
}

export function readState() {
  const s = shared(KEY);
  return s && s.schema === SCHEMA && Array.isArray(s.asks) ? s : { schema: SCHEMA, asks: [] };
}

// One inbox for the badge, live queue reads and cards. Only history is scoped.
export function askInbox(space, allHistory = false) {
  const local = [], remote = [], history = [];
  for (const ask of readState().asks) {
    if (ask.state === "pending" || ask.state === "sending" || ask.state === "failed") {
      (ask.notice || ask.space === space ? local : remote).push(ask);
    } else if (ask.state !== "dismissed") history.push(ask);
  }
  const cards = [...local, ...remote];
  const waiting = cards.filter(a => a.state === "pending" && !a.notice);
  return { cards, waiting, history, done: allHistory ? history : history.filter(a => a.space === space) };
}

// Read, change, write. Writes only when something changed so mods don't re-render for nothing.
export function update(fn) {
  const before = JSON.stringify(readState());
  const s = JSON.parse(before);
  const out = fn(s);
  const after = JSON.stringify(s);
  if (after !== before) setShared(KEY, s);
  return out;
}

export async function loadConfig() {
  try {
    const text = await readTextFile(`${appHome()}/asks.json`);
    return text ? { ...DEFAULTS, ...JSON.parse(text) } : { ...DEFAULTS };
  } catch { return { ...DEFAULTS }; }
}

export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

// hc ls describes status as {app, state, kind?, msg?}; the app flattens it to a word and
// keeps the report in `report`. Accept either shape.
export function statusOf(t) {
  return typeof t?.status === "string" ? t.status : t?.status?.state ?? null;
}
export function reportOf(t) {
  if (t?.report && typeof t.report === "object") return t.report;
  return typeof t?.status === "object" && t.status ? t.status : null;
}
export function msgOf(t) { return reportOf(t)?.msg ?? ""; }

export function liveTerminal(address) {
  return terminals().find((t) => t.address === address && t.state === "live") ?? null;
}

// The agent still sits at the same dialog it did when the ask was made.
export function stillAsking(ask) {
  const t = liveTerminal(ask.address);
  return Boolean(t) && statusOf(t) === "blocked" && msgOf(t) === ask.msg;
}

// A prose question (the agent ended its turn asking) is still open while the agent sits on
// that same turn, not working and not at a dialog. A turn that stopped on an error (a
// `stopped` card) is open while the agent still reports that error on that turn.
export function stillIdle(ask) {
  const t = liveTerminal(ask.address);
  const st = statusOf(t);
  return Boolean(t) && (st === "idle" || st === "done" || (Boolean(ask.stopped) && st === "error")) && (t.turn ?? 0) === (ask.turn ?? 0);
}

export function agentFor(address) {
  return agents().find((a) => a.address === address) ?? null;
}

// The sidebar's name for an agent: a named tab, else what the terminal says, else the program.
export function agentName(a, t) {
  if (!a) return t?.name || t?.address || "agent";
  const tab = a.tab_name ?? "";
  if (tab && !/^\d+$/.test(tab)) return tab;
  const title = (a.title ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
  if (title && title !== a.program?.name && !/^[~/]/.test(title)) return title;
  return a.program?.name || tab || a.address;
}

export function age(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// A turn can contain multiple queues. Every async result belongs to the
// request that started it, including the grace period for a closing receipt.
export const QUEUE_PLACEHOLDER = "Codex has a queued question.";

function pendingQueue(ask, state) {
  return state.asks.find(a => a.id === ask.id && a.detected_at === ask.detected_at &&
    a.source === "title" && a.state === "pending");
}

export function activeQueue(ask) {
  const current = pendingQueue(ask, readState());
  return current?.gone_since ? null : current;
}

// All panel copies share the same terminal. Claim before any asynchronous
// input, and let a new copy recover if the owner exited mid-operation.
export function queueAction(a) {
  const op = a?.queueAction;
  return op && Date.now() - op.at < 60000 ? op : null;
}

export function claimQueue(ask, kind, manual = false) {
  return update(state => {
    const a = pendingQueue(ask, state);
    if (!a || a.gone_since || a.queueKey !== ask.queueKey) return;
    const op = queueAction(a);
    if (op && !(manual && op.kind === "folded")) return;
    if (kind === "send" && a.submitted) return;
    const token = Date.now() + "-" + Math.random();
    a.queueAction = { kind, token, at: Date.now() };
    return token;
  });
}

export function releaseQueue(ask, token, folded = false) {
  update(state => {
    const a = pendingQueue(ask, state);
    if (!token || a?.queueAction?.token !== token) return;
    if (folded) a.queueAction.kind = "folded";
    else delete a.queueAction;
  });
}

// Only a live page establishes identity. Background previews cannot override
// it, and a sent answer remains pending until the matching terminal receipt.
export function recordQueue(ask, event) {
  return update(state => {
    const a = pendingQueue(ask, state);
    if (!a) return;
    // The title may clear while hc is acknowledging an already sent answer.
    if (event.type !== "submitted" && Boolean(a.gone_since) !== (event.type === "receipt")) return;
    switch (event.type) {
      case "receipt": {
        const compact = text => text.replace(/\s/g, "");
        if (compact(a.question) !== compact(event.question)) return;
        Object.assign(a, { state: "delivered", answer: event.answer, answered_at: Date.now() });
        delete a.queueAction;
        delete a.moreQuestions;
        delete a.gone_since;
        delete a.submitted;
        break;
      }
      case "preview":
        if (!a.queueKey) a.question = event.question;
        break;
      case "page":
        if (queueAction(a)?.kind === "send") return;
        delete a.queueAction;
        if (a.queueKey !== event.key) {
          delete a.moreQuestions;
          Object.assign(a, { queueKey: event.key, question: event.question, submitted: null });
        }
        break;
      case "submitted":
        if (a.queueKey !== event.key || a.queueAction?.token !== event.token) return;
        delete a.queueAction;
        a.submitted = event.answer;
        a.moreQuestions = event.more;
        break;
    }
    return a;
  });
}
