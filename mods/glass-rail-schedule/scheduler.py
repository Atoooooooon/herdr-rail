"""Local Herdr clock. All state transitions are serialized, including manual runs."""

import fcntl
import json
import os
import shutil
import subprocess
import sys
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2] / "data" / "schedule"
TZ = ZoneInfo("Asia/Shanghai")


def now():
    return datetime.now(TZ)


def next_time(task, after):
    try:
        parsed = datetime.strptime(task["time"], "%H:%M")
    except ValueError as error:
        raise ValueError("请按 HH:MM 填写时间，例如 09:00") from error
    hour, minute = parsed.hour, parsed.minute
    start = after.replace(hour=hour, minute=minute, second=0, microsecond=0)
    for delta in range(8):
        slot = start + timedelta(days=delta)
        if slot > after and slot.weekday() in task["days"]:
            return slot
    raise ValueError("至少选择一天")


def save(tasks):
    tmp = ROOT / "tasks.tmp"
    tmp.write_text(json.dumps(tasks, ensure_ascii=False, indent=2))
    tmp.replace(ROOT / "tasks.json")


def launch(task, stamp):
    folder = ROOT / task["id"]
    folder.mkdir(exist_ok=True)
    log = folder / stamp.strftime("%Y%m%d-%H%M%S-%f.log")
    task.update(log=str(log), last=stamp.strftime("%m-%d %H:%M"), status="运行中")
    with log.open("x") as output:
        worker = subprocess.Popen(
            [sys.executable, __file__, "worker", task["id"]],
            stdin=subprocess.DEVNULL,
            stdout=output,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    task["pid"] = worker.pid


def execute(task):
    env = os.environ.copy()
    home = Path.home()
    env["PATH"] = os.pathsep.join(
        [
            str(home / ".local/bin"),
            str(home / ".local/share/fnm/aliases/default/bin"),
            env["PATH"],
        ]
    )
    codex = shutil.which("codex", path=env["PATH"])
    if not codex:
        raise FileNotFoundError("PATH 中没有 Codex CLI")
    args = [
        codex,
        "exec",
        "--ephemeral",
        "--skip-git-repo-check",
        "--sandbox",
        "workspace-write",
        "-c",
        "sandbox_workspace_write.network_access=true",
    ]
    if task.get("model"):
        args.extend(["-m", task["model"]])
    result = subprocess.run(
        [*args, "-"],
        cwd=Path(task["cwd"]).expanduser(),
        input=task["prompt"],
        text=True,
        env=env,
        timeout=3600,
        check=False,
    )
    return "已结束" if result.returncode == 0 else f"失败 ({result.returncode})"


def update(action, data):
    ROOT.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (ROOT / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        path = ROOT / "tasks.json"
        tasks = json.loads(path.read_text()) if path.exists() else {}
        before = json.dumps(tasks)
        stamp = now()
        for item in tasks.values():
            if "pid" in item:
                try:
                    os.kill(item["pid"], 0)
                except ProcessLookupError:
                    item.pop("pid")
                    item["status"] = "已中断"
        key = data.get("id") or uuid.uuid4().hex
        if action == "tick":
            for item in tasks.values():
                if not item["enabled"]:
                    continue
                due = datetime.fromisoformat(item["next"])
                if due <= stamp:
                    item["next"] = next_time(item, stamp).isoformat()
                    # A long sleep may span several slots. Only the latest can be eligible.
                    latest = stamp.replace(
                        hour=due.hour, minute=due.minute, second=0, microsecond=0
                    )
                    while latest > stamp or latest.weekday() not in item["days"]:
                        latest -= timedelta(days=1)
                    if stamp - latest <= timedelta(hours=1) and "pid" not in item:
                        launch(item, stamp)
                    else:
                        item["skipped"] = latest.strftime("%m-%d %H:%M")
        elif action == "worker":
            item = tasks[key]
            if item.get("pid") != os.getpid():
                raise RuntimeError("任务状态已改变")
            return item
        elif action == "finish":
            item = tasks[key]
            if item.get("pid") == os.getpid():
                item.pop("pid")
                item["status"] = data["status"]
        elif action != "list":
            item = tasks[key] if data.get("id") else {"id": key, "enabled": False}
            if action == "toggle":
                item["enabled"] = not item["enabled"]
            elif action == "save":
                if not data["name"].strip() or not data["prompt"].strip():
                    raise ValueError("请填写名称和指令")
                cwd = Path(data["cwd"] or "~").expanduser()
                if not cwd.is_absolute() or not cwd.is_dir():
                    raise ValueError("请输入有效的绝对目录或 ~/ 路径")
                item.update(
                    name=data["name"].strip(),
                    prompt=data["prompt"],
                    time=data["time"],
                    days=data["days"],
                    cwd=data["cwd"] or "~",
                )
                tasks[key] = item
            elif action == "run":
                if "pid" in item:
                    raise ValueError("该任务正在运行")
                launch(item, stamp)
            elif action == "delete":
                if "pid" in item:
                    raise ValueError("运行期间不能删除")
                del tasks[key]
            else:
                raise ValueError("未知操作")
            if action in ("save", "toggle"):
                slot = next_time(item, stamp)
                item.update(next=slot.isoformat(), time=slot.strftime("%H:%M"))
        if before != json.dumps(tasks):
            save(tasks)
        return list(tasks.values())


if __name__ == "__main__":
    os.umask(0o077)
    action = sys.argv[1]
    if action == "worker":
        info = {"id": sys.argv[2], "status": "失败"}
        task = update(action, info)
        try:
            info["status"] = execute(task)
        finally:
            update("finish", info)
    else:
        print(json.dumps(update(action, json.loads(sys.argv[2])), ensure_ascii=False))
