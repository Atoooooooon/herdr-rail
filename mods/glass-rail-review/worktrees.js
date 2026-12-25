import { div, svg } from "gpui-kit";
import { trigger } from "./trigger.js";
import { menuRow, menuHint, MENU_ROW } from "./menu-row.js";
import { scrollList } from "./list.js";
import { popover, BELOW } from "./controls.js";
import { LU, popupClosed, pickMark, searchField } from "./review-menu.js";

// Paths are identities. Different repositories in a task often share a branch.
const catalogs = new WeakMap();
const CURRENT = "./";

export function worktreeChoices(tree) {
  if (catalogs.has(tree.repos)) return catalogs.get(tree.repos);
  const groups = new Map();
  for (const repo of tree.repos) {
    if (!repo.label || repo.label.startsWith("/") || !repo.label.includes("/")) continue;
    const parent = repo.label.slice(0, repo.label.lastIndexOf("/"));
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent).push(repo);
  }
  const choices = [];
  const current = tree.repos.filter(r => r.current);
  if (current.length) {
    choices.push({ key: CURRENT, label: "Current workspace", repos: current });
  }
  if (!current.length || current.length < tree.repos.length) {
    choices.push({ key: null, label: "All worktrees", repos: tree.repos });
  }
  for (const [parent, repos] of groups) {
    if (repos.length > 1) choices.push({ key: parent, label: parent, repos, group: true });
  }
  for (const repo of tree.repos) {
    const label = !repo.label || repo.label.startsWith("/") ? repo.root.split("/").slice(-2).join("/") : repo.label;
    choices.push({ key: repo.root, label, repos: [repo], branch: repo.branch });
  }
  catalogs.set(tree.repos, choices);
  return choices;
}

export function selectedWorktrees(tree) {
  const choices = worktreeChoices(tree);
  return choices.find(c => c.key === tree.selection && c.repos.some(r => !r.error))
    ?? choices.find(c => tree.anchor && c.key === tree.anchor)
    ?? choices[0];
}

export function worktreeList(view) {
  const query = view.worktreeSearch.value().trim().toLowerCase();
  return worktreeChoices(view.workspace).filter(c =>
    [c.label, c.branch, c.key].some(s => s?.toLowerCase().includes(query)));
}

// Shorten only the displayed ref. Search and tooltips keep the full branch.
export const branchLabel = branch => branch?.split("/").at(-1) ?? "";

export function worktreeButton(view, t) {
  const choice = selectedWorktrees(view.workspace);
  const label = choice.key === CURRENT ? "Current" : choice.key ? choice.label.split("/").at(-1) : "Worktrees";
  return trigger(view, t, "review-worktrees", {
    label: "Switch worktree · " + choice.label, icon: "mods/glass-rail-chrome/git-branch.svg",
    wide: true, below: true, surface: "chrome", open: view.popup === "worktrees", closed: popupClosed("worktrees"),
    onOpen: (at, cx) => view.togglePopup("worktrees", cx, !at),
  }, el => el.when(view.width >= 520, b => b.child(div().max_w(100).truncate().child(label)))
    .child(svg(LU + "/chevron-down.svg").size(12)));
}

export function worktreeMenu(view, t) {
  const items = worktreeList(view);
  const draw = i => {
    const item = items[i], count = item.repos.reduce((n, r) => n + r.files.length, 0);
    const problem = item.repos.every(r => r.error);
    const detail = branchLabel(item.branch) || (item.group ? "Group" : "");
    return menuRow(view, t, "worktree-" + i, { at: [view, "worktreeAt", i], label: item.label,
      disabled: problem, hint: problem ? item.repos[0].error : undefined,
      lead: pickMark(item.key === view.workspace.selection),
      trail: menuHint(t, (detail ? detail + " · " : "") + count).max_w(158).truncate(),
      pick: cx => view.pickWorktree(item, cx) }).tooltip(item.branch ? item.key + " · " + item.branch : item.group ? item.key : item.label);
  };
  const height = Math.min(items.length * MENU_ROW, Math.max(MENU_ROW, view.height - 104), 360);
  return div().absolute().top(BELOW).left(8).child(popover(view, t, "worktree-menu").w(Math.min(460, view.width - 16)).p(4)
    .child(searchField(t, view.worktreeSearch).mx(8).mt(5))
    .child(scrollList(view, "worktrees", { count: items.length, row: MENU_ROW, at: view.worktreeAt, draw, height,
      wheeled: keep => { if (keep >= 0) view.worktreeAt = keep; } }))
    .when(!items.length, el => el.child(div().p(8).text_color(t.dim).child("No matching worktrees"))));
}
