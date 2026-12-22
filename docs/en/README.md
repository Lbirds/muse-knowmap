# muse-knowmap English Guide (v0.5)

## 🗺️ Workspace (default view)

Independent canvas, split from the archive:

- Click "+ New conversation" to create nodes in-map; each node is independent
- **⬇ Follow up** advances the main thread one step; **⑂ branch** pulls out a detail you don't understand to ask about it separately (purple dashed link), then collapses back to the main thread
- Edit title/question/answer inline; auto-saved to browser localStorage
- Drag by header to rearrange; ▼/▶ collapse subtrees; 🗑 delete (children re-parented)
- Export/import JSON backup from the workspace bar
- Getting answers: "📋 Copy question" → ask in your chat → paste the answer back

## Installation

Nothing to install. muse-knowmap is not a plugin; it builds to a single
self-contained HTML file. Run `python3 build.py` in the repo root and open
`dist/index.html` in a browser (fictional demo data by default; see the
repo README for using your own data).

## Launch

Open the built `dist/index.html` in a browser. The bottom-left status line should read
"已加载 N 个窗口 · M 条消息…". If it shows "加载出错：…", check your snapshot JSON format (see ../api.md).

## Privacy

An HTML file built from private data embeds the full text of every
conversation in the snapshot. Never commit or publicly share it, or the
private export it came from. `.gitignore` only covers `dist/`, the named
export files (`chats.json`, `turns.jsonl`, `bodies.jsonl`), `private/`,
`export/`, and `*.local.json` — an arbitrarily named snapshot or a custom
`--out` path is **not** ignored. Name snapshots `*.local.json` or keep
them in `private/`, keep output in `dist/`, and check `git status`
before pushing.

## Configuration

`src/config.js` (re-run `python3 build.py` after editing):

| Key | Default | Notes |
| --- | --- | --- |
| `dataSource` | `'snapshot'` | Registered provider name. Switching data sources only changes this |
| `dataSourceOptions.dataUrl` | `null` | External snapshot JSON URL; `null` uses the embedded data |
| `cardCharLimit` | `8000` | Card body truncation (mirrors upstream) |
| `minZoom` / `maxZoom` | `0.6` / `4` | Canvas zoom range (mirrors upstream) |
| `branchOffsetX` | `365` | Child-branch horizontal offset in px (mirrors upstream x+365) |
| `quickPhrases` | 4 defaults | Quick follow-up phrases (also editable in-page) |

To use another data source without touching canvas code, see [DataProvider API](../api.md).

## Usage

**Overview**: grouped by 📌 pinned / 📰 daily / 🧩 plugin windows / 💬 chats,
newest first. Click a card to enter the thread; 📦 archives it
(toolbar 📦 shows archived).

**Thread**: one card per turn (a question + its folded replies), vertical timeline.
Purple dashed lines are branch references; the ⑂ badge re-anchors a branch
(manual anchor wins over auto-derivation); ▼/▶ collapse or expand the subtree.

**Detail**: the "详情" button opens a right-side panel with full per-role messages.

**Asking** (snapshot build degrades all write-backs to "draft → copy → paste
into a new chat"):

- Card "追问" / "分支" buttons: with this turn's context
- Select text inside a card: a floating 💬 button appears
- Top quick-phrase bar: click to use, ⚙️ to edit (max 12, ≤16 chars each)
- "＋ 起草新对话" card and bottom-right ✏️ button: context-free drafting

**Canvas**: wheel to zoom (0.6–4×), drag empty space to pan, drag card headers
to reposition (auto-saved). Toolbar: 🏠 overview · 📍 locate most recent ·
📦 archived view · ✏️ draft · ❓ help. The search box filters thread titles;
inside a thread it jumps to the first matching turn.

## Cleanup

Delete the built `dist/index.html`.
`localStorage` keys prefixed `muse-synapse.` hold canvas preferences only;
clearing them never touches conversation data.

## Limitations

- Snapshot build: the data is frozen at build time; re-export your data and re-run
  `python3 build.py` after new messages.
- No in-map sending: every write-back degrades to copying a prompt. This is an
  inherent boundary of the snapshot form, not a bug.
- No live stream: the `subscribe()` slot exists but is a no-op in the snapshot build.
