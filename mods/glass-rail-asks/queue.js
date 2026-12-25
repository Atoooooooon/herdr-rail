import { queueFrame, queueRequested } from "./queue-frame.js";

export function parseQueue(screen) {
  const frame = queueFrame(screen);
  return frame?.incomplete ? null : frame;
}

export async function queueScreen(hc, ask) {
  const read = await hc(["read", ask.address, "--json"]);
  const info = await hc(["get", ask.address, "--json"]);
  if (read.code || info.code) throw Error("Cannot read Codex terminal");
  const g = JSON.parse(info.stdout);
  if (g.address !== ask.address || g.state !== "live" || g.turn !== ask.turn ||
      !queueRequested(g)) return null;
  const screen = JSON.parse(read.stdout);
  return screen.complete === false ? null : parseQueue(screen.text);
}

export async function press(hc, ask, key) {
  const r = await hc(["keys", ask.address, key]);
  if (r.code) throw Error("Could not send " + key);
}

export async function reply(hc, ask, choice, sleep, allowed = () => true) {
  let q = await queueScreen(hc, ask);
  const changed = "Question changed. Check the terminal before retrying.";
  if (!allowed() || !q?.key || q.key !== ask.key) throw Error(changed);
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
        if (!allowed() || q?.key !== ask.key) throw Error(changed);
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
