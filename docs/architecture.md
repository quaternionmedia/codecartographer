# Architecture

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         Web Browser                              │
│              (http://localhost:1234 via Vite dev)                │
└─────────────────────────┬───────────────────────────────────────┘
                          │ HTTP / SSE
┌─────────────────────────▼───────────────────────────────────────┐
│                    Backend (FastAPI)                             │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                       Routers                            │    │
│  │  /parse /repo /plotter /c-parser /pam /lexicon /palette │    │
│  │  /topology /capabilities /overview /estate  /db (opt)   │    │
│  │  /cargo /system /auth                                   │    │
│  └─────────────────────────┬───────────────────────────────┘    │
│  ┌─────────────────────────▼───────────────────────────────┐    │
│  │                      Services                            │    │
│  │  UnifiedParserService  GitHubService  CacheService       │    │
│  │  PositionService       CParserService   LexiconService   │    │
│  │  topology_service  capability_service  overview_service  │    │
│  │  estate_service (the seam registry)   qmcp_client        │    │
│  │  construct_service (what a node is, across languages)    │    │
│  │  cargo_service (manifests and what cargo wrote)          │    │
│  └─────────────────────────┬───────────────────────────────┘    │
│  ┌─────────────────────────▼───────────────────────────────┐    │
│  │                      Parsers                             │    │
│  │  PythonLanguageParser  CLangaugeParser                   │    │
│  │  RustLanguageParser    LinkerScriptParser                │    │
│  │  RegexLanguageParser   (one regex adapter per language)  │    │
│  └─────────────────────────┬───────────────────────────────┘    │
└─────────────────────────┬───────────────────────────────────────┘
                          │
┌─────────────────────────▼───────────────────────────────────────┐
│                    Data Sources                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │ Local Files  │  │   GitHub     │  │   MongoDB (optional) │  │
│  │  (Filesystem)│  │     API      │  │     (graphbase)      │  │
│  └──────────────┘  └──────────────┘  └──────────────────────┘  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐  │
│  │ qmcp (HTTP)  │  │ governance/qm│  │ dossier's overview   │  │
│  │ the harness  │  │ the registry │  │ seam (a file)        │  │
│  └──────────────┘  └──────────────┘  └──────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

## Package Structure

```
codecarto/
├── main.py                # FastAPI app, router registration
│
├── routers/               # HTTP endpoint handlers
│   ├── unified_parser_router.py  # /parse/*  (all languages, SSE streaming)
│   ├── plotter_router.py         # /plotter/demo + /render/html
│   ├── repo_router.py            # /repo/*   (GitHub tree, local paths)
│   ├── c_parser_router.py        # /c-parser/* (libclang semantic parse)
│   ├── pam_router.py             # /pam/*    (PAM log monitor, WebSocket)
│   ├── system_router.py          # /system/* a system diagram derived from a sibling clone
│   ├── lexicon_router.py         # /lexicon/* (lexicons, the construct vocabulary, the chrestomathy)
│   ├── cargo_router.py           # /cargo/*  a Cargo workspace and its recorded build, as GraphData
│   ├── palette_router.py         # /palette/*
│   ├── topology_router.py        # /topology/*     the harness's shapes, as GraphData
│   ├── harness_router.py         # /harness/*      the harness's runs, queue and instructions, and who did what, read; an instruction and an answer relayed
│   ├── capability_router.py      # /capabilities/* the corpus's registry, as GraphData
│   ├── overview_router.py        # /overview/*     dossier's seam, as GraphData
│   ├── estate_router.py          # /estate/seams   every seam above, identified or not
│   └── app_router.py             # /app, the built front end on the API's origin
│                                 # (/auth/github is declared in main.py itself)
│
├── services/
│   ├── unified_parser_service.py  # orchestrates all language parsing
│   ├── github_service.py          # GitHub API + size-tier repo fetching
│   ├── cache_service.py           # filesystem + optional MongoDB cache
│   ├── graph_serializer.py        # NetworkX → gJGF
│   ├── position_service.py        # layout registry (spring, compound …)
│   ├── c_parser_service.py        # C-specific service layer
│   ├── lexicon_service.py         # lexicon YAML -> graph; lexicon_bridge.py joins parsed nodes to layers
│   ├── qmcp_client.py             # the seam to the harness: a URL and a JSON shape, never an import
│   ├── topology_service.py        # harness payload -> networkx -> GraphSerializer
│   ├── harness_service.py         # harness rows -> lists with a held-back count, and a state per project
│   ├── interaction_service.py     # harness rows and answers -> one list by time, with the way in and the name each carries
│   ├── interaction_graph.py       # the same rows -> networkx -> GraphSerializer, a node per thing named and an edge per row
│   ├── presence_service.py        # the orchestrator's log -> the machines it names, where each stands, and its lines
│   ├── reading_order.py           # where the Reading Order layout puts each node: rows of a reading, or along the arrows
│   ├── capability_service.py      # registry YAML -> networkx -> GraphSerializer
│   ├── overview_service.py        # overview seam -> networkx -> GraphSerializer
│   ├── estate_service.py          # the seam registry: identity probes, the liveness table
│   ├── speech_service.py          # joe: whether it is there, and where the window a person talks in is
│   ├── construct_service.py       # what a node *is* across languages; the chrestomathy
│   ├── cargo_service.py           # manifests + what cargo recorded -> networkx; never runs cargo
│   └── parsers/
│       ├── language_parser.py          # LanguageParser Protocol + ParserRegistry
│       ├── python_language_parser.py   # Python (custom AST visitor)
│       ├── c_language_parser.py        # C/H (libclang adapter, batch_whole_tree)
│       ├── c_parser.py                 # libclang core
│       ├── rust_language_parser.py     # Rust, item level (tokenizer, batch_whole_tree)
│       ├── linker_script_parser.py     # GNU ld scripts and memory.x
│       ├── regex_language_parser.py    # one regex adapter per language
│       └── pam_parser.py              # PAM log parser
│
├── models/
│   ├── source_data.py       # File, Folder, Directory
│   └── custom_layouts/
│       └── compound_layout.py  # 4-pass hierarchical layout
│
└── static/                # Bundled HTML assets (c-visualizer, pam-frontend)
```

## Frontend Structure

```
web/src/
├── layout/
│   ├── golden_layout_shell.ts   # GL bootstrap; "+" add-window; layout save/restore
│   ├── layout_context.ts        # shared state hub for all GL panels; the step the reader is on
│   ├── panel_registry.ts        # panel definitions (id/config/mount) — add panels here
│   ├── steps.ts                 # the four steps and the windows each owns — a new panel names its step here (pure; tested under node)
│   ├── default_layout.ts        # built-in panel arrangement
│   └── panels/                  # one file per panel; docs/ui.md describes each
│
├── features/estate/                 # what every estate panel shares
│   ├── seam_client.ts               # the four outcomes a seam can answer, told apart (pure; tested under node)
│   ├── estate_service.ts            # the URLs and document shapes
│   ├── problem_view.ts              # the one "nothing was drawn" component
│   └── provenance.ts                # source and caveat, above the controls
│
├── features/graph/
│   ├── services/
│   │   ├── streaming_renderer.ts    # the D3 canvas — every graph draws here
│   │   ├── d3_renderer.ts           # registry entry; hands a finished graph to the above
│   │   ├── graph_surface.ts         # announces the live canvas so rad/legend can attach
│   │   ├── graph_types.ts           # GraphNode / GraphEdge / GraphData
│   │   ├── compound_layout.ts       # CompoundLayoutManager (group outlines + child map)
│   │   ├── outline_labels.ts        # where each outline's label goes
│   │   └── renderers.ts             # renderer registry (gravis, notebook, system)
│   ├── extensions/                  # drag, zoom, selection, highlight, tooltip, colour, legend
│   └── rad/                         # the radial menu, conformant to rad's vectors
│       ├── core/                    # geometry, state machine, time, chords: no DOM, no app imports
│       ├── session.ts               # createSession(), the seam rad's standard names
│       ├── dom/                     # the SVG ring and its pointer input
│       ├── host/                    # the only part that knows the app: verbs, menus, intents
│       └── conformance/             # replays rad's governed vectors (npm run test:rad)
│
├── state/
│   ├── types.ts             # GraphStylingOptions, app state shapes
│   ├── config_manager.ts    # the API's address: a meta tag, else the page's origin, else settings
│   ├── api_base.ts          # API endpoint base URLs
│   └── state_controller.ts  # Meiosis cell wrapper
│
└── services/
    ├── plot_service.ts          # SSE stream helpers
    └── graphbase_service.ts     # /db/bookmarks client

web/src/features/repository/services/
    └── repo_service.ts          # repo tree fetch/expand
```

rad's suite, `npm run test:rad` from `web/`, lints and builds the radial menu
and then runs `node scripts/node-test.mjs tests/rad`, which hands Node's test
runner each test file by name: Node 22 reads a directory given to `node --test`
as a module path. The other node suites run through the same script.

## The unified graph

Every parser produces nodes in one schema, so any renderer draws any language
without negotiating a format. `make_node()` and `make_edge()` in
`codecarto/services/parsers/language_parser.py` build them; the fields, and
how a renderer reads them, are in [Extending](extending.md#the-node-schema).

| depth | meaning | node id |
|-------|---------|---------|
| 0 | directory | `dir::<path from the root>` |
| 1 | file | `file::<path from the root>` |
| 2 | top-level symbol | the parser's own |
| 3 | sub-symbol (argument, field, enum constant, a C function's locals) | the parser's own |

Each language adapter implements the `LanguageParser` protocol
(`language`, `extensions`, `parse_files(files, depth)`) and registers itself
with `ParserRegistry` when `codecarto/services/parsers/__init__.py` imports
it. The registry maps an extension to its parser; `GET /parse/languages` lists
each language with its extensions. Python (`PythonLanguageParser`), C
(`CLangaugeParser`, which needs the `c-parsing` extra), Rust
(`RustLanguageParser`) and linker scripts (`LinkerScriptParser`) have readers of
their own; `RegexLanguageParser` reads the rest.

**`batch_whole_tree`.** By default the walk (`_walk_folder`) hands a parser one
file at a time. A parser that sets `batch_whole_tree = True` (C, Rust, linker
scripts) instead receives every file it owns across the whole tree in one
`parse_files` call, made after the walk (`_parse_pending_batches`). C needs
this because a call is resolved to a function that may be declared in another
file, which takes the complete file set in one `CParser` call.

## Data Flow

### Unified parse path (all languages, depth=2)

```
User submits URL / clicks Plot
  │
  ▼
PlotService.streamFromUrl() → POST /parse/stream-url  (SSE)
  │
  ▼
UnifiedParserService.stream_parse_url()
  │── fetch GitHub tree (3-tier size: full / structure / shallow)
  │── walk folder: depth-0 dir nodes, depth-1 file nodes
  │── per language: ParserRegistry.get(ext) → parser.parse_files()
  │     regular parsers: per-file dispatch
  │     batch_whole_tree parsers: collect all, parse once via asyncio.to_thread
  │── compute layout (NetworkX → PositionService)
  │── SSE: meta → nodes (BFS) → edges → done
  │
  ▼
StreamingGraphRenderer (frontend rAF loop)
  │── addNode() per SSE 'node' event → pop-in animation
  │── addEdge() per SSE 'edge' event
  │── finalize() on 'done' → fit view + draw compound backgrounds
```

A local directory takes the same path through `POST /parse/stream`
(`UnifiedParserService.stream_parse`). Either is replayed from `CacheService`
when the same url, mode, layout and extensions were parsed before under the
current `GRAPH_SCHEMA_VERSION`.

### The demo

The Demo button's `POST /plotter/demo` reads this repository's own `codecarto/`
package, its `.py` files only, through `UnifiedParserService.parse`, as every
other parse is read; its `parse_by` sets only the depth (`plotter_router.py`,
`_DEMO_MODE_TO_DEPTH`), which [the API reference](api.md) tabulates.

### Expanding one node

`POST /parse/expand` (`UnifiedParserService.expand_node`) returns a file
node's sub-graph to the requested depth; `LayoutContext` merges it into the
graph on the canvas, using the directory the last parse read. The
[UI reference](ui.md#node-ring) says where Expand is.

### C: two pipelines

C and C++ are read by libclang (`c_parser.py`'s `CParser`, the `c-parsing`
extra) through two routes that share that engine.

**Through `/parse/*`, like every other language.** `CLangaugeParser`
(`c_language_parser.py`) is a `batch_whole_tree` adapter, so cross-file `calls`
resolve. Content with no file on disk -- a GitHub file, which exists only as
`File.raw` -- is passed to libclang as `unsaved_files` under a virtual path.
Every virtual file in a batch shares one root (`_VIRTUAL_ROOT`), so a sibling
`#include "x.h"` resolves; an include through a subdirectory
(`#include "sub/x.h"`) does not, because the virtual tree is flat. In
`stream_parse_url`, structure streams at once and the batch parse runs in
`asyncio.to_thread`, so a C-heavy repository does not block the server; its
symbols arrive as one burst after every file of the batch has been fetched and
parsed, with no progress signal in between.

**Through `/c-parser/*`, the dedicated pipeline.** These routes answer a flat
`{nodes, edges, meta}` rather than gJGF; the web application does not call
them. `/c-parser/stream-github` runs the parse in a background thread
(`start_threaded_feeder`, the pattern the PAM log tailers share) and streams
each file's declarations as libclang finishes it. Calls and the derived type
edges (`FIELD_OF`, `POINTS_TO`) need the complete node set, so they arrive in
one batch at the end:

```
POST /c-parser/stream-github  (SSE)
  │
  ▼
c_parser_router.stream_c_github()
  │── background thread: CParserService.parse_github(url, on_progress=...)
  │     │── download + extract the archive (or reuse Cache B)  -> 'fetching'
  │     │── skip platform-specific compat files                -> 'meta'
  │     │── CParser.parse_files() pass 1, one file at a time   -> on_file_parsed
  │     └── pass 2 (cross-file CALLS) + type-edge derivation
  │
  ▼
the request coroutine drains the queue: 'node' events as the thread produces
them, then 'reposition', every 'edge', and 'done'
```

Both pipelines put `has_parse_warning` at the top level of a node rather than
under `meta`, so the canvas reads it in one place whichever produced the node.

## The two caches

Both live under `~/.codecarto/cache/repos/`, kept as two caches because a hit
in each skips different work:

| | Cache A (`CacheService`) | Cache B (`CParserService`'s repo cache) |
|---|---|---|
| Caches | repository trees and parsed graphs | extracted source trees (the unzipped GitHub archive) |
| Location | `{repo_key}/tree.json` and `{repo_key}/graphs/{hash}.json`; `index.json` lists the graphs | `{owner}-{repo}/src/` and `metadata.json` |
| Key | `repo_key` is `{owner}-{repo}` for GitHub, `sha256(url)[:16]` otherwise; a graph is `{repo_key}::{sha256(v{GRAPH_SCHEMA_VERSION}, url, mode, layout, extensions)[:16]}` | `{owner}-{repo}` |
| Freshness | `CC_CACHE_TTL` seconds (24 h by default) | the same variable |
| A hit skips | fetching (a tree) or parsing (a graph) | the download and extract; the parse still runs |
| List / evict | `GET /parse/cache`, `DELETE /parse/cache/{key}` (one graph); `CacheService.evict_repo`, which no route calls, drops the repository's directory | `GET /c-parser/cache`, `DELETE /c-parser/cache/{key}` drops the repository's directory |
| Used by | `/repo/tree`, `/repo/subtree`, `/repo/expand-all` (trees); `/parse/unified`, `/parse/stream`, `/parse/stream-url`, `/c-parser/stream-github` (graphs) | `/c-parser/github`, `/c-parser/stream-github` |

For a GitHub repository the two caches are one directory,
`~/.codecarto/cache/repos/{owner}-{repo}/`, and an eviction that drops a
repository drops that directory whole. `DELETE /c-parser/cache/{key}`
(`CParserService.evict_repo_cache`) takes Cache A's `tree.json` and graphs with
Cache B's source, and leaves their entries in `index.json`: `GET /parse/cache`
goes on listing those graphs, and recalling one parses it again.
`CacheService.evict_repo` takes Cache B's source with Cache A's. Only
`DELETE /parse/cache/{key}` (`CacheService.evict`) leaves the rest: it removes
one graph and its entry.

A tree in Cache A holds what `github_service.get_raw_from_repo` fetched for the
repository's size tier: full content under about 5 MB, structure only under
about 50 MB, a shallow listing above that. `stream_parse_url` uses a cached
tree in place of a fetch only when it is complete and carries content. With
`MONGODB_URI` set, Cache A's graphs are also kept in MongoDB, keyed the same
way, and the filesystem remains the fallback.

## The graphbase store

`graphbase` is a separate, user-named store, mounted at `/db` only when
`MONGODB_URI` is set; `GET /db/` answers `available: false` otherwise. It is a
submodule; `codecarto/` imports it as `from graphbase import graphdb, get_db`.
Its collections:

| Collection | Holds | Key | Eviction |
|------------|-------|-----|----------|
| `graph` | named NetworkX graphs (`nx.node_link_data`) | `name` | manual |
| `snapshots` | a rendered graph's gJGF nodes and edges, replayed without a parse | `name` | manual |
| `bookmarks` | a URL and its parse settings, re-streamed on load | `name` | manual |
| `history` | per-URL render snapshots, appended when tracking is on | `(url_hash, captured_at)` | automatic, 20 per URL |

`web/src/services/graphbase_service.ts` is the client; the Graphbase panel is
in the [UI reference](ui.md#graphbase). The routes are in [the API reference](api.md).

## Map layout

`map_layout` (`codecarto/models/custom_layouts/map_layout.py`, registered in
`position_service.py`) is the layout a showgraph's code map opens in. Its
places are `show_layout.code_map`'s, which lays the graph out by its `contains`
and `field_of` edges:

1. **A directory's files fill a disc round it**, the k-th at a radius growing
   with the square root of k and a golden angle on from the one before, each a
   few units clear of its neighbours: room for itself, not for its name.
2. **Its subdirectories are packed around the disc**, largest first, each laid
   out the same way and placed where it is nearest the centre and clear of the
   rest by the canvas's outline padding.
3. **A group is measured by the circle round what it holds**, as the canvas
   draws an outline, not by one centred on its own node: centred on the node, a
   directory holding one large subdirectory beside its files was twice that
   subdirectory's size, and each level of nesting doubled the map again.
4. **What nothing holds is packed in rows**, and the whole is turned, in steps
   of five degrees, to the angle that frames it largest in a canvas half again
   as wide as it is tall.

Each file's `label_at` is the side facing away from its directory, and a
directory, which its outline names, is given `none`.

Inside the whole corpus (`/show/corpus/gjgf`) a project's code is drawn tighter
(`show_layout._patches`): the corpus outlines none of a project's directories,
and the code map's disc of discs, each padded for an outline, came out about
28,000 units wide, every file framed under a fifth of a pixel. A project's code
is one evenly full disc round it, the places a sunflower spaces as a directory's
files are spaced, taken in the order a Hilbert curve passes them and given to
the code depth first, so each directory's code is a patch of the disc. Framed
whole, the corpus is drawn about five and a half times larger.
`show_layout.pack` puts the disc on its family's ring as one item as wide as
itself, and a member two families claim carries its disc outside every
outline. A map draws its nodes
`MAP_NODE_SCALE` times a code graph's size (`streaming_renderer.ts`), and
`show_layout.py` spaces for that size; a test holds the two equal.

A parse of this repository, about five hundred nodes, was laid out by the
compound layout about 40,000 units by 17,000, so framed whole it was drawn at a
twentieth of its size and every node under a pixel. The Map layout lays it out
about 8,700 by 6,100, and framed whole in an exported picture, 1,400 by 900
pixels with its outlines, its files are drawn about four pixels across and its
directories seven.

## Compound layout

`compound_layout` (`codecarto/models/custom_layouts/compound_layout.py`,
registered in `position_service.py` with `params=["graph"]`) places a code map
in four passes:

1. **Directories**: a spring layout of the directory nodes, stretched
   horizontally (`x_stretch` 1.6, `y_stretch` 0.7) and scaled so no two
   clusters overlap.
2. **Files**: an even ring around their directory.
3. **Symbols**: a 300° arc around their file, in source order: sorted by
   `line`, line 1 at 12 o'clock, later lines clockwise, and a 60° gap at 6
   o'clock.
4. **Sub-symbols**: the same arc around their nearest depth-2 ancestor; a
   module-level statement with none orbits its file just outside the symbol
   ring.

A node's parent is the source of its `contains` or `field_of` edge (the C
parser's kind for a struct's fields); a node with neither falls back to its
`file` attribute, then to a ring of orphans at its level. One layout unit is
about 100 px in the browser (`GraphSerializer`'s `spread`).

On the canvas, `CompoundLayoutManager` (`web/src/features/graph/services/compound_layout.ts`)
draws a translucent circle round each directory's and each file's group,
assigning children by the same containment edges: a node nested deeper than
one level is traced up what holds it to its nearest ancestor of the level
above, and nearest position is left for an orphan with none. A circle is the smallest one enclosing the group -- its own
node and what it holds, a file's symbols or a directory's files by their own
circles -- plus padding, so it is centred on the group, wherever the layout put
the group's node. The circles are drawn whatever the layout, when a draw
finishes, unless Group Outlines (`showCompoundGroups`) is off:
`StreamingGraphRenderer` checks only that setting, and the toggle is offered
with the D3 renderer for every layout. They are in a
`<g class="compound-backgrounds">` that is the transform group's first child,
so they sit behind links and nodes. Where the layout and its outline toggle
are chosen is in the [UI reference](ui.md#graph-settings).

`outline_labels.ts` places each circle's label, the largest circle's first, at
the first spot it tries that covers no label already placed and no node. It
tries the top of the circle inside the rim, then round the rim every 15° and
further in, with the label's corners inside the rim; then just outside the
rim, within the circles' extent first and then anywhere round it. A label too
wide to sit inside its circle tries only the spots outside it. When every spot
clear of the other labels covers a node, the label takes the one of those that
covers the fewest; when every spot covers another label, it is set at the top,
inside the rim when it fits there and outside when not, over whatever is
there. The fit frames each label with its circle. A spot is checked only
against the node and label boxes filed in the cells of a 64-unit grid that it
covers, as the labels are placed again at every drag's end and after a Delete
or Collapse. On a map (a showgraph), whose names are drawn at least a fixed
size on screen and so grow in the graph as it is framed further out, they are
placed again whenever a zoom resizes them, and the fit sizes them for each zoom
it tries, from zoom 1, until the zoom it finds holds.

`computeChildrenMap` covers all four tiers, so dragging a node moves its whole
subtree, and the circles are redrawn when the drag ends. The map is computed
where the circles are drawn, so with Group Outlines off from the first draw a
drag moves the one node; and the redraw after a drag does not read the setting,
so a drag after the outlines are turned off draws them again.

## Lexicons and the construct vocabulary

A lexicon is a hand-authored ontology of one language's reserved words and
operators, arranged on abstraction layers from machine-facing (ordinal 0) to
abstract. Three exist, in `codecarto/data/lexicons/`: C, Python (the shorter
template) and Rust, whose layers follow C's wherever the two languages answer
the same question. **A layer's ordinal is a rank within its own lexicon**, not
a scale the languages share: Rust's keyword layers line up with C's from 0 to 3
and its operator layers with C's from 0 to 4, so there the number -- and the
colour the one ramp gives it -- is one layer in both; past those, and in
Python's lexicon throughout, the same number is a different layer (compile-time
reasoning is C's keyword layer 4 and Rust's 5; control flow is Python's 0 and
C's 3). Read the layer's name beside its number. `models/lexicon.py` is the schema, `lexicon_service.py`
loads and validates a YAML file and projects it to a graph, and
`lexicon_router.py` serves `/lexicon/*`.

A lexicon is used two ways, which the code's comments call Option A and
Option B.

**Its own graph (Option A).** `GET /lexicon/{language}/graph` projects the
lexicon through `LexiconService.to_graph()` and `GraphSerializer`, the pipeline
every parsed graph uses, so it lays out and draws like one.

**Joined to parsed code (Option B).** With `annotate_lexicon: true` on a parse,
`lexicon_bridge.annotate_graph_with_lexicon()` looks up each node's `kind`
through a per-language map to the keyword it spells (`_KIND_TOKEN_MAP`) and,
where a parser exposes them, its tokenized qualifiers (`_QUALIFIER_META_KEY`),
and stamps `layer_ordinal`, `layer_color` and `meta.lexicon_layers` on a match.
A lexicon holds keywords and operators, not identifiers, so a node's name
never matches. What does:

- **C**: `struct`, `union`, `enum` and `typedef` by kind, and `static`,
  `extern`, `register`, `const` and `volatile` from `meta.qualifiers`.
- **Python**: `class` and `import` by kind, `def` from kind `function`, and
  `for` from kind `loop` (depth 3).
- **Rust**: its item kinds by the keyword each spells (`fn` for `function` and
  `method`, `mod` for `module`, ...), and `pub`, `unsafe`, `async`, `const`,
  `extern`, `mut` and `static` from `meta.qualifiers`.

**The construct vocabulary.** `codecarto/data/constructs.yaml` names what a
token or a parser kind *is*, the same in every language it lists: a C `struct`
and a Rust `struct` are `type.product` and are drawn alike; a Rust `enum` whose
variants carry data is `type.sum`, C's `enum` is `type.enumeration`; an
`#[interrupt]` handler and a linker script's output section name
`firmware.interrupt` and `layout.section`. `construct_service` stamps every
node with its `construct` and `meta.facets`, and reads one construct across
languages for `/lexicon/chrestomathy/*`. Lexicons and constructs together are
the chrestomathy: one construct set beside itself in every language.

## Rust, Cargo and the firmware languages

Five readings share the vocabulary above and draw on the one canvas:

| Reading | Reads | Module | Route |
|---|---|---|---|
| Rust source | `.rs` files, item by item | `services/parsers/rust_language_parser.py` | `/parse/*`, like every language |
| Linker scripts | `.ld`, `.lds`, `memory.x` | `services/parsers/linker_script_parser.py` | `/parse/*` |
| A Cargo workspace | `Cargo.toml`, `Cargo.lock`, `.cargo/config.toml`, and what cargo recorded | `services/cargo_service.py` | `/cargo/gjgf`, `/cargo/data` |
| A linker's map | the map file a link wrote | `services/link_map_service.py` | on `/parse/*` and `/cargo/*` graphs |
| One construct across languages | `data/constructs.yaml` and the lexicons | `services/construct_service.py` | `/lexicon/chrestomathy/*` |

**The dev loop.** A person runs cargo; the window reads what it wrote:

```text
edit  ->  uv run codecarto cargo record <workspace> [--map <bin>]  ->  the window reads it
             runs cargo metadata and cargo check, and with           crate graph, diagnostics and
             --map links <bin> asking the linker for its map         memory use on the targets and
             writes target/codecarto/*.json[l] and <bin>.map         on the items they name
```

Each recorded document is read with its age ([CLI](cli.md#cargo-record) has
the command):

- `metadata.json` newer than every manifest is cargo's own resolution. An older
  one is not used: the manifests are read instead, and the reading says why.
- `check.jsonl` puts rustc's diagnostics on the crate graph's targets and, in a
  local parse of the same repository, on the innermost Rust item whose lines
  hold each one, with `diagnostics_recorded_at`. A check older than a source
  or manifest is not used: nothing is placed from it, and the reading says why;
  nothing re-checks.
- `<bin>.map` measures what the linker script only declares; see
  [Services](services.md#link_map_service). A map older than anything the link
  reads -- a source, a linker script, a manifest, never a README
  (`link_map_service.link_input`) -- is not used, and the reading says why; the
  code map and `/cargo` both ask `link_map_service.newest_input`.
- With no document, the reading says "no diagnostics drawn, which is not the
  same as a clean build".

Each module's docstring says what it cannot see; start with
`rust_language_parser.py`, then `constructs.yaml`'s header, then
`cargo_service.py`. `tests/fixtures/cargo/workspace` is a small firmware
workspace (a HAL, a `no_std` binary with `memory.x`, a host tool whose build
script compiles C) with recorded cargo documents.

## Calculated, stored, displayed

For each kind of graph, this table names what calculates it, what stores it and
what displays it. `tests/test_boundaries.py` checks the rules below.

| | who calculates | who stores | who displays |
|---|---|---|---|
| **Code maps** (`/parse`, `/repo`) | this backend: parsers produce nodes and edges, `PositionService` lays them out, `GraphSerializer` sizes by degree | `CacheService` — content-addressed, keyed by the graph schema version + url + mode + layout + extensions, filesystem or MongoDB; `graphbase` for named bookmarks (separate store, separate decision) | the one canvas, `StreamingGraphRenderer`; the legend counts what was drawn |
| **Topologies** (`/topology`) | the harness declares shapes (boxes, arrows, no coordinates) and measures relation weights from its archive; this backend resolves the *encoding* — width from strength, dashed from unmeasured, colour from kind — and lays out | nothing here. Read live on every request; the harness stores its own archive and its own runs | the canvas draws exactly the channels `topology_service` resolved; the panel shows the harness's caveat verbatim |
| **Run state** (`/harness`) | the harness records runs, questions and instructions; this backend cuts each list to the rows shown, counts the rest, and maps the newest acted-on instruction and any pending question to one state per project | nothing here. Read on every request; the window keeps the last reading in memory while the Harness panel is open | the Harness panel lists the rows as returned; the canvas marks each box whose address names a project with a state, and the panel names every project with a state and no box |
| **Designer** (`/designer`) | the harness declares each shape of collaboration and says which could run with what it has; this backend sets the two documents side by side by shape name, resolves the palette for each status by its place in the harness's own list, and lays out | nothing here. Read on every request; the window keeps the last reading in memory | the Designer panel shows each field as the harness gives it, a mark only where the harness states one, and whether a shape could run only from the harness's account; `/designer/gjgf` draws a shape against each need it states, dashed where the harness reports the need unmet; the panel shows the caveat verbatim |
| **Composing** (`/designer/designs`) | the harness holds designs and components, gives each kind's configuration schema, validates a design and gives its verdict; this backend relays one design, puts each message of a refusal beside the field the harness named, and joins each design to what its configuration references | nothing here. The harness stores a saved design; the window keeps a draft in memory until it is saved or the panel closes | the Compose panel builds its form from the harness's schema, sends what was filled in, and shows the harness's row, verdict and refusal as given; `/designer/composition/gjgf` draws each reference, dashed where the harness holds nothing of that name |
| **Interactions** (`/harness/interactions`) | the harness records instructions, questions, answers and tool runs; this backend orders them by time, reads the way in and the name each row carries, counts them by name and into equal spans of time, and reads the server's identity from its health answer | nothing here. Read on every request; the window keeps the last reading in memory while the Interactions panel is open | the Interactions panel shows each name as the row gives it and maps each span's count to a shade; a row that names nobody is shown as naming nobody. `/harness/gjgf` joins a question to its instruction, counts the rows that share an edge or a node, says each node's column of the reading and the side its name goes on, resolves the palette for each kind and the colour of each edge of the reading, and lays out in reading order; the canvas draws the width, the dash and the colour the route resolved, and every name because the graph's metadata says its names are what it is for; the panel shows the caveat verbatim, reads its key from the drawn edges, and compares the row count the graph was drawn from with the one it last read |
| **Threads** (`/harness/threads`, `/harness/thread`) | the harness's archive lists conversations and holds each one's turns; this backend narrows the list by a source and a text, cuts it and a conversation's turns to what a panel shows, counts turns by role, and joins each turn to the last turn of the role that spoke first | nothing here. Read on every request; the window keeps the last list and the last reading of one conversation in memory while the Threads panel is open | the Threads panel shows each row as the archive gives it and each turn's text cut to a length, saying when it was cut. `/harness/thread/gjgf` says each node's column and rank and lays the rows out; the canvas draws them, and draws them again when a reading holds other turns |
| **Coverage** (`/harness/coverage`) | the harness publishes a document of its own routes; this backend sets each route beside `coverage_service.USES`, the routes it reads or writes and the panel for each | nothing here. Read on every request; `USES` is a table in the source, held by `tests/test_coverage.py` against the paths the sources name, the routes served and the panels registered | the Coverage panel lists the routes by whether this window uses them. `/harness/coverage/gjgf` says each node's column and lays the rows out; the canvas draws a route this window does not use as a row that stops |
| **Surfaces** (`/harness/surfaces`) | `surface_service.SURFACES` names each other surface of the estate and the harness's routes its sources call; this backend sets each beside what Coverage read | nothing here. Read on every request; `SURFACES` is a table in the source, read from each repository at the commit it names and held against none of them | the Coverage panel lists each surface with the routes it calls that this window does not use. `/harness/surfaces/gjgf` draws a row for each call, which stops at a route this window does not use |
| **Change** (`/harness/change`) | GitHub holds a pull request and the files it changes; this backend names the pull request from a question's address, cuts its description to its opening, and reads from each file's patch the symbols it names | nothing here. Read on a press; the window keeps what was read for a row while the Harness panel is open | the Harness panel writes it into the question's row. The canvas draws the repository through the parser's own route, and an extension joins each changed file to its node, to a node drawn for it, or to a folder, and each named symbol to the node of that name |
| **Queue** (`/harness/queue`) | the harness lists the questions it holds and gives one answer at a time; this backend counts the questions by state, names each question's project from its context, and marks the list | nothing here. Read on every request; the window keeps the last counts and mark in memory while the Harness panel is open | the Harness panel says the counts. `/harness/queue/gjgf` says each node's column and lays the rows out; the canvas draws them, and draws them again when the list's mark is not the drawing's |
| **Capabilities** (`/capabilities`) | the corpus's registry states claims; this backend counts nothing but the rungs naming no evidence, and lays out | nothing here; the registry is the corpus's file at the governance pin | the canvas; the panel lists the claims as stated, with who stated them and when |
| **Overview** (`/overview`) | dossier builds masthead figures and sections from its database and writes them as a seam; this backend draws the one relation the seam states (a section lists a subject) and lays out | dossier's seam file — a snapshot; this window reads it and never writes it | the canvas; the panel shows the masthead as written, with the producer's own `note` beside each figure, and when the reading was made |
| **Liveness** (`/estate/seams`) | this backend probes each seam for a document whose shape it knows | nothing | the Estate panel, one row per seam, the server's `ok` and the server's sentence |
| **Voice** (`/estate/voice`) | joe hears, asks and transcribes; this backend finds the page joe serves for that | nothing here; joe keeps what was said | joe's own page, in a frame in the Voice panel |
| **Cargo workspaces** (`/cargo`) | cargo resolves the workspace and rustc checks it, when a person runs `codecarto cargo record`; this backend reads the manifests and those documents, counts diagnostics per target, measures each recorded link map's region use, and lays out | the two documents, in the workspace's own `target/codecarto/`, written on a person's command; nothing on this side | the canvas; the Cargo panel names the engine that answered and each document's age and staleness |
| **Chrestomathy** (`/lexicon/chrestomathy`) | nothing new: the hand-authored construct vocabulary and lexicons are read and laid out | the YAML files, shipped in the package | the canvas, tokens coloured from the one layer ramp; the panel's table, a language with no spelling included |

**Rules.**

1. **The window calculates two things and no more: a layout, and the palette's
   vocabulary for a kind.** Layouts are `PositionService`; the vocabulary is
   `palette_service.vocabulary`, the one place a kind becomes a shape, colour
   and size. The serializer does not apply the palette, so a service carries
   the result.
2. **A calculation does not depend on how the caller spelled its name.**
   `layout_key` normalises once and everything downstream keys on the result:
   `Kamada_Kawai`, `Kamada Kawai` and `kamada_kawai_layout` are one layout.
3. **A data document carries no display constants.** The canvas themes itself
   from the application's tokens.
4. **The estate services and panels store nothing.** No cache, no database, no
   `localStorage`. What a panel remembers between renders is application state
   and is gone with the tab. The one thing persisted on this side of the estate
   is the saved Golden Layout arrangement, which is a fact about the window and
   not about the estate.
5. **A panel displays the producer's figures and may count the rows it was
   handed; it never derives a figure the producer also states.** The caveat is
   shown verbatim. `unmeasured`, `live`, `surveyed` are read, not recomputed. A
   panel may map a stated figure to a style (`is-partial` when `unmeasured > 0`)
   — that is display, not calculation.
6. **A seam that cannot be drawn as asked is a sentence.** An unknown layout
   answers 200 with `unreadable`, the registry's own message and the registered
   names; nothing in an estate router raises to the browser.
7. **A layout choice is a choice about the graph on the canvas, whichever seam
   drew it.** Every panel that draws goes through `LayoutContext.plotWith`, so
   changing the layout in Graph Settings — or rad's `relayout` — re-runs the
   last draw with the new one.
8. **One translation between the menu's names and the backend's.**
   `layout_names.ts` strips `_layout` and capitalises; there is no fallback.
9. **A construct's look is the code map's visual grammar, said once.** Parsers
   own how their nodes look; `constructs.yaml` is where looks shared across
   languages live, and a node keeps any look its parser gave it. The estate
   palette (rule 1) is a different vocabulary for a different kind of graph.
   **And every graph says what its nodes are**: `GraphSerializer` stamps each
   node's construct for every gJGF route, the unified streams as they parse, a
   cached graph is stamped again whenever it is served, and
   `construct_service.stamp` is the one place the decision is
   made -- the census (`/lexicon/chrestomathy/census`) that reads a drawn graph
   as a chrestomathy calls it too, and the client never decides a construct.
10. **The window runs nothing it reads.** Running cargo runs a workspace's build
    scripts, proc macros and configured `rustc`, so no route does: a person runs
    `codecarto cargo record`, and the window reads what it wrote with its age.
    A recorded resolution older than a manifest is not used, and says so; nor
    is a link map older than anything the link reads (a source, a linker
    script, a manifest -- not a README, by `link_map_service.link_input`):
    the code map and `/cargo` both ask `newest_input`, so they cannot disagree.

**What a reader should still not expect.** That a seam's *content* is right —
the probes say a seam is there and is what this window expects, and each seam's
own caveat says what it could not see. And that a producer's figure is current:
the overview panel shows when the reading was made (the producer's stamp when
the seam carries one, else the file's time, named as such) so a stale number is
delivered with its date.

## Known limitations

**A popped-out panel is empty.** Golden Layout opens a popped-out panel in a
new browser window, which loads the page and redraws the frame, but the
component factories are bound to the first window's Mithril instance and are
not registered again in the new one, so nothing mounts. `popInOnClose`
(`default_layout.ts`) returns the panel to the main window when the pop-out is
closed. Mounting in the new window needs Golden Layout's virtual-layout or
binding-context API.

## Key Architectural Decisions

All non-obvious structural choices are documented as ADR drafts in
`governance/qm/adr/` (on this repo's `project/codecartographer` branch of the
`quaternionmedia/qm` submodule) following its governance discipline
(see `governance/qm/adr/README.md`). Short index:

| ADR | Decision |
|-----|----------|
| *Parser/cache unification* | One parse pipeline over `ParserRegistry`; `batch_whole_tree` opt-in for cross-file C parsing |
| *Golden Layout as primary shell* | Golden Layout is the shell; panels are registered in `panel_registry.ts` |
| *Compound hierarchical layout* | 4-pass dirs→files→symbols→sub-symbols orbit algorithm |
| *CacheService vs graphbase* | TTL'd content-addressed cache vs. user-named durable store — kept separate |
| *GL panel registry + add-window menu* | One registry of panels, and a "+" menu that adds any of them |
| *D3 hierarchy layout improvements* | Hierarchical drag, per-depth labels, cumulative spread scaling |

## Extension Points

[Extending](extending.md) has the steps for each: a language parser (the
fastest is one entry in `regex_language_parser.py`'s `_LANGUAGES`), a renderer,
a styling option, a canvas extension, a route, and a system diagram. A panel is
one entry in `PANEL_DEFINITIONS` (`web/src/layout/panel_registry.ts`). A layout
is a function `my_layout(G) -> dict` in `codecarto/models/custom_layouts/`,
added in `position_service.py`'s `add_custom_layouts()` with
`params=["graph"]`.

## Architecture Decision Records

For the *why* behind non-obvious structural choices, see [`governance/qm/adr/`](../governance/qm/adr/README.md).
