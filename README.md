# zed-dev-dag

Live interactive visualizer and LLM agent skill for **nested Russian-doll development DAGs** with **compound code-module sub-DAGs**.

This tool and methodology were created as the live engineering progress tracker for the development of the [Zed programming language](https://github.com/zedlanguage/zed), and are packaged here (`https://github.com/zedlanguage/zed-dev-dag`) as a standalone, project-agnostic viewer and reusable LLM skill.

<a href="assets/zed-dev-dag.png"><img src="assets/zed-dev-dag.png" width="100%" alt="Zed live nested Russian-doll development DAG viewer" /></a>

---

## Features

- **Nested Russian-Doll Ring Bands (`## Rings`):** Strictly disjoint, high-contrast horizontal layer bands with bold headers and progress summaries readable even at Fit-All zoom. Works with any ring, layer, or phase scheme (`R0`–`R9`, `P0`–`P4`, custom names), or automatically groups by ID prefix.
- **True Compound Module Sub-DAGs (`## Module sub-DAGs`):** Every macro milestone box expands to render its internal source-module dependency DAG — crossing-minimized layered layout, dedicated edge lanes around intermediate rows, zero sub-node overlaps, zero parent-box clipping, and a one-click `Sub-DAGs: On / Compact` toolbar toggle.
- **Bold Visual Hierarchy:** Thick macro dependency edges and large arrowheads clearly separate inter-milestone flow from finer intra-box module dependencies.
- **Unambiguous Live Execution States:** Distinct color-coded states for `Done`, `Verified` (`verified · queued`, with no stale `@verifier` badge), `Verifying [auditor]`, `Active [worker]`, auto-computed `Ready`, `Waiting`, `Deferred`, and `Blocked [reason]`.
- **Interactive Inspection & Dependency Cones:** Hover or click any macro box or internal mini sub-node to highlight its full upstream prerequisites (blue) and downstream dependents (teal), jump between neighbors, filter by ring or status, or search across IDs, modules, owners, and file paths.
- **Live Reload & Built-in DAG Validation:** Watches `plan_dag.md` with `fs.watch` plus a 2-second mtime fallback and SSE push, automatically validating acyclicity, exact longest-path `Level` monotonicity, transitive reduction (zero redundant edges), and `Done:` / `Verified:` status consistency.
- **Zero Build Step:** Runs directly on Node.js >= 22.6 using native TypeScript type stripping (`d3-dag` is the sole runtime dependency).

---

## Quickstart

```bash
git clone https://github.com/zedlanguage/zed-dev-dag.git
cd zed-dev-dag
npm install

# Try the bundled sample project right away:
npm start

# Or point it at any project's plan_dag.md:
node src/server.ts \
  --plan /path/to/your-project/docs/plan_dag.md \
  --repo /path/to/your-project \
  --port 4317
```

Open `http://127.0.0.1:4317/` in your browser.

To run detached in the background:

```bash
setsid -f node src/server.ts \
  --plan /path/to/your-project/docs/plan_dag.md \
  --repo /path/to/your-project \
  --port 4317 > /tmp/zed-dev-dag.log 2>&1
```

### CLI Options & Environment Variables

| Flag | Environment Variable | Default | Description |
|---|---|---|---|
| `--plan <path>` | `DAG_PLAN` | `./docs/plan_dag.md` or `examples/sample_plan_dag.md` | Path to the Markdown plan DAG file |
| `--repo <path>` | `DAG_REPO` | *(none)* | Optional git repository root for live `HEAD / origin` status badge |
| `--port <num>` | `PORT` | `4317` | HTTP listen port |
| `--host <addr>` | `HOST` | `127.0.0.1` | HTTP bind address |
| `--title <text>` | `DAG_TITLE` | First `# Heading` in `plan_dag.md` | Optional header and HTML title override |
| `--cache <path>` | `DAG_CACHE` | Per-plan file in OS temp dir | Optional JSON path for cached layouts |

---

## `plan_dag.md` Format

See [`examples/sample_plan_dag.md`](examples/sample_plan_dag.md) for a complete working example.

```markdown
# My Project Plan DAG

Current wave: Wave 2 (R1 Core Engine)

## Rings

| Ring | Title |
|---|---|
| R0 | Foundation & Primitives |
| R1 | Core Engine |

## Items by level

| Level | Id | Title | Size | Hard | Needs | Files |
|---|---|---|---|---|---|---|
| 0 | R0-01 | Done: Workspace setup | S | no | none | `Cargo.toml` |
| 1 | R1-01 | Verified: Core storage | L | yes | R0-01 | `crates/storage/` |
| 1 | R1-02 | Active [worker-a]: Query API | M | no | R0-01 | `crates/query/` |

## Module sub-DAGs

| Parent | Id | Title | Needs | Files |
|---|---|---|---|---|
| R1-01 | memtable | Done: Ordered memtable | none | `crates/storage/src/memtable.rs` |
| R1-01 | reader | Verified: Block reader | memtable | `crates/storage/src/reader.rs` |
```

---

## Using as an LLM Agent Skill

This repository includes a self-contained [`SKILL.md`](SKILL.md) following the standard YAML-frontmatter agent skill format (`name: zed-dev-dag`).

To install it for a workspace or global agent skill directory, clone or symlink this repository into your skills folder (for example `.agents/skills/zed-dev-dag/` or `~/.config/skills/zed-dev-dag/`). Any agent activating `zed-dev-dag` receives the complete Russian-doll design methodology, `plan_dag.md` schema, wave-batched multi-agent workflow, and live viewer commands without needing any prior project context.

---

## Running Tests

```bash
npm test
# or directly:
node --test src/*.test.ts
```

## License

Licensed under the [MIT License](LICENSE).
