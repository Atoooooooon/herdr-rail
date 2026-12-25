import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { groupFiles } from "./rows.js";
import { branchLabel, selectedWorktrees } from "./worktrees.js";
import { treeRow, treeRows, pathEntries, sortEntries } from "./file-tree.js";
import { tip } from "./tip.js";
import { ghostButton } from "./button.js";
import { alpha } from "./color.js";

const MOD = "mods/glass-rail-review";

// Keep discovery separate from the visible Changes list. A comparison only
// replaces the active repository's worktree, never the other repositories.
function workspaceChanges(tree, root, review, worktree, groupKey) {
  const group = review?.groups?.length > 1 && review.groups.find(g => g.key === groupKey);
  const paths = group && new Set(groupFiles(group));
  const changes = [];
  for (const repo of selectedWorktrees(tree).repos) {
    if (paths && repo.root !== root) continue;
    const source = repo.root === root && review && !worktree ? review.files : repo.files;
    const files = paths ? source.filter(f => paths.has(f.path)) : source;
    if (files.length || repo.error) changes.push({ repo, files });
  }
  return changes;
}

export function workspaceRows(tree, root, review, worktree, groupKey) {
  const rows = [];
  for (const owner of workspaceChanges(tree, root, review, worktree, groupKey)) {
    const { repo, files } = owner;
    const open = !tree.closed.has(repo.root) && files.length > 0;
    rows.push({ repo, owner, path: repo.root, name: repo.root.split("/").at(-1), depth: 0, dir: true, open, count: files.length });
    if (!open) continue;
    const key = path => repo.root + "/" + path;
    const kids = tree.folders ? pathEntries(files.map(({ path }) => ({ path }))) : null;
    const entries = kids ? treeRows(dir => sortEntries(kids.get(dir) ?? []), p => !tree.closed.has(key(p)), true)
      : files.map(({ path }) => ({ path, name: path.split("/").pop(), depth: 0 }));
    const statuses = new Map(files.map(f => [f.path, f.status]));
    for (const item of entries) {
      const real = item.path;
      rows.push({ ...item, path: key(real), chain: item.chain?.map(key), real, repo, owner, depth: item.depth + 1, status: statuses.get(real),
        folder: kids ? "" : real.split("/").slice(-4, -1).join("/") });
    }
  }
  return rows;
}

export function treeFoldAction(tree, rows) {
  const dirs = rows.filter(row => row.dir && row.count !== 0);
  if (!dirs.length) return null;
  const collapse = dirs.every(row => row.open);
  return { id: "tree", label: collapse ? "Collapse change tree" : "Expand change tree", icon: "folder-tree",
    run() {
      tree.closed = new Set(collapse ? dirs.filter(row => !row.real).map(row => row.path) : []);
      tree.rows = null;
    } };
}

export function workspaceHead(view, t, rows) {
  const tree = view.workspace;
  const changes = rows.filter(row => !row.real).map(row => row.owner);
  const count = changes.reduce((n, r) => n + r.files.length, 0);
  const tool = (id, label, options) => tip(view, t, id, label, ghostButton(view, t, id, { label, ...options }), { below: true });
  const canGroup = changes.some(r => r.files.some(f => f.path.includes("/")));
  return h_flex().flex_1().min_w(0).gap(5).items_center()
    .child(div().font_medium().child("Changes"))
    .child(div().text_color(t.dim).text_size(11).child(String(count)))
    .child(div().flex_1().min_w(0).truncate().text_color(t.dim).text_size(11)
      .child(view.scan ? "Refreshing…" : changes.find(r => r.repo.root === view.root)?.repo.label ?? ""))
    .when(canGroup, el => el.child(tool("workspace-folders", tree.folders ? "Show flat list" : "Group by folder", {
      icon: `${MOD}/icons/folder-open.svg`, on: tree.folders,
      act: cx => { tree.folders = !tree.folders; tree.rows = null; cx.notify(); } })))
    .child(tool("refresh-repos", "Refresh changes and diff", { icon: `${MOD}/icons/refresh-cw.svg`,
      disabled: Boolean(view.scan), act: cx => view.refresh(cx) }));
}

export function repoRow(t, row, id, active, focused) {
  const { repo, count } = row;
  const trailing = h_flex().max_w_1_2().items_center().gap(5).text_color(t.dim).text_size(11)
    .when(!repo.error, el => el.child(svg("mods/glass-rail-chrome/git-branch.svg").size(13).flex_none()))
    .child(div().min_w(0).truncate().child(repo.error || branchLabel(repo.branch)))
    .child(div().flex_none().min_w(22).text_center().rounded(8).px(5).py(1)
      .when(count > 0, el => el.bg(alpha(t.foreground, "16")).text_color(t.foreground)).child(count ? String(count) : ""));
  const leading = count ? svg(`${MOD}/icons/chevron-${row.open ? "down" : "right"}.svg`).size(14).text_color(t.dim) : div().size(14);
  return treeRow(t, MOD, row, id, { leading, trailing, focused, dim: !count }).tooltip(repo.label + " · " + (repo.error || repo.branch)).when(active, el => el.font_medium());
}
