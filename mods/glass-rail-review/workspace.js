// A docked folder may be a project collection or a checkout. Discover its
// current shape on every refresh, including single and empty workspaces.
import { repositoryRoot, workspaceRepos, worktreeRoots } from "./review-git.js";
import { selectedWorktrees } from "./worktrees.js";
import { reviewShown } from "./panel.js";

// A shared folder is not a session. Legacy selections had no terminal identity.
function savedReview(view) {
  const saved = reviewShown(view.space);
  return view.session && saved?.session === view.session && saved.folder === view.dockFolder ? saved : null;
}

export function worktreeTarget(view, repos) {
  const active = repos.find(r => r.root === view.root && !r.error);
  if (active && (view.page !== "/worktree" || active.files.length)) return active;
  return repos.find(r => !r.error && r.files.length) ?? active ?? repos.find(r => !r.error);
}

async function discover(folder, anchor) {
  const linked = anchor ? await worktreeRoots(anchor) : undefined;
  // The daemon already reads the current diff for a single checkout.
  if (linked?.length === 1 && linked[0] === anchor) return null;
  return workspaceRepos(folder, anchor, linked);
}

function applyCatalog(view, tree, repos, cx) {
  view.noRepo = false;
  if (repos === null) {
    view.workspace = null;
    if (view.root && view.root !== tree.anchor) return view.showRepo(tree.anchor, null, cx);
    if (!view.root) {
      const saved = savedReview(view);
      view.root = tree.anchor;
      view.page = saved?.root === view.root ? saved.page : "/worktree";
      view.base = saved?.root === view.root ? saved.base ?? view.page : view.page;
    }
  } else {
    view.workspace = tree;
    Object.assign(tree, { repos, rows: null, error: null });
    const choice = selectedWorktrees(tree);
    tree.selection = choice.key;
    const target = worktreeTarget(view, choice.repos);
    if (!target) {
      // Never leave the previous checkout's diff alive for a missing root.
      view.loadId++;
      view.loading = null;
      view.noRepo = !repos.length;
      view.page = view.root = null;
      view.forget();
      return;
    }
    if (target.root !== view.root) return view.showRepo(target.root, target.files[0]?.path, cx);
  }
  view.load(cx);
}

export function scanWorkspace(view, cx, initialRoot) {
  if (view.scan) { view.scan.again = true; return; }
  const scan = view.scan = { again: false };
  const tree = view.workspace ?? { repos: [], closed: new Set() };
  if (!view.root) view.workspace = tree;
  cx.notify();
  cx.spawn(async cx => {
    let repos, failure, anchor;
    try {
      // A folder can become a checkout (git init) or lose its .git directory.
      // Only the first read already has a fresh result from reviewRepo.
      anchor = initialRoot === undefined ? await repositoryRoot(view.dockFolder) : initialRoot;
      repos = await discover(view.dockFolder, anchor);
    } catch (error) {
      failure = String(error);
    }
    // A file pick may transfer this folder's scan to another checkout.
    // A different folder, hidden panel or evicted space invalidates it.
    const current = view.panel.bySpace.get(view.space);
    if (!current || current.evicted || current.scan !== scan) return;
    current.scan = null;
    if (!current.readable()) return current.deferRead();
    if (scan.again) return current.refresh(cx);
    if (failure) {
      current.workspace = tree;
      tree.error = failure;
    } else {
      if (tree.anchor !== anchor) {
        tree.selection = savedReview(current)?.selection;
        tree.anchor = anchor;
      }
      applyCatalog(current, tree, repos, cx);
    }
    cx.notify();
  });
}
