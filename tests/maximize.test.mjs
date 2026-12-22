import test from "node:test";
import assert from "node:assert/strict";
import { resetHerdr, shared, run } from "herdr";
import Tabs from "../mods/glass-rail-tabs/main.js";

function workspace({ hidden = false } = {}) {
  const host = resetHerdr();
  const sidebar = { id: "sidebar", hidden }, main = { id: "main", hidden: false };
  const body = { id: "panel-body", active: "review" };
  const panel = { id: "panel", size: { px: 720 }, hidden, children: [body] };
  host.layout = { children: [sidebar, main, panel] };
  host.run = (name, { id, ...args }) => {
    const node = host.layout.children.find(n => n.id === id);
    if (name === "layout.resize") node.size = args;
    else if (name === "layout.select") body.active = args.child;
    else if (name === "layout.hide" || name === "layout.show") node.hidden = name === "layout.hide";
    else assert.fail(name);
  };
  const tabs = new Tabs();
  tabs.selected = "a";
  return { tabs, sidebar, panel, main, body };
}

test("Review maximizes and restores the exact split", () => {
  const { tabs, sidebar, panel, main } = workspace();
  tabs.maximize("review");
  assert.deepEqual([sidebar.hidden, main.hidden, panel.size], [true, true, { weight: 1 }]);
  tabs.maximize("review");
  assert.deepEqual([sidebar.hidden, main.hidden, panel.size], [false, false, { px: 720 }]);
});

test("terminal restore preserves panels that were hidden", () => {
  for (const hidden of [true, false]) {
    const { tabs, sidebar, panel } = workspace({ hidden });
    tabs.maximize("terminal");
    assert.ok(sidebar.hidden && panel.hidden);
    tabs.maximize("terminal");
    assert.deepEqual([sidebar.hidden, panel.hidden], [hidden, hidden]);
  }
});

test("switching tabs or dismissing Review cannot leave the terminal hidden", () => {
  for (const close of [true, false]) {
    const { tabs, sidebar, main, panel, body } = workspace();
    tabs.maximize("review");
    if (close) run("layout.hide", { id: "panel" }); else tabs.selected = "b";
    tabs.syncPanel({ id: "one" }, panel, body, ["review"]);
    assert.deepEqual([sidebar.hidden, main.hidden, panel.hidden, panel.size.px], [false, false, close, 720]);
    assert.equal(shared("glass-rail-tabs.maximized"), null);
  }
});

test("opening a panel from a maximized terminal restores the workspace", () => {
  const { tabs, sidebar, panel, body } = workspace();
  tabs.maximize("terminal");
  tabs.togglePanel("review");
  assert.deepEqual([sidebar.hidden, panel.hidden, body.active], [false, false, "review"]);
});
