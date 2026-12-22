// The space panel's navigation column, one for the Files and Review pages, sized as T3's FileExplorerPane.
// Each page keeps its width (`nav.width`) and whether its column is open (`nav.open`) in its own localStorage.
import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { settings } from "herdr";
import { ghostButton } from "./button.js";
import { alpha } from "./color.js";
import { dragGone, pointerMoved, POINTER_WATCH } from "./tip.js";

const NAV = 256, NAV_MIN = 160, NAV_MAX = 560, CONTENT_MIN = 256;
export const NAV_NARROW = 640;

/** How wide the column may be in a page `body` wide: [least, most]. */
export const navRange = (body) => [NAV_MIN, Math.max(NAV_MIN, Math.min(NAV_MAX, body - CONTENT_MIN))];
/** The column's width in a page `body` wide: that page's own, kept within navRange. */
export function navWidth(body, kept = localStorage.getItem("nav.width")) {
  return navSize(body, false, kept).size;
}

export const navStacked = () => localStorage.getItem("nav.position") === "top";
export const setNavStacked = stacked => localStorage.setItem("nav.position", stacked ? "top" : "right");

// Open until closed on this page; under NAV_NARROW a file pick collapses `narrow` without overwriting the wide preference.
export const navOpen = () => localStorage.getItem("nav.open") !== "false";
export const setNavOpen = (open) => localStorage.setItem("nav.open", String(open));
export const navShown = (body, open, narrow) => body < NAV_NARROW && narrow !== undefined ? narrow : open;

/** Follow the first width at once, then keep it until the room has held its latest width a while.
 * Each page owns `hold`; `after(ms, f)` schedules `f(cx)` without retaining a render's context. */
export function holdWidth(hold, width, after) {
  if (hold.at == null) { hold.at = width; return; }
  hold.want = width;
  const run = hold.run = (hold.run ?? 0) + 1;
  after(300, (cx) => { if (run === hold.run && hold.at !== hold.want) { hold.at = hold.want; cx.notify(); } });
}

// The edge being dragged on this page; each mod has its own copy.
let drag = null;

/**
 * The tree's head, the navigation column's and generic Files' (docs/internals/specs/files.md#tree-header): the page headers'
 * height, not T3's 36, so its centre lines up with the pane header's and with Review's file header beside it.
 * @param {string} id @param {any} head
 */
export const treeHead = (id, head) => h_flex().id(id).h(32).mb(8).flex_none().px(12).gap(8).items_center().child(head);

// The workspace can put the tree above the diff. Its height and the side
// layout's column width have independent preferences and one drag lifecycle.
export function navSize(body, stacked, saved) {
  const [least, most] = stacked ? [Math.min(96, body / 2), Math.max(body / 2, body - 160)] : navRange(body);
  const size = Math.max(least, Math.min(most, Number(saved) || (stacked ? body * 0.4 : NAV)));
  return { least, most, size };
}

export function withNav(t, id, body, { content, head, list, open, handle, stacked = false }) {
  if (!open) return div().id(`${id}-solo`).size_full().min_w(0).bg(t.background).child(content);
  const key = stacked ? "nav.height" : "nav.width", axis = stacked ? "y" : "x";
  const { least, most, size } = navSize(body, stacked, localStorage.getItem(key));
  const mine = drag?.id === id && drag.key === key;
  const extent = mine ? Math.max(least, Math.min(most, drag.size)) : size;
  const end = cx => {
    if (drag?.id !== id) return;
    drag.watch.cancel();
    if (drag.size !== drag.from) localStorage.setItem(drag.key, String(Math.round(drag.size)));
    drag = null;
    cx.notify();
  };
  const cursor = el => stacked ? el.cursor_row_resize() : el.cursor_col_resize();
  // The virtual list needs a definite cross-axis size to measure its viewport.
  const main = div().id(`${id}-main`).flex_1().min_w(0).min_h(0)
    .map(el => stacked ? el.w_full() : el.h_full()).bg(t.background).child(content);
  const nav = v_flex().id(`${id}-nav`).relative().flex_none()
    .map(el => stacked ? el.h(extent).w_full().pb(1) : el.w(extent).h_full().pl(1))
    .child(treeHead(`${id}-nav-head`, head))
    .child(div().flex_1().min_h(0).child(list))
    .child(div().id(`${id}-nav-rule`).absolute().bg(t.border).opacity(0.6)
      .map(el => stacked ? el.bottom(0).left(0).right(0).h(1) : el.left(0).top(0).bottom(0).w(1)))
    .child(div().id(`${id}-nav-edge`).absolute().map(cursor)
      .map(el => stacked ? el.left(0).right(0).bottom(-3).h(6) : el.top(0).bottom(0).left(-3).w(6))
      .hover(style => style.bg(alpha(t.accent, "40")))
      .when(Boolean(handle), el => el.track_focus(handle).tab_index(0).accessibility_label("Resize the file tree")
        .when(handle?.is_focused(), el => el.bg(alpha(t.accent, "40")))
        .on_key_down((e, cx) => {
          const next = e.key === "home" ? least : e.key === "end" ? most : e.key === (stacked ? "down" : "left") ? size + 16 : e.key === (stacked ? "up" : "right") ? size - 16 : null;
          if (next === null) return;
          localStorage.setItem(key, String(Math.min(most, Math.max(least, next))));
          cx.stop_propagation(); cx.notify();
        }))
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        const d = drag = { id, key, at: e.position[axis], from: extent, size: extent, box: null };
        d.watch = cx.timer.every(POINTER_WATCH, cx => {
          if (drag !== d) d.watch.cancel(); else if (dragGone(d.box)) end(cx);
        });
        cx.notify();
      }));
  return (stacked ? v_flex() : h_flex()).id(`${id}-split`).size_full().min_w(0).min_h(0)
    .when(mine, cursor)
    .on_mouse_move((e, cx) => {
      if (drag?.id !== id || drag.key !== key) return;
      pointerMoved(e.position); drag.box = e.bounds;
      const delta = (e.position[axis] - drag.at) / (Number(settings()?.zoom) || 1);
      drag.size = Math.max(least, Math.min(most, drag.from + (stacked ? delta : -delta)));
      cx.notify();
    })
    .on_mouse_up("left", (_e, cx) => end(cx))
    .on_hover((on, cx) => { if (!on) end(cx); })
    .children(stacked ? [nav, main] : [main, nav]);
}

/** The toolbar's switch for the column, last at its right. */
/** @param {any} view @param {any} t @param {string} mod @param {string} id @param {boolean} open @param {any} toggle @param {boolean} [disabled] */
export function navToggle(view, t, mod, id, open, toggle, disabled = false) {
  return ghostButton(view, t, id, { icon: `${mod}/icons/folder-tree.svg`, label: open ? "Hide the file tree" : "Show the file tree", act: toggle, on: open, disabled, size: "sm", iconSize: 14, surface: "chrome" });
}

/** The head's Collapse all / Expand all: `folded` says which it does now. */
/** @param {any} view @param {any} t @param {string} mod @param {string} id @param {boolean} folded @param {any} press */
export function foldAllButton(view, t, mod, id, folded, press) {
  return ghostButton(view, t, id, { icon: `${mod}/icons/${folded ? "chevrons-up-down" : "chevrons-down-up"}.svg`, label: folded ? "Expand all" : "Collapse all", act: press, surface: "chrome" });
}
