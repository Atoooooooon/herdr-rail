# Herdr Glass Rail

一套可以在另一台电脑恢复的 [Herdr](https://herdr.dev) 工作区主题。包含 Graphite 壁纸、半透明面板、终端配色、44 px 折叠侧栏、会话树、标签栏、状态栏、Asks、Review 和 Files。

![Herdr Glass Rail 工作区预览](preview.png)

预览基于实际窗口截图，项目、标签、代码和对话已替换为演示内容。

## Install with a Herdr agent

Copy this prompt into an agent running in Herdr.

```text
Read ~/.config/herdr-app/AGENTS.md, then add this layout from https://github.com/Atoooooooon/herdr-rail/tree/main
Use RECIPE.md and include the matching theme, layout SVG, all bundled mods and scoped shortcuts. Preserve existing layouts and key bindings. Check the Review CLI dependency before activation.
```

[Layout recipe](RECIPE.md) · [Herdr Community](https://herdr.dev/layouts/) · [Credits](NOTICE)

## 在新电脑恢复

1. 安装 Herdr 并启动一次，确认终端能运行 `herdr-app`、`hc` 和 `node`（20 或更新版本）。目前在 macOS 上验证。
2. 在 GitHub 点 **Code → Download ZIP**，解压后在包含本文件的目录打开终端。也可以直接使用 Git 克隆的工作目录。
3. 运行下面的命令。第一行安装 Review 所用的本地命令行工具，已装好可跳过。第二行复制主题、合并快捷键、检查十个模块并切换到新布局。

```sh
npm install --global jin.review@0.3.4-fork.6
node scripts/install.mjs --activate
```

仅安装文件、暂不切换窗口，可运行 `node scripts/install.mjs`。之后在 Herdr 选择 **herdr-glass-rail**。Review 需要 Herdr 进程能从 PATH 找到 Node 和 jin.review，在本地 Git 仓库中使用。Files 和基础终端组件由 Herdr 提供。

布局指定 **MesloLGM Nerd Font Mono**、14 px、行高 1.12。需要相同字形时安装 [Meslo Nerd Font](https://www.nerdfonts.com/font-downloads)，缺少字体时由系统回退。字体、显示缩放和窗口尺寸会影响实际显示。

## Schedule 定时任务

点击顶部时钟，新建任务并手动启用。需要 macOS、Python 3.11+ 和已登录的 Codex CLI，确保 Herdr 能通过 PATH 找到 python3 和 codex。保持本布局开启，每 30 秒按北京时间检查一次，最多补跑一小时内最近一次任务。迁移时请暂停其他客户端的同名任务。

每次运行使用独立的 codex exec 会话，允许联网和写入工作目录。请只使用可信指令，按需选择工作目录。指令和日志保存在 Herdr 配置目录的 data/schedule 下，可能包含工具输出和敏感内容。删除任务会保留历史日志。

## 常用操作

| 操作 | 效果 |
| --- | --- |
| 点击左上角侧栏按钮 | 在窄栏和展开宽度之间切换 |
| 双击带子会话的父图标 | 折叠或展开，堆叠图标代表已折叠 |
| 点击左下角调色板 | 切换背景、透明度、面板标题和通知样式 |
| ⌘⇧A | 打开或收起 Asks，点选答案或输入后回车 |
| ⌘⇧G | 打开或收起 Review |

终端标题栏和 Review 工具栏的双箭头可放大或还原工作区。单终端放大使用 Glass 标题栏，多终端分屏保留 Herdr 的标签页内缩放。切换标签页时自动还原工作区。

Review 默认跟随当前会话的终端目录。在 Git 仓库里只看当前工作树。在多仓库目录里，**Current workspace** 默认显示目录内的主工作树。如果目录里只有关联工作树，就显示这些本地工作树。左上角菜单支持按路径或分支搜索，也可选 **All worktrees** 查看其他任务。切换筛选不会切换终端目录或 Git 分支。

在 **Uncommitted** 下，已提交且没有剩余改动的仓库会在下次刷新后从 **Changes** 消失。Review 可见时每 15 秒自动刷新，也可以点击刷新按钮。工作树仍保留在 Git 中。

Asks 角标和待答列表覆盖所有工作区，当前工作区排在前面。其他工作区的卡片会标明来源和终端编号。All history 只切换历史记录的范围。切换工作区时恢复各自的侧面板。打开 Asks 后，Codex 排队问题可以自动展开。多题时卡片显示终端当前题号和选项，逐题作答。发送前会核对题号、题干及选项，画面不完整时暂停作答。发送期间请避免同时操作同一终端，hc 的自动通知也可能进入打开的输入框。未识别的格式请在终端处理。

## 文件与权限

- 安装器只写入 Herdr 配置目录下的主题、布局、对应模块和快捷键。默认目录为 `~/.config/herdr-app`。首次合并前备份已有的 `keys.json`。若同名文件内容不同或快捷键冲突，停止并显示冲突位置。使用标准 JSON 格式的键位文件。
- 主题使用独立的 `glass-rail-*` 模块。旧布局保留。卸载时先切回旧布局，再删除本主题的布局 JSON、SVG、同名主题 JSON、对应模块和 `keys.json` 中本仓库声明的两组键位。背景目录由其他布局共享。
- 此快照不包含个人会话、项目路径、登录信息、模型密钥和窗口历史。外观面板将后续修改保存在本机布局 JSON 中。若要带走修改，另存修改后的布局和自己选择的壁纸。
- 侧栏用 Git 和 hc 读取工作区元数据。外观面板读取 backgrounds 目录，首次打开时可复制预设。Review 通过本机 jin.review 服务读取 Git 差异，使用分析功能前检查自己的模型设置。
- Asks 通过 hc 读取终端并发送你的回复。默认关闭模型分类和尾问检测。已有的 `asks.json` 优先，启用分类后可能调用 Claude 或 Codex。普通回答可记录在本机 decisions 目录，在 `asks.json` 设置 `"log": ""` 可关闭。

## Maintenance

Run `npm test` and `npm run check`. The restore test uses a temporary Herdr home. To inspect an installation in isolation, set `HERDR_APP_HOME` to an existing test directory containing a `mods` folder and omit `--activate`.

See [RECIPE.md](RECIPE.md) for the layout, [NOTICE](NOTICE) for credits and the bundled licenses for redistribution terms.
