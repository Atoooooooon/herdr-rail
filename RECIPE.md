# Herdr Glass Rail

A complete dark Herdr workspace. A compact agent tree sits beside a framed terminal and a dock for questions, diffs and files.

![Herdr Glass Rail](preview.png)

## What you see

Graphite fills the window behind charcoal cards with 10 px gaps, 16 px corner radii and subtle light borders. The rail starts at 44 px. A 46 px brand row sits above colored space initials, an agent tree and a 97 px footer. The right column contains a 42 px tab strip, terminal panes and a 30 px status bar. The dock starts at 480 px and resizes from 280 to 900 px. Use 14 px MesloLGM Nerd Font Mono with 1.12 line height and the included terminal palette.

## How it behaves

Select a space by its initial. Hover an agent to read its name and click to focus. Double-click a parent to fold or unfold its children. Show stacked logos for folded children and preserve the fold state at either width. Parents have 16 px logos, children have 13 px logos in 17 px selection tiles with short tree connectors. Working, blocked and done use 3 px theme-colored dots on the left for parents and right for children. Idle is unmarked.

The palette opens Appearance with seven backgrounds, opacity levels and pane header and notification choices. Side panels remember their state per space. Cmd-Shift-A toggles Asks. Cmd-Shift-G toggles Review. A waiting question updates the badge. In Asks, select an option or type a reply and press Enter. The Review tree and diff follow the active local repository.

## Built from

Install layouts/herdr-glass-rail.json and its SVG, the matching JSON under themes, the scoped shortcuts and all ten glass-rail modules. The root row holds sidebar and work columns. Mount chrome at the top and again with footer enabled. Place spaces and agents inside sidebar-lists. The work column holds tabs, work-body and status. In work-body put an active pane beside the panel-body stack with shipped files, review and asks. The default header uses Herdr pane. The bg module controls wallpapers and can switch to the custom pane and toast modules.

Use layout.resize, space.select, pane.focus, layout.select, agents(), terminals() and shared state. Both Asks modules use matching state helpers. Git and hc supply local metadata and terminal input. Review talks to the local jin.review daemon. The optional classifier can run Claude or Codex. See NOTICE for Glass art, icons and inherited code.

## Watch out

Widths under 160 px activate compact navigation. Reserve macOS window control space. Keep panel IDs independent of plugin folder names. A working Codex process can have a queued question. Validate its title, address, turn, menu and highlighted choice before delivery. Stop on an unfamiliar prompt or existing draft. A concurrent terminal write can interfere. The Review CLI and font are separate dependencies.

## Done when

Run npm test and npm run check. Install in a clean Herdr home and verify repeated installation preserves unrelated shortcuts. Confirm the app reports no errors. Check the wallpaper, rail, child folding, pane headers, dock and status strip. Verify a free-text prompt and a menu in Asks. Confirm Review displays a local diff and a new question leaves the current panel selected.
