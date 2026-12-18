# Herdr Rail

A compact sidebar for [Herdr](https://herdr.dev). Keep your agents visible in a 44 px rail and double-click a parent to fold its children. The optional Asks panel brings Codex follow-up choices and custom answers into the workspace.

![Herdr Rail](preview.png)

## Install

Ask your Herdr agent to read `~/.config/herdr-app/AGENTS.md` and add https://github.com/Atoooooooon/herdr-rail. Specify one layout.

| Layout | Modules to install from mods/ |
| --- | --- |
| herdr-rail | rail-agents, rail-spaces, rail-chrome |
| herdr-rail-asks | All five modules including rail-tabs and rail-asks |

For a manual install, copy the chosen JSON into your Herdr home’s `layouts/` and the named folders into `mods/`. Check for name conflicts first. Merge the optional shortcut in `keys.json` into your own key map. Run `herdr-app check mods/<name>` from the Herdr home for each installed module, then run `herdr-app do layout.switch --name herdr-rail-asks` or choose the base layout. Use the layout switcher to go back. Remove only the files and shortcut you added.

The portable layouts use Atom One Dark, a gradient and translucent panels. If you already use Glass with an Asks-enabled tab bar, keep a copy of its layout and replace just the spaces, agents and Asks panel modules. Keep the existing node IDs. Queued replies also need the title detection in rail-tabs/engine.js. Recheck custom modules after Herdr updates.

## Permissions and limitations

The sidebar reads Git metadata, watches working folders, queries hc machines and groups spaces by checkout. The optional panel is based on [herdr-agent-ask](https://github.com/sachin-philip/herdr-agent-ask). Its tab bar reads terminal output and may run Claude or Codex to classify prose even when the panel is closed. This can send text to a configured model provider. Standard answers can be logged under `~/.config/herdr-app/decisions/`. To disable classification and answer logging, merge `{"classify":"off","log":""}` into `~/.config/herdr-app/asks.json`.

With Asks visible, a single queued Codex menu can open automatically. Select a button or choose **Other answer** and press Enter. The queue parser runs locally. It checks the terminal address, turn, working status, title, question and options before sending keys or a paste through hc. Avoid typing in that terminal while answering. Other terminal input, including automated hc exit notes, can also reach the open queue. Delivery is not atomic and hc can delay input. Check the terminal for unrecognized menus, clipped questions, multiple prompts or unconfirmed submissions.

## Maintenance

Run `npm test` with a recent Node.js and `npm run check` with Herdr installed. No npm dependencies are needed. See [RECIPE.md](RECIPE.md) for smoke checks and [NOTICE](NOTICE) for attribution.

## 中文

默认窄栏宽 44px，双击父会话可折叠子会话。基础版用 herdr-rail，带直接回复功能的版本用 herdr-rail-asks。安装时合并快捷键，保留原配置。Asks 继承了上游的模型分类和本地记录功能，可按上文关闭。排队问题在本地解析，发送期间请避免同时操作对应终端。
