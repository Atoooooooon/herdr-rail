import { branchLabel, worktreeList, selectedWorktrees } from "../mods/glass-rail-review/worktrees.js";
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { realpathSync, mkdtempSync, mkdirSync, symlinkSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workContext } from "../mods/glass-rail-review/terminal-context.js";
import { ALL_CHANGES } from "../mods/glass-rail-review/groups.js";
import { treeOf, toggleDir, showGroup } from "../mods/glass-rail-review/files.js";
import ReviewPanel from "../mods/glass-rail-review/main.js";
import { foldOptions, foldAll } from "../mods/glass-rail-review/diff.js";
import { reviewKey } from "../mods/glass-rail-review/keys.js";
import { worktreeTarget } from "../mods/glass-rail-review/workspace.js";
import { workspaceRepos } from "../mods/glass-rail-review/review-git.js";
import { workspaceRows } from "../mods/glass-rail-review/workspace-tree.js";
import { navSize, navStacked, setNavStacked } from "../mods/glass-rail-review/nav-column.js";

function useLocalGit(t) {
  const previous = globalThis.__herdr.exec;
  t.after(() => { globalThis.__herdr.exec = previous; });
  globalThis.__herdr.exec = async (cmd, args, { cwd }) => {
    const result = spawnSync(cmd, args, { cwd, encoding: "utf8" });
    assert.ifError(result.error);
    return { ...result, code: result.status };
  };
}

test("Review discovers linked projects and refreshes the tree and selection after a commit", async t => {
  const base = mkdtempSync(join(tmpdir(), "rail review "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  useLocalGit(t);
  const folder = join(base, "workspace"), repo = join(base, "ai", "project");
  mkdirSync(folder);
  assert.deepEqual(await workspaceRepos(folder), []);
  const git = (...args) => {
    const result = spawnSync("git", args, { cwd: base, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  };
  git("init", "-b", "dev", repo);
  writeFileSync(join(repo, "old.txt"), "original");
  git("-C", repo, "add", "old.txt");
  git("-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "--allow-empty", "-m", "initial");
  git("-C", repo, "worktree", "add", "--detach", join(folder, "work"));
  git("init", join(repo, "nested"));
  writeFileSync(join(repo, ".git", "info", "exclude"), "nested/\n");
  symlinkSync(join(base, "ai"), join(folder, "ai"));
  symlinkSync(repo, join(folder, "duplicate"));
  git("-C", repo, "mv", "old.txt", "renamed file.txt");
  writeFileSync(join(repo, "new 文件.txt"), "hello");
  const choices = await workspaceRepos(folder);
  assert.deepEqual(choices.map(r => [r.label, r.branch, r.files.length]), [["ai/project", "dev", 2], ["work", "HEAD", 0]]);
  assert.deepEqual(choices[0].files, [
    { path: "renamed file.txt", status: "R" },
    { path: "new 文件.txt", status: "A" },
  ]);
  const panel = new ReviewPanel(), tasks = [];
  const cx = { notify() {}, spawn(fn) { tasks.push(fn(cx)); } };
  const view = Object.create(panel);
  Object.assign(panel, { panel, front: view, bySpace: new Map([["space", view]]) });
  view.begin("space", folder);
  // Explicit All still follows changes between checkouts. The default stays local.
  const tree = view.workspace = { repos: choices, closed: new Set(), anchor: null, selection: null };
  Object.assign(view, { root: choices[0].root, page: "/worktree", scroll: {}, readable: () => true });
  git("-C", repo, "add", "new 文件.txt");
  git("-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "-m", "finish");
  writeFileSync(join(folder, "work", "other.txt"), "changed");
  const current = { repos: await workspaceRepos(folder), closed: new Set() };
  assert.deepEqual(selectedWorktrees(current).repos.map(r => r.label), ["ai/project"]);
  assert.deepEqual(workspaceRows(current, null, null, true), []);
  const task = join(base, "task");
  mkdirSync(task);
  symlinkSync(join(folder, "work"), join(task, "client"));
  const linkedOnly = {repos:await workspaceRepos(task), closed:new Set()};
  assert.deepEqual(selectedWorktrees(linkedOnly).repos.map(r => r.label), ["client"]);
  panel.bring(view, { id: "space" }, cx);
  await Promise.all(tasks);
  const next = panel.bySpace.get("space");
  assert.equal(next.root, choices[1].root);
  assert.equal(next.restoreTo, "other.txt");
  assert.deepEqual(workspaceRows(tree, next.root, null, true).map(r => r.name), ["work", "other.txt"]);
  rmSync(join(folder, "work", "other.txt"));
  let loads = 0;
  Object.assign(next, { readable: () => true, load: () => loads++ });
  next.refresh(cx);
  await Promise.all(tasks);
  assert.deepEqual(workspaceRows(tree, next.root, null, true), []);
  assert.equal(loads, 1);
});

test("one workspace tree isolates same-name files, folder folds and comparisons", () => {
  const path = "src/main/a.ts";
  const repos = ["/app", "/lib"].map(root => ({ root, files: [{ path, status: "M" }] }));
  const tree = { repos, closed: new Set() };
  const rows = (review = null) => workspaceRows(tree, "/app", review, !review);
  assert.deepEqual(rows().map(r => r.path), ["/app", "/app/" + path, "/lib", "/lib/" + path]);
  tree.folders = true;
  tree.closed.add("/app/src/main");
  assert.deepEqual(rows().map(r => r.path), ["/app", "/app/src/main", "/lib", "/lib/src/main", "/lib/" + path]);
  tree.closed.add("/lib");
  assert.deepEqual(rows({ files: [{ path: "old.ts", status: "removed" }] }).map(r => r.path), ["/app", "/app/old.ts", "/lib"]);
});

test("the workspace split constrains restored sizes in both layouts", () => {
  assert.equal(navSize(800, true, null).size, 320);
  assert.equal(navSize(800, true, 900).size, 640);
  assert.equal(navSize(800, true, 24).size, 96);
  assert.equal(navSize(800, false, null).size, 256);
  assert.equal(navSize(800, false, 900).size, 544);
  assert.equal(navSize(800, false, 320).size, 320);
});

test("the workspace tree defaults to the right and keeps its chosen position on resize", t => {
  const storage = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value),
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else delete globalThis.localStorage;
  });
  assert.equal(navStacked(), false);
  setNavStacked(true);
  assert.equal(navSize(1000, navStacked(), null).size, 400);
  setNavStacked(false);
  assert.equal(navSize(500, navStacked(), null).size, 244);
});

test("Changes hides clean repositories but keeps errors and selected comparisons", () => {
  const tree = { repos: [{ root: "/clean", files: [] }, { root: "/bad", files: [], error: "unavailable" }], closed: new Set() };
  assert.deepEqual(workspaceRows(tree, "/clean", null, true).map(r => r.path), ["/bad"]);
  assert.deepEqual(workspaceRows(tree, "/clean", { files: [{ path: "old" }] }, false).map(r => r.path),
    ["/clean", "/clean/old", "/bad"]);
});

test("the fold menu separates tree and diff actions and skips ineffective choices", () => {
  const files = [{ path: "a", test: true }, { path: "b", reviewed: true, changed: true }];
  const view = { workspace: { closed: new Set(), repos: [{ root: "/app", files }] },
    root: "/app", page: "/worktree", treeOpen: () => true, review: { files }, version: 0,
    collapsed: new Set(), closePopup() { this.popup = null; } };
  const options = () => foldOptions(view).map(f => f.id);
  assert.deepEqual(options(), ["tree", "collapse-all", "collapse-tests"]);
  foldAll(view, foldOptions(view)[0], {});
  assert.equal(view.workspace.closed.has("/app"), true);
  assert.equal(view.collapsed.size, 0);
  view.popup = "fold";
  view.foldAt = 2;
  reviewKey(view, { key: "enter" }, { notify() {}, stop_propagation() {} });
  assert.deepEqual([...view.collapsed], ["a"]);
  assert.deepEqual(options(), ["tree", "expand-all", "collapse-all"]);
  foldAll(view, foldOptions(view)[0], {});
  assert.equal(view.workspace.closed.size, 0);
  view.treeOpen = () => false;
  files[1].changed = false;
  assert.deepEqual(options(), ["expand-all", "collapse-all", "collapse-reviewed"]);
  foldAll(view, foldOptions(view)[2], {});
  assert.deepEqual(options(), ["expand-all"]);
  foldAll(view, foldOptions(view)[0], {});
  assert.equal(view.collapsed.size, 0);
});

test("workspace discovers nested project checkouts and registered worktrees outside the folder", async t => {
  const base = mkdtempSync(join(tmpdir(), "rail trees "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  useLocalGit(t);
  const folder = join(base, "workspace"), repo = join(folder, "work", "App A", "client");
  const git = (...args) => {
    const result = spawnSync("git", args, { cwd: base, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  };
  git("init", "-b", "main", repo);
  git("-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "--allow-empty", "-m", "initial");
  git("-C", repo, "worktree", "add", "--detach", join(base, "external tree"));
  git("init", join(folder, "work", "App A", "api"));
  git("init", join(folder, "work", "node_modules", "ignored"));
  writeFileSync(join(repo, "file.txt"), "one");
  const repos = await workspaceRepos(folder);
  assert.equal(repos.length, 3);
  assert.deepEqual(selectedWorktrees({repos}).repos.map(r => r.label).sort(), ["work/App A/api", "work/App A/client"]);
  const directlyOpened = await workspaceRepos(repo, repo);
  assert.equal(directlyOpened.length, 2);
  assert.equal(selectedWorktrees({repos:directlyOpened, anchor:directlyOpened[1].root}).key, directlyOpened[1].root);
  assert.ok(directlyOpened.every(r => r.root !== repos.find(r => r.label.endsWith("/api")).root));
  assert.equal(repos[0].label, "work/App A/client");
  assert.ok(repos.some(r => r.branch === "HEAD" && r.root.endsWith("/external tree")));
});

test("worktree picks isolate equal branch names, clean checkouts and project groups", () => {
  const repos = ["work/A/api", "work/A/web", "work/B/web", "clean"].map((label, i) => ({
    label, root: "/" + label, branch: "feature/shared", files: i === 3 ? [] : [{ path: "file.txt" }],
  }));
  const panel = new ReviewPanel(), view = Object.create(panel), cx = { notify() {} };
  Object.assign(panel, { panel, bySpace: new Map([["one", view]]), handle: { focus() {} } });
  view.begin("one", "/workspace");
  const workspace = { repos, closed: new Set() };
  Object.assign(view, { workspace, root: repos[2].root, page: "/worktree", worktreeSearch: { value: () => "WORK/a" } });
  const matches = worktreeList(view);
  assert.deepEqual(matches.map(m => m.label), ["work/A", "work/A/api", "work/A/web"]);
  view.pickWorktree(matches[0], cx);
  const next = panel.bySpace.get("one");
  assert.equal(next.root, "/work/A/api");
  assert.equal(view.evicted, true);
  assert.deepEqual(workspaceRows(workspace, next.root, null, true).filter(r => r.dir).map(r => r.path), ["/work/A/api", "/work/A/web"]);
  next.worktreeSearch = { value: () => "SHARED" };
  assert.equal(worktreeList(next).length, 4);
  next.pickWorktree(worktreeList(next)[3], cx);
  const clean = panel.bySpace.get("one");
  assert.equal(clean.root, "/clean");
  assert.equal(worktreeTarget(clean, selectedWorktrees(workspace).repos).root, "/clean");
  assert.deepEqual(workspaceRows(workspace, clean.root, null, true), []);
  workspace.repos = repos.slice(0, 3);
  assert.equal(selectedWorktrees(workspace).key, null);
});

test("worktree labels show the last branch component while search keeps the full ref", () => {
  const branch = "task/1006494-browserless";
  assert.equal(branchLabel(branch), "1006494-browserless");
  assert.equal(branchLabel("team/task/1006494-chromium-pool"), "1006494-chromium-pool");
  assert.equal(branchLabel("HEAD"), "HEAD");
  assert.equal(branchLabel("dev-3.14.1"), "dev-3.14.1");
  const workspace = { repos: [{ root: "/repo", label: "repo", branch }] };
  const matches = worktreeList({ workspace, worktreeSearch: { value: () => "task/1006494" } });
  assert.equal(matches[0].branch, branch);
});

test("refresh discovers a first linked worktree and releases a removed checkout", async t => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "rail linked ")));
  t.after(() => rmSync(base, {recursive:true, force:true}));
  useLocalGit(t);
  const repo = join(base, "repo"), linked = join(base, "linked");
  const git = (...args) => {
    const r = spawnSync("git", args, {cwd:base, encoding:"utf8"});
    assert.equal(r.status, 0, r.stderr);
  };
  git("init", repo);
  git("-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "--allow-empty", "-m", "init");
  const panel = new ReviewPanel(), view = Object.create(panel);
  const cx = { notify() {}, spawn(fn) { this.job = fn(this); } };
  Object.assign(panel, {panel, bySpace:new Map([["one", view]]), readable: () => true, load() {}, handle:{focus(){}}});
  view.begin("one", repo);
  Object.assign(view, {root:repo, page:"/worktree"});
  git("-C", repo, "worktree", "add", "--detach", linked);
  view.refresh(cx); await cx.job;
  assert.equal(view.workspace?.repos.length, 2);
  assert.equal(view.workspace.selection, repo);
  view.pickWorktree(selectedWorktrees({...view.workspace, selection:linked}), cx);
  const next = panel.bySpace.get("one");
  assert.equal(next.root, linked);
  git("-C", repo, "worktree", "remove", linked);
  next.refresh(cx); await cx.job;
  const restored = panel.bySpace.get("one");
  assert.equal(restored.root, repo);
  assert.ok(!restored.workspace);
});

test("a hidden workspace discards in-flight scans and discovers projects after being empty", async t => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "rail empty ")));
  t.after(() => rmSync(folder, {recursive:true, force:true}));
  useLocalGit(t);
  const panel = new ReviewPanel(), view = Object.create(panel);
  const cx = { notify() {}, spawn(fn) { this.job = fn(this); } };
  Object.assign(panel, {panel, bySpace:new Map([["one", view]]), readable: () => true});
  view.begin("one", folder);
  const tree = view.workspace = {repos:[], closed:new Set(), anchor:null};
  view.refresh(cx); await cx.job;
  assert.equal(view.noRepo, true);
  const root = join(folder, "new");
  assert.equal(spawnSync("git", ["init", root]).status, 0);
  view.refresh(cx);
  view.deferRead();
  await cx.job;
  assert.deepEqual(tree.repos, []);
  assert.equal(view.root, null);
  view.refresh(cx); await cx.job;
  assert.equal(panel.bySpace.get("one").root, root);
});

test("refresh detects git init in the workspace folder itself", async t => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), "rail init ")));
  t.after(() => rmSync(folder, {recursive:true, force:true}));
  useLocalGit(t);
  const panel = new ReviewPanel(), view = Object.create(panel);
  const cx = { notify() {}, spawn(fn) { this.job = fn(this); } };
  Object.assign(panel, {panel, bySpace:new Map([["one", view]]), readable: () => true, load() {}});
  view.begin("one", folder);
  view.workspace = {repos:[], closed:new Set(), anchor:null};
  view.refresh(cx); await cx.job;
  assert.equal(view.noRepo, true);
  assert.equal(spawnSync("git", ["init", folder]).status, 0);
  view.refresh(cx); await cx.job;
  assert.equal(view.root, folder);
  assert.equal(view.page, "/worktree");
  assert.equal(view.noRepo, false);
});

test("a new tab in the same folder does not inherit another tab's Review filter", () => {
  const panel = new ReviewPanel(), cx = {timer:{after(){}}};
  Object.assign(panel, {panel, bySpace:new Map()});
  const space = {id:"local", tabs:[{id:"first",active:true}]};
  const panes = ["first", "second"].map(tab => ({tab, terminal:"term-" + tab, cwd:"/same"}));
  assert.deepEqual(workContext(space.id, "first", panes), {folder:"/same", session:"term-first"});
  assert.deepEqual(workContext(space.id, "second", panes), {folder:"/same", session:"term-second"});
  const first = panel.spaceReview(space, cx);
  first.workspace = {selection:"/previous"};
  space.tabs = [{id:"second", active:true}];
  const second = panel.spaceReview(space, cx);
  assert.equal(first.evicted, true);
  assert.equal(second.workspace, undefined);
  assert.equal(second.dockFolder, first.dockFolder);
});

test("one click opens a compact directory chain up to files or a fork", () => {
  const chain = "packages/mcp-server/test/fixtures/workflows";
  const group = {files:[chain + "/sample.json", chain + "/nested/one.txt",
    "plugins/fde-hub/skills/a/a.md", "plugins/fde-hub/skills/b/b.md"], missing:[], children:[]};
  const view = {review:{}, group:()=>group, flipped:new Set()};
  const cx = {notify() {}};
  const click = () => toggleDir(view, treeOf(view)[0], cx);
  click();
  assert.deepEqual(treeOf(view).map(r => r.name), [
    "packages / mcp-server / test / fixtures / workflows", "sample.json", "nested", "plugins / fde-hub / skills"
  ]);
  click();
  assert.equal(treeOf(view).length, 2);
  click();
  assert.equal(treeOf(view)[1].name, "sample.json");
  toggleDir(view, treeOf(view).at(-1), cx);
  assert.deepEqual(treeOf(view).slice(-2).map(r => [r.name, r.open]), [["a",false],["b",false]]);
});

test("keyboard opens a merged workspace row even if an intermediate folder was closed", () => {
  const workspace = {folders:true, closed:new Set(["/repo/a", "/repo/a/b"]),
    repos:[{root:"/repo", files:[{path:"a/b/c/file.txt"}]}]};
  const view = {workspace, root:"/repo", page:"/worktree", treeShown:true, focusPath:"/repo/a/b/c"};
  treeOf(view);
  reviewKey(view, {keystroke:"right"}, {notify(){}, stop_propagation(){}});
  assert.equal(treeOf(view).at(-1).name, "file.txt");
  assert.equal(workspace.closed.size, 0);
});

test("workspace category switches filter files and folder actions without losing the overview", () => {
  const group = (key, files, children = []) => ({key, files, children, missing:[], notes:{}});
  const files = ["src/readme.md", "src/app.js", "src/test.js"].map(path => ({path, status:"M"}));
  const review = {files, groups:[group("docs", [files[0].path]), group("code", [files[1].path]),
    group("tests", [], [group("unit", [files[2].path])])]};
  const view = new ReviewPanel();
  view.begin("demo", "/workspace");
  Object.assign(view, {root:"/app", page:"/worktree", review, scrollToTop(){},
    workspace:{closed:new Set(), repos:[{root:"/app", files}, {root:"/other", files:[{path:"src/app.js"}]}]}});
  const paths = () => treeOf(view).filter(r => !r.dir).map(r => r.path);
  const pick = key => showGroup(view, key, {notify(){}});
  assert.equal(paths().length, 4);
  pick("docs");
  assert.deepEqual(paths(), ["/app/src/readme.md"]);
  pick("code");
  assert.deepEqual(paths(), ["/app/src/app.js"]);
  view.workspace.folders = true;
  pick("tests");
  assert.deepEqual(paths(), ["/app/src/test.js"]);
  assert.equal(treeOf(view)[0].count, 1);
  assert.deepEqual(treeOf(view)[1].owner.files.map(f => f.path), ["src/test.js"]);
  view.workspace.scrollTop = {"review-files": 240};
  pick(ALL_CHANGES);
  assert.equal(view.workspace.scrollTop["review-files"], 0);
  view.select("src/app.js", {notify(){}}, {scroll:false});
  assert.equal(view.groupKey, ALL_CHANGES);
  assert.equal(view.group().files.length, 3);
  assert.equal(paths().length, 4);
});
