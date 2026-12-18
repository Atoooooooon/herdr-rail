// Codex CLI queued follow-ups. Ignore transcript copies and incomplete menus.
const marker = "• Queued follow-up inputs";
export function parseQueue(screen) {
  const text = screen.replace(/\r/g, "");
  const at = text.lastIndexOf(marker);
  if (at < 0) return null;
  const body = text.slice(at + marker.length).trim();
  if (/^\? 1 question\s+⇧← to answer(?:\s|$)/.test(body)) return { hidden: true };
  const footer = /\s+enter submit\s+⌃\] skip\s+⇧→ main prompt$/;
  if (!footer.test(body)) return null;
  const lines = body.replace(footer, "").split("\n");
  // A standalone text prompt ends in an empty editor, with no selection arrow.
  if (/^Type your answer(?: \(optional\))?$/.test(lines.at(-1).trim())) {
    const title = lines.slice(0, -1).map(line => line.trim()).join(" ").trim();
    if (!title || lines.some(line => /^\s*›/.test(line))) return null;
    return { question: title, options: [], key: JSON.stringify([title, []]) };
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
  return { question: title, options, selected, key: JSON.stringify([title, options]) };
}

export async function queueScreen(hc, ask) {
  const read = await hc(["read", ask.address, "--json"]);
  const info = await hc(["get", ask.address, "--json"]);
  if (read.code || info.code) throw Error("Cannot read Codex terminal");
  const g = JSON.parse(info.stdout);
  if (g.address !== ask.address || g.state !== "live" || g.turn !== ask.turn ||
      g.status?.app !== "codex" || g.status.state !== "working" ||
      !/^\[ [!.] \] Action Required(?: \||$)/.test(g.title)) return null;
  return parseQueue(JSON.parse(read.stdout).text);
}

export async function press(hc, ask, key) {
  const r = await hc(["keys", ask.address, key]);
  if (r.code) throw Error("Could not send " + key);
}

export async function reply(hc, ask, choice, sleep) {
  let q = await queueScreen(hc, ask);
  const changed = "Question changed. Check the terminal before retrying.";
  if (!q?.key || q.key !== ask.key) throw Error(changed);
  if (choice.n) {
    if (q.options[choice.n - 1]?.label !== choice.label) throw Error(changed);
    while (q.selected !== choice.n) {
      const step = Math.sign(choice.n - q.selected);
      const expected = q.selected + step;
      await press(hc, ask, step > 0 ? "down" : "up");
      // Wait for Codex to redraw the actual highlight before sending another key.
      for (let i = 0; i < 10; i++) {
        await sleep(100);
        q = await queueScreen(hc, ask);
        if (q?.key !== ask.key) throw Error(changed);
        if (q.selected === expected) break;
        if (q.selected !== expected - step) throw Error(changed);
      }
      if (q.selected !== expected) throw Error(changed);
    }
    await press(hc, ask, "enter");
  } else {
    // A bracketed paste answers an empty editor or supplies a custom option.
    const r = await hc(["send", "--if", "working", "--", ask.address, choice.text]);
    if (r.code) throw Error("Could not send text. Check the terminal.");
  }
}
