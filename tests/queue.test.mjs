import test from "node:test";
import { readFileSync } from "node:fs";
import { queueTranscript } from "../mods/glass-rail-tabs/parse.js";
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
test("double click starts one delivery and stale cards cannot restart it", async () => {
  const view = panel(fake());
  view.queues.load(queued, context); await context.job;
  let starts = 0;
  const submit = () => view.submitQueue(queued, queued.options[0], {spawn: () => starts++});
  submit(); submit();
  view.queues.sync([], context);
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
import { askInbox, readState, update } from "../mods/glass-rail-asks/state.js";
import { Engine } from "../mods/glass-rail-tabs/engine.js";

const queued = { ...ask, id:"t1:1:action", state:"pending", source:"title", detected_at:1 };
const context = { notify() {}, spawn(fn) { return this.job = fn(this); },
  timer:{after(ms,fn){queueMicrotask(fn);}} };
function panel(sim) {
  resetHerdr();
  globalThis.__herdr.hc = args => sim.hc(args);
  update(s => s.asks.push(queued));
  return new Asks();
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
  view.queues.load(queued, context); await context.job;
  text += "\n  ? 1 question   ⇧← to answer";
  view.queues.load(queued, context); await context.job;
  assert.equal(view.queues.get(queued.id).question, "Which color?");
  assert.deepEqual(sim.actions.map(a=>a[2]), ["shift+left"]);
});

test("Codex answers survive panel disposal without counting unconfirmed submissions", async () => {
  const sim = fake(), view = panel(sim);
  view.queues.load(queued, context); await context.job;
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
      view.queues.load(queued,context); await context.job;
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

const multiple = readFileSync(new URL("./fixtures/codex-queue-multiple.txt", import.meta.url), "utf8");
test("the active Codex page owns both the preview and the answer choices", () => {
  const page = parseQueue(multiple);
  assert.match(queueTranscript(multiple).question, /^你最想/);
  assert.deepEqual([page.index, page.total], [1, 2]);
  assert.equal(page.question, queueTranscript(multiple).question);
  assert.equal(page.options.length, 3);
  assert.equal(page.selected, 1);
});

test("Herdr's isolated modules ship the same Codex frame reader", () => {
  const source = mod => readFileSync(new URL(`../mods/glass-rail-${mod}/queue-frame.js`, import.meta.url), "utf8");
  assert.equal(source("asks"), source("tabs"));
});

const lastPage = multiple.replace("1 of 2", "2 of 2").replace("⇧→ main prompt   ⇧← next question", "⇧→ prev question");

test("a changed page cancels delivery even with identical question and choices", async () => {
  const first = parseQueue(multiple), second = parseQueue(lastPage);
  assert.equal(first.question, second.question);
  assert.notEqual(first.key, second.key);
  const sim = fake();
  let text = multiple;
  const read = args => args[0] === "read" ? {code:0, stdout:JSON.stringify({text})} : sim.hc(args);
  const card = {...ask, ...first};
  await assert.rejects(reply(read, card, card.options[1], async () => { text = lastPage; }), /Question changed/);
  await assert.rejects(reply(read, card, {text:"old draft"}), /Question changed/);
  assert.deepEqual(sim.actions.map(a => a[2]), ["down"]);
});

test("a middle page can have an empty text editor and wrapped navigation", () => {
  const frame = freeText().replace("请提供", "2 of 3\n  请提供")
    .replace("⇧→ main prompt", "⇧→ prev question\n  ⇧← next question");
  const page = parseQueue(frame);
  assert.equal(page.question, "请提供项目的 配置位置。");
  assert.deepEqual([page.index, page.total, page.options.length], [2, 3, 0]);
  assert.equal(parseQueue(frame.replace("Type your answer", "unfinished draft")), null);
});

test("incomplete, folded and ambiguous queues cannot masquerade as the last transcript question", () => {
  const transcript = multiple.split("• Queued")[0];
  const folded = transcript + "• Queued follow-up inputs\n  ? 2 questions   ⇧← to answer";
  assert.equal(parseQueue(folded).total, 2);
  for (const frame of [transcript, folded, multiple.replace("1 of 2", "3 of 2"),
    multiple.replace("1 of 2", ""), multiple.split("enter submit")[0], multiple + "› prompt"]) {
    assert.equal(queueTranscript(frame), null);
    assert.ok(!parseQueue(frame)?.key);
  }
});

test("one pending Asks card follows the live page and drops stale submit handlers", async () => {
  const sim = fake(), view = panel(sim), hc = sim.hc;
  let text = multiple;
  sim.hc = args => args[0] === "read" ? {code:0, stdout:JSON.stringify({text})} : hc(args);
  const refresh = async () => {
    view.queues.load(readState().asks[0], context);
    await context.job;
    return view.queues.get(queued.id);
  };
  const first = await refresh();
  assert.equal(readState().asks[0].question, first.question);
  view.submitQueue({...queued, ...first}, first.options[0], context);
  await context.job;
  text = lastPage;
  const second = await refresh();
  assert.equal(second.index, 2);
  assert.equal(readState().asks[0].submitted, null);
  view.submitQueue({...queued, ...first}, first.options[0], context);
  assert.deepEqual(sim.actions.map(a => a[2]), ["enter"]);
  view.submitQueue({...queued, ...second}, second.options[0], context);
  await context.job;
  assert.deepEqual(sim.actions.map(a => a[2]), ["enter", "enter"]);
});

test("folded single questions keep their preview but incomplete terminal reads cannot submit", async () => {
  const folded = "? Color?\n\n  • Blue\n\n• Queued follow-up inputs\n  ? 1 question   ⇧← to answer";
  assert.deepEqual(queueTranscript(folded), { question: "Color?" });
  const sim = fake();
  const read = args => args[0] === "read" ? { code: 0, stdout: JSON.stringify({ complete: false, text: screen() }) } : sim.hc(args);
  await assert.rejects(reply(read, ask, ask.options[0]), /Question changed/);
  assert.deepEqual(sim.actions, []);
});

const foldedBatch = [
  "• Queued follow-up inputs", "  ? 3 questions", "    ⇧← to answer", "", "› Ask Codex to do anything", "", "  ? for shortcuts",
].join("\n");

test("a folded batch is bounded by the main composer, not the end of screen", () => {
  assert.equal(parseQueue(foldedBatch)?.total, 3);
  assert.equal(parseQueue(foldedBatch.replace("3 questions", "1 question"))?.hidden, true);
  assert.equal(parseQueue(foldedBatch.replace("› Ask Codex to do anything", "• Working")), null);
});

test("a pending Codex batch in a different space loads and expands at its own terminal", async () => {
  const sim = fake(), view = panel(sim);
  const H = globalThis.__herdr;
  H.layout = { id: "panel", children: [{ id:"panel-body", active:"asks" }] };
  H.focused = {space:"local"};
  update(s => { s.asks[0].space = "remote"; s.asks[0].space_name = "same name"; });
  let text = foldedBatch;
  const hc = sim.hc;
  sim.hc = async args => {
    if (args[0] === "read") return {code:0, stdout:JSON.stringify({text})};
    if (args[2] === "shift+left") text = multiple.replace("1 of 2", "1 of 3");
    return hc(args);
  };
  view.refreshQueues(context);
  await context.job;
  assert.deepEqual(sim.actions, [["keys", queued.address, "shift+left"]]);
  assert.equal(view.queues.get(queued.id).options.length, 3);
  assert.equal(view.queues.get(queued.id).total, 3);
});

test("badge and inbox include other spaces even with matching names and scoped history", () => {
  resetHerdr();
  update(s => {
    for (const space of ["remote", "local"]) {
      s.asks.push({space, space_name:"project", state:"pending"}, {space, state:"delivered"});
    }
    s.asks.push({notice:true, state:"pending"}, {space:"remote", state:"failed"});
  });
  for (const all of [true, false]) {
    const {cards, waiting, done} = askInbox("local", all);
    assert.deepEqual(waiting.map(a => a.space), ["local", "remote"]);
    assert.equal(cards.length, 4);
    assert.deepEqual(done.map(a => a.space), all ? ["remote", "local"] : ["local"]);
  }
});

test("notifications between the folded queue and composer do not hide the shortcut", () => {
  for (const notice of ["        New activity · ↓ Back to bottom · esc", "  Another status line\n  More activity"]) {
    const text = foldedBatch.replace("3 questions", "1 question").replace("› Ask", notice + "\n› Ask");
    assert.equal(parseQueue(text)?.hidden, true);
    assert.equal(parseQueue(text.replace(notice, "• Working")), null);
    assert.equal(parseQueue(text.replace("⇧← to answer", "⇧←")), null);
  }
});

test("a cached question from a previous panel does not prevent opening the live queue", async () => {
  const sim = fake(), view = panel(sim), hc = sim.hc;
  let text = foldedBatch;
  sim.hc = async args => {
    if (args[0] === "read") return {code:0, stdout:JSON.stringify({text})};
    if (args[2] === "shift+left") text = multiple.replace("1 of 2", "1 of 3");
    return hc(args);
  };
  view.queues.load({...queued, queueKey:ask.key}, context); await context.job;
  assert.equal(view.queues.get(queued.id).total, 3);
  assert.deepEqual(sim.actions.map(a => a[2]), ["shift+left"]);
});

test("partial redraws do not repeat expansion, reopening resets only the attempt", async () => {
  const sim = fake(), view = panel(sim), hc = sim.hc;
  const layout = globalThis.__herdr.layout = {id:"panel", children:[{id:"panel-body", active:"asks"}]};
  let text;
  sim.hc = args => args[0] === "read" ? {code:0, stdout:JSON.stringify({text})} : hc(args);
  for (text of ["", foldedBatch, "• Queued follow-up inputs", foldedBatch]) {
    view.refreshQueues(context); await context.job;
  }
  assert.deepEqual(sim.actions.map(a => a[2]), ["shift+left"]);
  const previous = view.queues.get(queued.id);
  layout.hidden = true;
  view.refreshQueues(context);
  assert.equal(view.queues.get(queued.id), previous);
  layout.hidden = false;
  view.refreshQueues(context); await context.job;
  assert.deepEqual(sim.actions.map(a => a[2]), ["shift+left", "shift+left"]);
});

test("a dismissed card cannot expand or overwrite the question after an async read", async () => {
  for (const text of [foldedBatch, screen(1, "New question?")]) {
    const sim = fake(), view = panel(sim), hc = sim.hc;
    sim.hc = args => args[0] === "read" ? {code:0, stdout:JSON.stringify({text})} : hc(args);
    view.queues.load(queued, context);
    update(s => { s.asks[0].state = "dismissed"; });
    await context.job;
    assert.deepEqual(sim.actions, []);
    assert.equal(readState().asks[0].question, queued.question);
  }
});

test("a submitted page cannot be answered again from another panel's cached card", async () => {
  const sim = fake(), view = panel(sim);
  view.queues.load(queued, context); await context.job;
  update(s => { s.asks[0].submitted = "Green"; });
  view.submitQueue(queued, queued.options[1], context); await context.job;
  assert.deepEqual(sim.actions, []);
});

test("a later page in another window supersedes a slow read and its old options", async () => {
  const sim = fake(), view = panel(sim);
  view.queues.load(queued, context); await context.job;
  view.queues.load(queued, context);
  const next = parseQueue(multiple);
  update(s => Object.assign(s.asks[0], {queueKey:next.key, question:next.question}));
  await context.job;
  const current = readState().asks[0];
  assert.equal(current.queueKey, next.key);
  assert.deepEqual(view.queues.card(current).options, []);
  view.submitQueue(queued, queued.options[0], context);
  assert.deepEqual(sim.actions, []);
});

test("text editor survives partial frames and panel hide, but never follows another page", async () => {
  const sim = fake(), view = panel(sim), hc = sim.hc;
  let text = freeText();
  sim.hc = args => args[0] === "read" ? {code:0, stdout:JSON.stringify({text})} : hc(args);
  const read = async () => {
    view.queues.load(queued, context); await context.job;
    return view.editors.get(queued.id)?.editor;
  };
  const original = await read();
  assert.ok(original);
  text = "• Queued follow-up inputs";
  await read();
  view.queues.hide();
  text = freeText();
  assert.equal(await read(), original);
  text = freeText().replace("配置位置", "项目名称");
  assert.notEqual(await read(), original);
});

test("two windows opening one folded request send only one shortcut", async () => {
  const sim = fake(), views = [panel(sim), new Asks()], hc = sim.hc;
  sim.hc = args => args[0] === "read" ? {code:0, stdout:JSON.stringify({text:foldedBatch})} : hc(args);
  const load = v => { v.queues.load(queued, context); return context.job; };
  await Promise.all(views.map(load));
  await load(new Asks());
  assert.deepEqual(sim.actions.map(a => a[2]), ["shift+left"]);
});

test("simultaneous submissions from separate windows have a single sender", async () => {
  const sim = fake(), views = [panel(sim), new Asks()];
  for (const v of views) { v.queues.load(queued, context); await context.job; }
  await Promise.all(views.map(v => {
    v.submitQueue(queued, queued.options[0], context);
    return context.job;
  }));
  assert.deepEqual(sim.actions.map(a => a[2]), ["enter"]);
  assert.equal(readState().asks[0].submitted, "Green");
});

test("after a nonfinal submit the next folded question opens once without manual input", async () => {
  const sim = fake(), view = panel(sim), hc = sim.hc;
  let text = multiple;
  sim.hc = args => {
    if (args[0] === "read") return {code:0, stdout:JSON.stringify({text})};
    if (args[2] === "enter") text = foldedBatch.replace("3 questions", "2 questions");
    if (args[2] === "shift+left") text = lastPage;
    return hc(args);
  };
  const refresh = async () => {
    view.queues.load(readState().asks[0], context); await context.job;
    return view.queues.get(queued.id);
  };
  const first = await refresh();
  view.submitQueue({...queued,...first}, first.options[0], context); await context.job;
  const second = await refresh();
  assert.equal(second.index, 2);
  view.submitQueue({...queued,...second}, second.options[0], context); await context.job;
  await refresh();
  assert.deepEqual(sim.actions.map(a => a[2]), ["enter", "shift+left", "enter"]);
});

test("failed sends release ownership and another panel can retry", async () => {
  const sim = fake(), first = panel(sim), second = new Asks(), hc = sim.hc;
  for (const v of [first, second]) { v.queues.load(queued, context); await context.job; }
  sim.hc = args => args[2] === "enter" ? {code:1} : hc(args);
  first.submitQueue(queued, queued.options[0], context); await context.job;
  assert.match(first.queues.get(queued.id).error, /Could not send/);
  assert.equal(readState().asks[0].queueAction, undefined);
  sim.hc = hc;
  second.submitQueue(queued, queued.options[0], context); await context.job;
  assert.deepEqual(sim.actions.map(a => a[2]), ["enter"]);
});

test("a closing title during Enter acknowledgement retains the unconfirmed answer", async () => {
  const sim = fake(), view = panel(sim), hc = sim.hc;
  view.queues.load(queued, context); await context.job;
  sim.hc = args => {
    if (args[2] === "enter") update(s => { s.asks[0].gone_since = Date.now(); });
    return hc(args);
  };
  view.submitQueue(queued, queued.options[0], context); await context.job;
  const saved = readState().asks[0];
  assert.equal(saved.submitted, "Green");
  assert.equal(saved.queueAction, undefined);
  assert.equal(saved.state, "pending");
});
