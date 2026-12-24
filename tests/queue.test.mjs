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

import { resetHerdr } from "./herdr-stub.mjs";
import { readState, update } from "../mods/glass-rail-asks/state.js";
import { Engine } from "../mods/glass-rail-tabs/engine.js";

const queued = { ...ask, id:"t1:1:action", state:"pending", source:"title", detected_at:1 };
const context = { notify() {}, spawn(fn) { return this.job = fn(this); },
  timer:{after(ms,fn){queueMicrotask(fn);}} };
function panel(sim) {
  resetHerdr();
  globalThis.__herdr.hc = args => sim.hc(args);
  update(s => s.asks.push(queued));
  return Object.assign(new Asks(), {queues:new Map(), busy:new Set(), sending:new Set()});
}

test("an incomplete frame must not suppress the first automatic expansion", async () => {
  const sim = fake(), view = panel(sim);
  let text = "• Queued follow-up inputs";
  const hc = sim.hc;
  sim.hc = async args => {
    if (args[0] === "read") return {code:0,stdout:JSON.stringify({text})};
    if (args[2] === "shift+left") text = screen();
    return hc(args);
  };
  view.loadQueue(queued, context); await context.job;
  text += "\n  ? 1 question   ⇧← to answer";
  view.loadQueue(queued, context); await context.job;
  assert.equal(view.queues.get(queued.id).question, "Which color?");
  assert.deepEqual(sim.actions.map(a=>a[2]), ["shift+left"]);
});

test("Codex answers survive panel disposal without counting unconfirmed submissions", async () => {
  const sim = fake(), view = panel(sim);
  view.loadQueue(queued, context); await context.job;
  view.submitQueue(queued, queued.options[0], context); await context.job;
  const saved = readState().asks[0];
  assert.equal(saved.submitted, "Green");
  assert.equal(saved.state, "pending");
});

test("a terminal receipt belongs to its question, even with a closed panel", async () => {
  for (const title of ["Which color?", "Other question?"]) {
    const sim = fake();
    panel(sim);
    const H = globalThis.__herdr;
    H.terminals = [sim.g];
    H.agents = [];
    sim.g.title = "Working";
    sim.hc = async () => ({code:0,stdout:JSON.stringify({text:"↪ Re: "+title+"\n\n  Blue\n\n• Working"})});
    const e = new Engine();
    e.tick(context); await context.job;
    const saved = readState().asks[0];
    if (title === "Which color?") {
      assert.equal(saved.answer, "Blue");
      assert.equal(saved.state, "delivered");
      H.agents = [{address:"t1",title:"[ ! ] Action Required",app:"codex",status:"working"}];
      e.tick(context); await context.job;
      assert.deepEqual(readState().asks.map(a=>a.state), ["pending","delivered"]);
    } else assert.equal(saved.state,"pending");
  }
});

test("a folded menu with no repaint gets only one key, and a stale turn gets none", async () => {
  for (const turn of [1,2]) {
    const sim = fake(), view = panel(sim);
    sim.g.turn = turn;
    const hc = sim.hc;
    sim.hc = args => args[0] === "read" ? {code:0, stdout:JSON.stringify({
      text:"• Queued follow-up inputs\n  ? 1 question   ⇧← to answer"
    })} : hc(args);
    for (let i=0; i<2; i++) {
      view.loadQueue(queued,context); await context.job;
    }
    assert.deepEqual(sim.actions.map(a=>a[2]), turn === 1 ? ["shift+left"] : []);
  }
});

test("a closed panel captures a wrapped question and waits for a complete receipt", async () => {
  resetHerdr();
  const H = globalThis.__herdr, sim = fake();
  H.terminals = [sim.g];
  H.agents = [{address:"t1",title:sim.g.title,app:"codex",status:"working"}];
  let text = "? Which\n  color?\n\n  • Green\n  • Blue\n";
  H.hc = async () => ({code:0, stdout:JSON.stringify({text})});
  const engine = new Engine();
  engine.tick(context); await context.job;
  assert.equal(readState().asks[0].question, "Which color?");
  H.agents = [];
  text = "↪ Re: Which color?\n\n  Partial";
  engine.tick(context); await context.job;
  assert.equal(readState().asks[0].state, "pending");
  update(s => s.asks[0].lastRead -= 1000);
  text = "↪ Re: Which color?\n\n  Custom\n  response\n\n• Working";
  engine.tick(context); await context.job;
  assert.equal(readState().asks[0].answer, "Custom response");
});
