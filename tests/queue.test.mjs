import test from "node:test";
import assert from "node:assert/strict";
import { parseQueue, reply } from "../mods/glass-rail-asks/queue.js";

const screen = (selected = 1, title = "Which\n  color?") => [
  "• Queued follow-up inputs", "", "  " + title, "",
  ...["Green", "Blue", "Other"].map((s,i) => (i+1 === selected ? "  › " : "    ") + (i+1) + ". " + s),
  "", "  enter submit   ⌃] skip   ⇧→ main prompt",
].join("\n");
const ask = { address: "t1", turn: 1, ...parseQueue(screen()) };
function fake() {
  const g = {address:"t1", state:"live", turn:1, title:"[ . ] Action Required | demo", status:{app:"codex",state:"working"}};
  const actions = [];
  const sim = { g, actions, selected: 1, title: undefined };
  sim.hc = async args => {
    if (args[0] === "get") return {code:0, stdout:JSON.stringify(g)};
    if (args[0] === "read") return {code:0, stdout:JSON.stringify({text:screen(sim.selected, sim.title)})};
    actions.push(args);
    if (args[2] === "down") sim.selected++;
    if (args[2] === "up") sim.selected--;
    return {code:0};
  };
  return sim;
}
test("recognizes only a complete active menu and joins wrapped text", () => {
  assert.equal(ask.question, "Which color?");
  assert.equal(ask.options.length, 2);
  assert.equal(parseQueue(screen()+"\n› prompt"), null);
  assert.equal(parseQueue(screen().replace("2.", "4.")), null);
  assert.equal(parseQueue(screen().replace("  › ", "    ")), null);
  assert.ok(parseQueue("• Queued follow-up inputs\n  ? 1 question\n    ⇧← to answer").hidden);
});
test("moves relative to the current highlight then submits once", async () => {
  for (const [start, target, key] of [[1,2,"down"],[2,1,"up"]]) {
    const sim = fake();
    sim.selected = start;
    await reply(sim.hc, ask, ask.options[target-1], async () => {});
    assert.deepEqual(sim.actions.map(a => a[2]), [key,"enter"]);
  }
});
test("no submission if the question changes during a redraw", async () => {
  const sim = fake();
  await assert.rejects(reply(sim.hc, ask, ask.options[1], async () => { sim.title = "Different?"; }));
  assert.deepEqual(sim.actions.map(a => a[2]), ["down"]);
});
test("rejects stale turns and a return to normal work", async () => {
  for (const patch of [{turn:2},{title:"Working"},{address:"t2"},{state:"dead"}]) {
    const sim = fake();
    Object.assign(sim.g,patch);
    await assert.rejects(reply(sim.hc, ask, {text:"hello"}));
    assert.deepEqual(sim.actions, []);
  }
});
test("custom answer uses one status-guarded paste", async () => {
  const sim = fake();
  await reply(sim.hc, ask, {text:"--自定义"});
  assert.deepEqual(sim.actions, [["send","--if","working","--","t1","--自定义"]]);
});

import Asks from "../mods/glass-rail-asks/main.js";
test("double click starts one delivery and stale cards cannot restart it", () => {
  const view = new Asks();
  view.queues = new Map([[ask.id,ask]]);
  view.sending = new Set();
  let starts = 0;
  const submit = () => view.submitQueue(ask, ask.options[0], {spawn: () => starts++});
  submit(); submit();
  view.sending.clear();
  view.queues.clear();
  submit();
  assert.equal(starts, 1);
});

const freeText = (field = "Type your answer") => [
  "• Queued follow-up inputs", "", "  请提供项目的", "  配置位置。", "",
  "  " + field, "", "  enter submit   ⌃] skip   ⇧→ main prompt",
].join("\n");
test("free text queue accepts a wrapped question without a menu", async () => {
  const q = parseQueue(freeText());
  assert.equal(q.question, "请提供项目的 配置位置。");
  assert.deepEqual(q.options, []);
  const sim = fake();
  const read = args => args[0] === "read" ? {code:0, stdout:JSON.stringify({text:freeText()})} : sim.hc(args);
  await reply(read, {...ask, ...q}, {text:"docs"});
  assert.deepEqual(sim.actions, [["send","--if","working","--","t1","docs"]]);
});
test("free text never appends to a draft or answers a previous question", async () => {
  assert.equal(parseQueue(freeText("existing draft")), null);
  assert.equal(parseQueue(freeText().split("enter submit")[0]), null);
  const sim = fake();
  const read = args => args[0] === "read" ? {code:0, stdout:JSON.stringify({text:freeText("draft")})} : sim.hc(args);
  await assert.rejects(reply(read, {...ask, ...parseQueue(freeText())}, {text:"docs"}));
  assert.deepEqual(sim.actions, []);
});
