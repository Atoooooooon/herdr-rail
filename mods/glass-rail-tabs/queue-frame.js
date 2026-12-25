// Both Herdr mods ship this pure reader. Only the last live input frame can
// authorize an answer. Transcript questions and receipts never supply options.
const marker = /^\s*• Queued follow-up inputs\s*$/;
const footer = /^enter submit ⌃\] skip(?: ⇧[←→] (?:main prompt|prev question|next question|queued messages))+$/;

export function queueFrame(screen) {
  const lines = screen.replace(/\r/g, "").trimEnd().split("\n");
  const at = lines.findLastIndex(line => marker.test(line));
  if (at < 0) return null;
  const body = lines.slice(at + 1).join("\n").trim();
  // The folded queue owns just its count and shortcut. The composer can
  // have status overlays above it and a draft or status bar below it.
  const hidden = /^\? (\d+) questions?\s+⇧← to answer[ \t]*(?:\n|$)/.exec(body);
  if (hidden && +hidden[1] > 0) {
    const tail = body.slice(hidden[0].length);
    // A new transcript block before the composer makes this an old prompt.
    const boundary = tail.split("\n").find(line => /^\s*(?:›|•|\?|↪)(?:\s|$)/.test(line));
    if (!tail.trim() || boundary?.trimStart().startsWith("›")) return { hidden: true, total: +hidden[1] };
    return { incomplete: true };
  }
  return readPage(body.split("\n")) ?? { incomplete: true };
}

function readPage(lines) {
  const progress = /^(\d+) of (\d+)$/.exec(lines[0].trim());
  const index = progress ? +progress[1] : 1, total = progress ? +progress[2] : 1;
  if (index < 1 || index > total || !Number.isSafeInteger(total)) return null;
  if (progress) lines.shift();
  // On narrow terminals the shortcut strip can wrap to the next line.
  const start = lines.findLastIndex(line => /^\s*enter submit(?:\s|$)/.test(line));
  if (start < 0) return null;
  const hints = lines.splice(start).map(line => line.trim()).join(" ").replace(/\s+/g, " ");
  if (!footer.test(hints)) return null;
  if (total === 1 && !hints.includes("main prompt")) return null;
  if (hints.includes("next question") !== (index < total) ||
      hints.includes("prev question") !== (index > 1)) return null;
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  if (!lines.length || lines.some(line => /^\s*(?:enter submit|\d+ of \d+$)/.test(line))) return null;
  const page = (question, options) => ({
    question, options, index, total,
    key: JSON.stringify(total > 1 ? [question, options, index, total] : [question, options]),
  });
  // A standalone text prompt ends in an empty editor, with no selection arrow.
  if (/^Type your answer(?: \(optional\))?$/.test(lines.at(-1).trim())) {
    const title = lines.slice(0, -1).map(line => line.trim()).join(" ").trim();
    if (!title || lines.some(line => /^\s*›/.test(line))) return null;
    return page(title, []);
  }
  const question = [], options = [];
  let selected = 0;
  for (const line of lines) {
    const m = /^\s*(›)?\s*(\d+)\.\s+(.+)$/.exec(line);
    if (m) {
      if (+m[2] !== options.length + 1 || (m[1] && selected)) return null;
      if (m[1]) selected = +m[2];
      options.push({ n: +m[2], label: m[3].trim() });
    } else if (!options.length) question.push(line.trim());
    else if (line.trim()) {
      if (!/^\s{5,}\S/.test(line)) return null;
      options[options.length - 1].label += " " + line.trim();
    }
  }
  const title = question.join(" ").trim();
  if (!title || !selected || options.pop()?.label !== "Other" || !options.length) return null;
  return { ...page(title, options), selected };
}

// agents() flattens status, while hc get nests app and state.
export function queueRequested(terminal) {
  const { app, status, title } = terminal;
  return (app ?? status?.app) === "codex" && (status?.state ?? status) === "working" &&
    /^\[ [!.] \] Action Required(?: \||$)/.test(title);
}
