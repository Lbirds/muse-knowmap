#!/usr/bin/env python3
"""Build muse-knowmap as one self-contained HTML file.

Default build uses the fictional demo snapshot:
    python3 build.py

Build with your own snapshot JSON (format: docs/api.md):
    python3 build.py --data path/to/snapshot.json --out dist/index.html

Build from a private Muse export directory containing
chats.json + turns.jsonl + bodies.jsonl (never commit that directory):
    python3 build.py --from-export path/to/export --out dist/index.html
"""
import argparse
import json
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE = Path(__file__).resolve().parent
SRC = BASE / "src"
VERSION = "0.5.0"
SHA = timezone(timedelta(hours=8))

JS_ORDER = [
    "config.js",
    "api/provider.js",
    "store.js",
    "prompt.js",
    "projection/project.js",
    "providers/snapshot.js",
    "canvas/markdown.js",
    "canvas/viewport.js",
    "canvas/layout.js",
    "canvas/cards.js",
    "canvas/branches.js",
    "canvas/workspace.js",
    "canvas/app.js",
]

WORKSPACES = [
    ("pinned", "📌 置顶"),
    ("news", "📰 日报"),
    ("plugin", "🧩 插件窗口"),
    ("chat", "💬 对话"),
]


def check_js():
    for rel in JS_ORDER:
        try:
            r = subprocess.run(
                ["node", "--check", str(SRC / rel)], capture_output=True, text=True
            )
        except FileNotFoundError:
            sys.exit("Node.js not found: install Node.js >= 18 (build-time JS check only)")
        if r.returncode != 0:
            print(f"JS syntax error: {rel}\n{r.stderr}", file=sys.stderr)
            sys.exit(1)
    print(f"  JS syntax OK ({len(JS_ORDER)} modules)")


def validate_snapshot(snapshot):
    if not isinstance(snapshot, dict) or not isinstance(
        snapshot.get("workspaces"), list
    ):
        sys.exit("snapshot must be a JSON object with a 'workspaces' array")
    for ws in snapshot["workspaces"]:
        if not isinstance(ws, dict) or not isinstance(ws.get("threads"), list):
            sys.exit(f"workspace {ws.get('id')!r} is missing a 'threads' array")
        for th in ws["threads"]:
            if not isinstance(th, dict) or not th.get("id"):
                sys.exit(f"thread in workspace {ws.get('id')!r} is missing an 'id'")
            if not isinstance(th.get("messages"), list):
                sys.exit(f"thread {th['id']!r} is missing a 'messages' array")
            for m in th["messages"]:
                if not isinstance(m, dict) or m.get("role") not in ("user", "assistant"):
                    sys.exit(f"message in thread {th['id']!r} has role not in user/assistant")
                if not isinstance(m.get("text"), str):
                    sys.exit(f"message in thread {th['id']!r} is missing text")
    return snapshot


def fmt_ts(ts):
    try:
        dt = datetime.fromisoformat(ts).astimezone(SHA)
        return dt.strftime("%m-%d %H:%M"), int(dt.timestamp())
    except Exception:
        return (ts[:16] if ts else ""), 0


def lane_of(ch):
    title = ch.get("title") or ""
    if ch.get("pinned"):
        return "pinned"
    if "日报" in title:
        return "news"
    if title.startswith("插件·"):
        return "plugin"
    return "chat"


def snapshot_from_export(export_dir):
    chats = json.loads((export_dir / "chats.json").read_text(encoding="utf-8"))
    turns = []
    with open(export_dir / "turns.jsonl", encoding="utf-8") as f:
        for line in f:
            if line.strip():
                t = json.loads(line)
                if t.get("cid"):
                    turns.append(t)
    bodies = {}
    bodies_path = export_dir / "bodies.jsonl"
    if bodies_path.exists():
        with open(bodies_path, encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    b = json.loads(line)
                    bodies[b["mid"]] = b.get("body") or ""

    by_chat = {}
    for t in turns:
        by_chat.setdefault(t["cid"], []).append(t)
    for ts in by_chat.values():
        ts.sort(key=lambda t: t["seq"])

    meta = {ch["cid"]: ch for ch in chats}
    all_cids = list(dict.fromkeys(list(meta) + list(by_chat)))
    mid_to_cid = {t["mid"]: cid for cid, ts in by_chat.items() for t in ts}

    ws_threads = {wid: [] for wid, _ in WORKSPACES}
    for cid in all_cids:
        ch = meta.get(cid) or {"cid": cid, "title": "(未命名窗口)", "pinned": False}
        msgs, foreign_refs = [], {}
        for t in by_chat.get(cid, []):
            disp, epoch = fmt_ts(t.get("ts"))
            text = bodies.get(t["mid"], t.get("preview") or "")
            for ref in (t.get("parent"), t.get("reply_to")):
                if ref and mid_to_cid.get(ref, cid) != cid:
                    foreign_refs[mid_to_cid[ref]] = (
                        foreign_refs.get(mid_to_cid[ref], 0) + 1
                    )
            msgs.append(
                {
                    "mid": t["mid"],
                    "role": t["role"],
                    "seq": t["seq"],
                    "ts": disp,
                    "epoch": epoch,
                    "text": text,
                    "len": len(text),
                    "parent": t.get("parent"),
                    "reply_to": t.get("reply_to"),
                }
            )
        epochs = [m["epoch"] for m in msgs if m["epoch"]]
        ws_threads[lane_of(ch)].append(
            {
                "id": cid,
                "title": ch.get("title") or "(未命名)",
                "updated_ts": max(epochs) if epochs else 0,
                "parentThreadId": max(foreign_refs, key=foreign_refs.get)
                if foreign_refs
                else None,
                "messages": msgs,
            }
        )

    return {
        "version": 4,
        "generated_at": datetime.now(SHA).strftime("%Y-%m-%d %H:%M"),
        "provider": "snapshot",
        "workspaces": [
            {
                "id": wid,
                "title": title,
                "threads": sorted(
                    ws_threads[wid], key=lambda t: t["updated_ts"], reverse=True
                ),
            }
            for wid, title in WORKSPACES
        ],
    }


def bundle(snapshot):
    check_js()
    template = (SRC / "template.html").read_text(encoding="utf-8")
    styles = (SRC / "styles.css").read_text(encoding="utf-8")
    scripts = "\n".join(
        f"\n/* ===== src/{rel} ===== */\n{(SRC / rel).read_text(encoding='utf-8')}"
        for rel in JS_ORDER
    )
    data_json = json.dumps(snapshot, ensure_ascii=False)
    # Keep message text from breaking out of the inline <script> block.
    data_json = data_json.replace("</script", "<\\/script").replace(
        "<!--", "<\\!--"
    )
    html = template.replace("/*__STYLES__*/", styles)
    html = html.replace(
        "window.__SYNAPSE_DATA__ = /*__DATA__*/;",
        "window.__SYNAPSE_DATA__ = " + data_json + ";",
    )
    html = html.replace("/*__SCRIPTS__*/", scripts)
    if "/*__" in html:
        sys.exit("template placeholder was not fully replaced")
    return html


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--data",
        type=Path,
        default=BASE / "examples" / "demo.json",
        help="snapshot JSON to embed (default: examples/demo.json)",
    )
    ap.add_argument(
        "--from-export",
        type=Path,
        help="private export dir with chats.json/turns.jsonl/bodies.jsonl",
    )
    ap.add_argument(
        "--out",
        type=Path,
        default=BASE / "dist" / "index.html",
        help="output HTML (default: dist/index.html)",
    )
    args = ap.parse_args()

    try:
        if args.from_export:
            snapshot = snapshot_from_export(args.from_export)
            source = f"export dir {args.from_export}"
        else:
            snapshot = json.loads(args.data.read_text(encoding="utf-8"))
            source = str(args.data)
    except FileNotFoundError as e:
        sys.exit(f"input not found: {e.filename}")
    except json.JSONDecodeError as e:
        sys.exit(f"invalid JSON in input: {e}")
    validate_snapshot(snapshot)

    n_threads = sum(len(ws["threads"]) for ws in snapshot["workspaces"])
    n_msgs = sum(
        len(t.get("messages") or [])
        for ws in snapshot["workspaces"]
        for t in ws["threads"]
    )
    html = bundle(snapshot)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(html, encoding="utf-8")
    print(f"[muse-knowmap v{VERSION}] {source}: {n_threads} threads, {n_msgs} messages")
    print(f"  -> {args.out} ({len(html.encode('utf-8')) // 1024} KB)")
    is_demo = not args.from_export and args.data.resolve() == (
        BASE / "examples" / "demo.json"
    ).resolve()
    if not is_demo:
        print(
            "⚠️ 隐私警告：产物 HTML 内嵌了快照里的全部对话全文，"
            "不要提交、不要公开分享；推送前检查 git status。",
            file=sys.stderr,
        )
        out = args.out.resolve()
        try:
            rel = out.relative_to(BASE.resolve())
        except ValueError:
            rel = None
        if rel is not None and "dist" not in rel.parts \
                and not out.name.endswith(".local.html"):
            print(
                "⚠️ 输出路径不在 .gitignore 排除范围内（dist/ 或 *.local.html），"
                "误提交风险高。",
                file=sys.stderr,
            )


if __name__ == "__main__":
    main()
