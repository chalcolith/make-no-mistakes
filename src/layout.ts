// Async Sugiyama layout worker pool and cache manager.

import { createHash } from "node:crypto";
import { Worker } from "node:worker_threads";

export interface SubBox { id: string; w: number; h: number }
export interface SubGraph { nodes: SubBox[]; edges: [string, string][] }
export interface Box {
  id: string;
  w: number;
  h: number;
  group?: string;
  headerH?: number;
  subdag?: SubGraph;
}
export interface Graph {
  nodes: Box[];
  edges: [string, string][];
  groupOrder?: string[];
}
export interface Point { x: number; y: number }
export interface BandRect { id: string; y: number; h: number; headerH: number }
export interface SubLayout {
  headerH: number;
  padX: number;
  padTop: number;
  padBot: number;
  w: number;
  h: number;
  boxes: Record<string, { x: number; y: number; w: number; h: number }>;
  edges: { from: string; to: string; points: Point[] }[];
}
export interface Layout {
  key: string;
  w: number;
  h: number;
  boxes: Record<string, { x: number; y: number; w: number; h: number }>;
  edges: { from: string; to: string; points: Point[] }[];
  bands?: BandRect[];
  sublayouts?: Record<string, SubLayout>;
  at?: number;
  layers?: Record<string, number>;
  rowLimit?: number;
}

const METHOD = "make-no-mistakes sugiyama-compound v1";

export function sortedGraph(g: Graph): Graph {
  const by = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const sortNode = (n: Box): Box => {
    const out: Box = { id: n.id, w: n.w, h: n.h };
    if (n.group !== undefined && n.group !== "") out.group = n.group;
    if (n.headerH !== undefined) out.headerH = n.headerH;
    if (n.subdag !== undefined && n.subdag.nodes.length > 0) {
      out.subdag = {
        nodes: n.subdag.nodes
          .map((s) => ({ id: s.id, w: s.w, h: s.h }))
          .sort((p, q) => by(p.id, q.id)),
        edges: n.subdag.edges
          .map(([a, b]): [string, string] => [a, b])
          .sort((p, q) => by(p[0], q[0]) || by(p[1], q[1])),
      };
    }
    return out;
  };
  const out: Graph = {
    nodes: g.nodes.map(sortNode).sort((p, q) => by(p.id, q.id)),
    edges: g.edges
      .map(([a, b]): [string, string] => [a, b])
      .sort((p, q) => by(p[0], q[0]) || by(p[1], q[1])),
  };
  if (g.groupOrder && g.groupOrder.length > 0) out.groupOrder = [...g.groupOrder];
  return out;
}

export function graphKey(g: Graph): string {
  return `${METHOD} ${createHash("sha256").update(JSON.stringify(sortedGraph(g))).digest("hex")}`;
}

export function layoutInWorker(g: Graph, prev?: Layout): Promise<Layout> {
  const layers = prev?.key.startsWith(`${METHOD} `) ? prev.layers : undefined;
  const at = layers
    ? Object.fromEntries(Object.entries(prev!.boxes).map(([id, b]) => [id, { x: b.x, y: b.y }]))
    : undefined;
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./layout-worker.ts", import.meta.url), {
      workerData: {
        g,
        layers,
        at,
        edges: layers ? prev!.edges : undefined,
        rowLimit: layers ? prev!.rowLimit : undefined,
      },
      resourceLimits: { stackSizeMb: 64 },
    });
    w.once("message", (l: Layout) => resolve(l));
    w.once("error", reject);
    w.once("exit", (code) => code !== 0 && reject(new Error(`layout worker exited with ${code}`)));
  });
}

export class Layouts {
  private done = new Map<string, Layout>();
  private want = new Map<string, { key: string; graph: Graph }>();
  private failed = new Map<string, string>();
  private asked = new Map<string, string>();
  private running: { mode: string; key: string; at: number } | null = null;
  private compute: (g: Graph, prev?: Layout) => Promise<Layout>;
  private save: (done: Record<string, Layout>) => void;

  constructor(
    compute: (g: Graph, prev?: Layout) => Promise<Layout>,
    saved: Record<string, Layout> = {},
    save: (done: Record<string, Layout>) => void = () => {},
  ) {
    this.compute = compute;
    this.save = save;
    for (const [mode, l] of Object.entries(saved)) this.done.set(mode, l);
  }

  request(mode: string, graph: Graph): { layout: Layout | null; fresh: boolean; error?: string } {
    graph = sortedGraph(graph);
    const key = graphKey(graph);
    this.asked.set(mode, key);
    const have = this.done.get(mode) ?? null;
    if (have?.key === key) return { layout: have, fresh: true };
    if (this.failed.get(mode) === key) {
      return { layout: have, fresh: false, error: "layout failed; see the server log" };
    }
    if (this.running?.mode === mode && this.running.key === key) this.want.delete(mode);
    else this.want.set(mode, { key, graph });
    void this.pump();
    return { layout: have, fresh: false };
  }

  status(
    mode: string,
    now = Date.now(),
  ): {
    fresh: boolean;
    ageMs: number | null;
    runningMs: number | null;
    waiting: boolean;
    failed: boolean;
  } {
    const have = this.done.get(mode);
    const asked = this.asked.get(mode);
    return {
      fresh: have !== undefined && have.key === asked,
      ageMs: have?.at === undefined ? null : now - have.at,
      runningMs: this.running?.mode === mode ? now - this.running.at : null,
      waiting: this.want.has(mode),
      failed: asked !== undefined && this.failed.get(mode) === asked,
    };
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    const next = this.want.entries().next();
    if (next.done) return;
    const [mode, { key, graph }] = next.value;
    this.want.delete(mode);
    this.running = { mode, key, at: Date.now() };
    try {
      const l = await this.compute(graph, this.done.get(mode));
      this.done.set(mode, { ...l, key, at: Date.now() });
      this.save(Object.fromEntries(this.done));
    } catch (err) {
      console.error(`layout of ${mode} failed:`, err);
      this.failed.set(mode, key);
    } finally {
      this.running = null;
    }
    void this.pump();
  }
}
