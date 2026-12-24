# Herdr Glass Rail

A dark glass workspace with a 44 px sidebar for nested agents. Keep terminals in view while answering a Codex question, reviewing a diff or browsing files in the right dock.

![Herdr Glass Rail](preview.png)

## What you see

Graphite fills the window edge to edge. Leave 10 px around the cards and between them. Give the sidebar, tab strip and dock a #15171dc2 fill, a 1 px #ffffff1f border and 16 px corners. Use #d2d4d8 for text, #81a2be for accents and #ffffff24 for the selected row.

- The left column starts at 44 px. Below the window controls, place a sidebar toggle, colored space initials, a divider, the agent tree and a 97 px footer for settings, appearance and machine management. Center each space in a 32 × 26 px cell. Expanded rows show names and Git context.
- The 42 px tab strip has 26 px tab buttons, a new-tab button and Asks, Review and Files controls. Keep the controls visible while the tabs scroll.
- Each terminal has a 30 px header, 16 px rounded corners and a #21252bf0 frame. Use 14 px MesloLGM Nerd Font Mono at weight 400 and 1.12 line height with 14 px horizontal and 16 px vertical padding. Make the terminal background transparent so the frame supplies its color.
- The right dock starts at 480 px. Show one page at a time. Asks displays question cards, Review pairs a file tree with a diff, and Files browses the workspace.
- The 30 px status strip has 12 px corners. Show machine, branch when available, agent count and blocked count on the left. Put the command palette shortcut on the right.

## How it behaves

Click a space initial to switch spaces. Hover an agent to see its label and click to focus its terminal. Double-click a parent to fold or unfold its children. A folded parent shows three overlapping logos. Preserve the fold state when changing sidebar width.

Center a 16 px parent logo in a 32 × 26 px cell. Indent children 4 px, connect them with short tree lines and give each 13 px child logo a 17 px selection tile. Use 3 px status dots on the left for parents and right for children. Working uses the working color, blocked the attention color, done green (#8cc27d) and idle no dot. Hover and selection highlight the row or child tile.

The palette button opens Appearance. Offer Graphite, Aurora, Forest, Ocean, Rose, Violet and Sunset. Changing the background or one of five opacity levels applies immediately. The component switch changes pane headers and notifications while preserving compact navigation.

Cmd-Shift-A toggles Asks and Cmd-Shift-G toggles Review. Remember the open page separately for each space. A new question updates the badge without taking over Review. In Asks, select an option or enter text and press Enter. Show the editor immediately on a text-only question. Review follows the active local Git repository.

## Built from

Use the repository root as one Herdr layout folder. Copy `layouts/herdr-glass-rail.json`, its sibling SVG, `themes/herdr-glass-rail.json` and all directories under `mods/`. Merge the two scoped sections in `keys.json`. The root preview for the gallery is `preview.png`. The SVG is the in-app picker icon.

| Region | Blocks and responsibilities |
| --- | --- |
| Root row | Place the sidebar and work columns side by side. Use the bundled Graphite JPEG at cover scale and the matching 16-color terminal palette. |
| Sidebar | Mount `glass-rail-chrome` in brand and again with `footer` true. Stack `glass-rail-spaces` and `glass-rail-agents` in sidebar-lists. Use spaces(), agents(), terminals(), space.select, pane.focus and layout.resize. |
| Work column | Put `glass-rail-tabs` in tab-strip, then work-body and `glass-rail-status`. Tabs owns the Asks engine and uses layout.select, layout.show and layout.hide. |
| Work body | Place the active tab with the glass-rail-pane header beside panel. Leave the panel width uncapped so Review can fill the workspace. Its panel-body stack has files, review and asks slots using shipped files, `glass-rail-review` and `glass-rail-asks`. Keep those slot IDs when naming the modules. |
| Appearance | Open `glass-rail-bg` from the footer. Read the active layout, update the chosen image or alpha values and write it back with a conflict check. Use `glass-rail-pane` for single-terminal maximize and leave `glass-rail-toast` optional. |

Git and hc supply workspace metadata. The Asks engine and panel share question state. Use hc to read Codex screens and deliver answers. The optional Claude or Codex classifier is off by default. Review talks to the local jin.review daemon. The appearance panel uses the backgrounds folder and bundled presets. See NOTICE for art and code credits.

## Watch out

- The sidebar ranges from 44 to 480 px. Enter compact mode below 160 px and restore the previous expanded width or 268 px. Reserve 114 px for the collapsed brand on windowed macOS and 76 px otherwise. Open glass-rail-schedule from the brand clock. The dock ranges from 280 to 900 px.
- A working Codex process can have a queued question. Check its terminal, title, turn, question and options again before delivery. After each arrow key, verify the highlight. Leave drafts and unfamiliar menus for Open terminal. Other terminal input can interfere.
- Install the separate jin.review CLI for local diffs. The font falls back if unavailable. Keep existing personal shortcuts and backgrounds. Never copy session files into a public layout.

## Done when

1. Install into a clean Herdr home. Repeat the install and confirm zero new files and unchanged unrelated shortcuts. Run npm test and npm run check.
2. Switch to herdr-glass-rail and confirm Herdr reports no errors. Check the Graphite wallpaper, narrow rail, terminal frames and status strip.
3. Fold a parent, expand the sidebar and confirm the same children remain folded. Change opacity and confirm the rail stays compact.
4. Open Review on a local Git diff. A waiting question must update the badge without replacing the diff. Open Asks and verify both a choice menu and a text-only prompt.
