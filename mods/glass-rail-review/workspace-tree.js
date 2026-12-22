import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { treeRow, treeRows, pathEntries, sortEntries } from "./file-tree.js";
import { foldAllButton } from "./nav-column.js";
import { ghostButton } from "./button.js";
import { alpha } from "./color.js";

const MOD = "mods/glass-rail-review";

// Absolute keys keep identical relative paths in different checkouts independent.
// Only the active review owns marks. Other repositories just advertise Git status.
export function workspaceRows(tree, root, review, worktree) {
  const rows = [];
  for (const repo of tree.repos) {
    const active = repo.root === root && review;
    const files = active && !worktree ? review.files : repo.files;
    const open = !tree.closed.has(repo.root) && files.length > 0;
    rows.push({ repo, path: repo.root, name: repo.label, depth: 0, dir: true, open, count: files.length });
    if (!open) continue;
    const key = path => repo.root + "/" + path;
    const kids = tree.folders ? pathEntries(files.map(({ path }) => ({ path }))) : null;
    const entries = kids ? treeRows(dir => sortEntries(kids.get(dir) ?? []), p => !tree.closed.has(key(p)), true)
      : files.map(({ path }) => ({ path, name: path.split("/").pop(), depth: 0 }));
    const statuses = new Map(files.map(f => [f.path, f.status]));
    for (const item of entries) {
      const real = item.path;
      rows.push({ ...item, path: key(real), real, repo, depth: item.depth + 1, status: statuses.get(real),
        folder: kids ? "" : real.split("/").slice(-4, -1).join("/") });
    }
  }
  return rows;
}

export function workspaceHead(view, t) {
  const tree = view.workspace;
  const files = repo => repo.root === view.root && view.review && view.page !== "/worktree" ? view.review.files : repo.files;
  const folded = tree.closed.size > 0;
  const count = tree.repos.reduce((n, r) => n + files(r).length, 0);
  return h_flex().flex_1().min_w(0).gap(5).items_center()
    .child(div().font_medium().child("Changes"))
    .child(div().text_color(t.dim).text_size(11).child(String(count)))
    .child(div().flex_1().min_w(0).truncate().text_color(t.dim).text_size(11)
      .child(tree.repos.find(r => r.root === view.root)?.label ?? ""))
    .child(ghostButton(view, t, "workspace-folders", { icon: `${MOD}/icons/folder-open.svg`, label: "Group by folder",
      on: tree.folders, act: cx => { tree.folders = !tree.folders; tree.rows = null; cx.notify(); } }))
    .child(ghostButton(view, t, "refresh-repos", { icon: `${MOD}/icons/refresh-cw.svg`, label: "Refresh", disabled: tree.busy,
      act: cx => { view.scanWorkspace(cx); view.load(cx); } }))
    .child(foldAllButton(view, t, MOD, "fold-repos", folded, cx => {
      tree.closed = new Set(folded ? [] : tree.repos.filter(r => files(r).length).map(r => r.root));
      tree.rows = null; cx.notify();
    }));
}

export function repoRow(t, row, id, active, focused) {
  const { repo, count } = row;
  const trailing = h_flex().items_center().gap(5).text_color(t.dim).text_size(11)
    .when(!repo.error, el => el.child(svg("mods/glass-rail-chrome/git-branch.svg").size(13)))
    .child(div().max_w(100).truncate().child(repo.error || repo.branch))
    .child(div().min_w(22).text_center().rounded(8).px(5).py(1)
      .when(count > 0, el => el.bg(alpha(t.foreground, "16")).text_color(t.foreground)).child(count ? String(count) : ""));
  const leading = count ? svg(`${MOD}/icons/chevron-${row.open ? "down" : "right"}.svg`).size(14).text_color(t.dim) : div().size(14);
  return treeRow(t, MOD, row, id, { leading, trailing, focused, dim: !count }).when(active, el => el.font_medium());
}
