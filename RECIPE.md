# Herdr Rail

A slim sidebar for spaces and nested agents, with optional inline answers beside the terminal.

![Herdr Rail](preview.png)

## What you see

A dark gradient surrounds translucent graphite cards with 10 px gaps and 16 px corners. The left column starts at 44 px. Space initials sit above the agent tree. Parent logos are 16 px and indented children are 13 px with a 17 px selection tile. The work column has a 42 px tab strip, framed terminals, an optional right panel and a 30 px status row. Text follows Herdr’s UI font and Atom One Dark colors.

## How it behaves

Click an initial to switch spaces and a logo to focus a terminal. Hover for a label. Double-click a parent to hide or show its children. Three stacked logos mark a folded group. Preserve the fold state when changing width. Use 3 px theme-colored dots for working, blocked and done on the parent’s left and child’s right. Idle has no dot. The expanded view restores names and grouping. In the optional variant open Asks from the tab strip or Cmd-Shift-A. Pick an option or submit custom text with Enter.

## Built from

Use a root row with sidebar and work columns. Put rail-chrome above the lists and below them with footer set to true. Mount rail-spaces and rail-agents in sidebar-lists. Use tabs or rail-tabs, a work-body row with active pane and panel-body stack, then workspace-status. Use shipped pane, files and changes modules. The optional stack also includes rail-asks. Keep the asks node ID. Use layout.resize, space.select, pane.focus, agents(), terminals(), shared state and the existing program icons. Git and hc supply space metadata. The optional engine reads hc output, can invoke Claude or Codex for prose and can log decisions locally.

## Watch out

Width below 160 px activates the rail. Allow space for macOS window controls. Keep one Asks engine active. Codex can remain working with an Action Required title. Read a complete queued menu locally, check the highlighted option after each move and stop on changes. A paste goes to the live terminal. Concurrent terminal input can interfere. Leave unfamiliar screens to Open terminal.

## Done when

Check each module with herdr-app check, switch to each layout and inspect herdr-app status. Confirm idle and active logos, child indentation, double-click folding and width changes. Run npm test. In the optional layout verify a real queued question appears with buttons, submit one answer and confirm the queue clears. Check a changed question never gets the earlier selection.
