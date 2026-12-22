import test from "node:test";
import assert from "node:assert/strict";
import ReviewPanel from "../mods/glass-rail-review/main.js";
import { inlineTokens } from "../mods/glass-rail-review/inline-diff.js";
import { buildItems, codeInset, clipRows, lineCount, wrapColumns, wrapRow } from "../mods/glass-rail-review/rows.js";

const row = (kind, ...strings) => ({ kind, tokens: strings.map((s, i) => [s, i ? "blue" : "gold"]) });
function render(rows, split, wrap, status = "modified") {
  const file = { path: "test.sql", status, hunks: [{ rows: clipRows(rows) }] };
  return buildItems({ files: [file] }, { files: [file.path], children: [], notes: {} },
    { split, width: 480, wrap, collapsed: new Set(), full: new Map() }).at(-1);
}
const marked = tokens => tokens.filter(t => t[2]).map(t => t[0]).join("");
const text = tokens => tokens.map(t => t[0]).join("");

for (const split of [false, true]) test(`${split ? "Split" : "Unified"} highlights only the inserted SQL item across wrap boundaries`, () => {
  const rows = [row("-", '["queryTableData", "queryAsset.compile"]'),
    row("+", '["queryTableData", "resolve', 'Dimensions", "queryAsset.compile"]')];
  const wrap = wrapColumns(480, 7);
  const run = render(rows, split, wrap);
  assert.equal(run.kind, split ? "pair" : "row");
  const added = split ? run.lines[0].right : run.lines[1];
  for (const cols of [9, 100]) {
    const lines = wrapRow(added, cols);
    assert.equal(lines.length, lineCount(added, cols));
    assert.equal(text(lines.flat()), text(rows[1].tokens));
    assert.equal(marked(lines.flat()), ', "resolveDimensions"');
    assert.deepEqual([...new Set(lines.flat().filter(t => t[2]).map(t => t[1]))], ["gold", "blue"]);
    assert.equal(marked(wrapRow(rows[0], cols).flat()), "");
  }
});

test("Split stays active when the workspace tree narrows the diff, until toggled off", () => {
  const view = new ReviewPanel(), cx = { notify() {} };
  view.view = 480;
  assert.equal(view.splitShown(), false);
  view.toggleSplit(cx);
  for (const width of [900, 639, 320]) {
    view.view = width;
    assert.equal(view.splitShown(), true);
  }
  view.toggleSplit(cx);
  assert.equal(view.splitShown(), false);
});

test("scroll mode preserves syntax and highlights independent edits on both sides", () => {
  const rows = [row("-", "中文 old + red 🐈"), row("+", "中文 new + blue 🐈")];
  render(rows, true, null);
  assert.equal(marked(inlineTokens(rows[0])), "oldred");
  assert.equal(marked(inlineTokens(rows[1])), "newblue");
  for (const r of rows) {
    assert.equal(text(inlineTokens(r)), text(r.tokens));
    assert.equal(text(wrapRow(r, 4).flat()), text(r.tokens));
  }
});

test("context, unpaired lines and one-sided files retain their original tokens", () => {
  const rows = [row(" ", "same"), row("-", "old"), row("+", "new"), row("+", "extra")];
  const run = render(rows, true, null);
  assert.equal(run.lines.length, 3);
  for (const r of [rows[0], rows[3]]) assert.equal(inlineTokens(r), r.tokens);
  assert.equal(render([row("+", "file")], true, null, "added").kind, "solo");
  assert.equal(render([row("-", "file")], true, null, "removed").kind, "solo");
});

test("a later page completing a pair invalidates the previously wrapped deletion", () => {
  const left = row("-", "value = 10");
  render([left], false, null);
  assert.equal(marked(wrapRow(left, 10).flat()), "");
  render([left, row("+", "value = 20")], false, null);
  assert.equal(marked(wrapRow(left, 10).flat()), "10");
});

test("narrow split wrapping fits the actual space after gutters", () => {
  const width = 210, char = 7;
  assert.ok(wrapColumns(width, char).pair * char + codeInset(true) <= (width - 1) / 2);
});

test("clipping a long line cannot leave an unpaired surrogate", () => {
  const [r] = clipRows([row("+", "x".repeat(999) + "🐈")]);
  assert.equal(text(r.tokens), "x".repeat(999));
});
