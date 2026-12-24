import { View, div, svg } from "gpui-kit";
import { h_flex, v_flex, Input, InputState, Textarea, TextareaState } from "gpui-base";
import { checking, exec, appHome, props, theme, closeOverlay } from "herdr";

/** @typedef {import("gpui-kit").Context} Cx */
/** @typedef {{id:string,name:string,time:string,days:number[],cwd:string,prompt:string,enabled:boolean,next:string,last?:string,status?:string,pid?:number,log?:string,skipped?:string}} Task */
const colors = () => /** @type {Record<string, import("gpui-kit").Color>} */ (theme());
const week = [..."一二三四五六日"];
/** @param {number[]} days */
function repeat(days) {
  if (days.length === 7) return "每天";
  if (days.join() === "0,1,2,3,4") return "周一至周五";
  return "每周" + days.map(i => week[i]).join("、");
}
/** @param {string} id @param {string} title @param {(cx:Cx)=>void} action */
function button(id, title, action, active = false) {
  const t = colors();
  return h_flex().id(id).px(10).h(28).rounded(7).text_size(12).items_center().cursor_pointer()
    .when(active, el => el.bg(t.selected).border_1().border_color(t.border))
    .text_color(active ? t.foreground : t.muted)
    .hover(s => s.bg(active ? t.raised : t.hover).text_color(t.foreground)).on_click((_, cx) => action(cx)).child(title);
}
const row = () => h_flex().items_center().gap(8);
const spacer = () => div().flex_1();
/** @param {string} text */
const hint = text => div().text_size(12).text_color(colors().muted).child(text);

export default class Schedule extends View {
  /** @param {unknown} _ @param {Cx} cx */
  init(_, cx) {
    /** @type {Task[]} */
    this.tasks = [];
    this.name = InputState.new();
    this.time = InputState.new();
    this.cwd = InputState.new();
    this.prompt = TextareaState.new({rows: 6});
    if (checking()) { this.edit(cx); return; }
    /** @param {Cx} cx */
    const refresh = cx => {
      if (!this.editing && !this.busy) this.request(cx, "list");
    };
    refresh(cx);
    cx.timer.every(10000, refresh);
  }

  /** @param {Cx} cx @param {string} action */
  request(cx, action, payload = {}) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async cx => {
      try {
        const r = await exec("python3",
          [appHome() + "/mods/glass-rail-schedule/scheduler.py", action, JSON.stringify(payload)]);
        if (r.code !== 0) throw Error(r.stderr.trim().split("\n").pop() || "调度器启动失败");
        this.tasks = JSON.parse(r.stdout);
        if (action === "save") this.editing = null;
        this.error = "";
      } catch (e) {
        this.error = String(e);
      } finally {
        this.busy = false;
        cx.notify();
      }
    });
  }

  /** @param {Cx} cx @param {Partial<Task>} task */
  edit(cx, task = {}) {
    this.editing = task;
    this.confirm = "";
    this.error = "";
    /** @type {number[]} */
    this.days = task.days?.slice() ?? [0,1,2,3,4];
    this.name.set_value(task.name ?? "");
    this.time.set_value(task.time ?? "09:00");
    this.cwd.set_value(task.cwd ?? "~");
    this.prompt.set_value(task.prompt ?? "");
    cx.notify();
  }

  editor() {
    const t = colors();
    /** @param {InputState | TextareaState} state */
    const field = state => {
      const multi = "set_rows" in state;
      return (multi ? Textarea.new(state) : Input.new(state))
      .h(multi ? 146 : 34).w_full().rounded(8).bg(t.raised).border_1().border_color(t.border)
        .px(10).text_color(t.foreground);
    };
    /** @param {Cx} cx */
    const save = cx => this.request(cx, "save", {
      id:this.editing.id, name:this.name.value(), time:this.time.value().trim(),
      days:this.days, cwd:this.cwd.value(), prompt:this.prompt.value()
    });
    return v_flex().flex_none().gap(10)
      .child(hint("任务名称")).child(field(this.name))
      .child(row().p(3).gap(3).rounded(9).bg(t.raised).border_1().border_color(t.border).children(week.map((d,i) => button("day"+i, d, cx => {
        this.days = this.days.includes(i) ? this.days.filter(n => n !== i) : [...this.days, i].sort();
        cx.notify();
      }, this.days.includes(i)).flex_1().justify_center())))
      .child(row().child(v_flex().w(132).gap(6).child(hint("北京时间  HH:MM")).child(field(this.time)))
        .child(v_flex().flex_1().gap(6).child(hint("工作目录")).child(field(this.cwd))))
      .child(hint("Codex 指令")).child(field(this.prompt))
      .child(row().child(hint(this.editing.enabled ? "保存后按新时间运行" : "保存后需手动启用"))
        .child(spacer()).child(button("cancel","取消",cx => {this.editing=null;this.error="";cx.notify();}))
        .child(button("save","保存",save,true)));
  }

  /** @param {Task} task */
  card(task) {
    const t = colors(), id = task.id;
    /** @type {typeof button} */
    const act = (key, title, fn, primary) => button(key+id, title, fn, primary);
    /** @param {string} action @param {string} title */
    const confirm = (action, title) => act(action, this.confirm === action+id ? "确认"+title : title, cx => {
      if (this.confirm === action+id) {
        this.confirm = "";
        this.request(cx, action, {id});
      } else this.confirm = action+id;
      cx.notify();
    });
    const next = task.enabled ? "下次  "+task.next.slice(5,16).replace("T","  ") : "已暂停";
    return v_flex().flex_none().px(14).py(12).gap(9).rounded(10).bg(t.raised).border_1().border_color(t.border)
      .child(row().child(div().size(7).rounded(4).bg(task.enabled?t.done:t.dim))
        .child(div().truncate().text_size(14).font_semibold().child(task.name))
        .child(spacer()).child(hint(next)))
      .child(row().child(div().text_size(18).font_semibold().child(task.time))
        .child(hint(repeat(task.days))).child(spacer())
        .child(hint(task.last ? task.last+"  "+task.status : "尚未运行")))
      .when(!!task.skipped, el => el.child(hint("上次跳过  "+task.skipped+"（超时或正在运行）")))
      .child(row().gap(4).pt(6).border_t(1).border_color(t.border).child(act("toggle",task.enabled?"暂停":"启用",cx => this.request(cx,"toggle",{id}),!task.enabled))
        .child(act("edit","编辑",cx => this.edit(cx,task)))
        .when(!task.pid, el => el.child(confirm("run","运行")))
        .when(!!task.log, el => el.child(act("log","日志",cx => cx.spawn(async cx => {
          try {
            const r = await exec("open",["-t",task.log]);
            if (r.code) throw Error(r.stderr);
          } catch (e) {this.error=String(e);cx.notify();}
        }))))
        .child(spacer()).when(!task.pid,el => el.child(confirm("delete","删除"))));
  }

  render() {
    const t = colors();
    return v_flex().w_full().p(18).gap(14).bg(t.popover).text_color(t.foreground).text_size(13)
      .child(row().child(svg("mods/glass-rail-chrome/clock.svg").size(16).text_color(t.muted))
        .child(div().font_semibold().text_size(15).child(this.editing ? (this.editing.id ? "编辑定时任务" : "新建定时任务") : "定时任务"))
        .child(spacer()).when(!this.editing, el=>el.child(button("new","＋ 新建",cx=>this.edit(cx),true)))
        .child(row().id("close").size(26).rounded(6).justify_center().text_color(t.muted).cursor_pointer()
          .hover(s=>s.bg(t.hover).text_color(t.foreground)).on_click(()=>closeOverlay(props().overlay))
          .child(svg("mods/glass-rail-chrome/x.svg").size(15))))
      .when(!!this.error, el => el.child(div().text_color(t.blocked).child(this.error)))
      .child(this.editing ? this.editor() : v_flex().id("tasks").max_h(408)
        .overflow_y_scroll().gap(10)
        .children(this.tasks.length ? this.tasks.map(task=>this.card(task)) :
          [hint(this.busy ? "正在读取任务…" : "还没有任务，点击右上角新建。")]))
      .child(div().text_size(11.5).text_color(t.dim).child("北京时间   ·   保持当前布局开启   ·   1 小时内补跑   ·   归档结果见日志"));
  }
}
