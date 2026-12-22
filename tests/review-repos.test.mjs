import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workspaceRepos } from "../mods/glass-rail-review/review-git.js";
import { workspaceRows } from "../mods/glass-rail-review/workspace-tree.js";
import { navSize, navStacked, setNavStacked } from "../mods/glass-rail-review/nav-column.js";

test("Review discovers linked projects and worktrees without descending into repos", async t => {
  const base = mkdtempSync(join(tmpdir(), "rail review "));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  globalThis.__herdr.exec = (cmd, args, { cwd }) => {
    const result = spawnSync(cmd, args, { cwd, encoding: "utf8" });
    assert.ifError(result.error);
    return { ...result, code: result.status };
  };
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
