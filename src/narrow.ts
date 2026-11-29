// Narrows a layered layout within the width of its widest packed row using
// monotonic Pool-Adjacent-Violators sweeps while preserving layer order,
// minimum horizontal spacing, and vertical edge lanes.

const NODE_NODE = 26;
const EDGE_NODE = 8;
const EDGE_EDGE = 8;
const SWEEPS = 8;

const W_LANE_LANE = 8;
const W_NODE_LANE = 2;
const W_NODE_NODE = 1;

interface Pt { x: number; y: number }
interface Section { id?: string; startPoint: Pt; endPoint: Pt; bendPoints?: Pt[] }
interface Kid { id: string; x: number; y: number; width: number; height: number }
interface Edge { id: string; sources: string[]; targets: string[]; sections?: Section[] }
interface Stop { o: number; off: number }

export function narrow(out: { children: Kid[]; edges: Edge[] }): { children: Kid[]; edges: Edge[] } {
  const kids = out.children;
  const byTop = kids.map((_, i) => i).sort((a, b) => kids[a].y - kids[b].y);
  const layer: number[] = new Array(kids.length);
  const top: number[] = [];
  const bot: number[] = [];
  for (const i of byTop) {
    const c = kids[i];
    const L = top.length - 1;
    if (L >= 0 && c.y < bot[L]) {
      layer[i] = L;
      bot[L] = Math.max(bot[L], c.y + c.height);
    } else {
      top.push(c.y);
      bot.push(c.y + c.height);
      layer[i] = L + 1;
    }
  }
  const nl = top.length;
  const mid = top.map((t, k) => (t + bot[k]) / 2);
  const x0 = kids.map((c) => c.x);
  const w = kids.map((c) => c.width);
  const isNode = kids.map(() => true);
  const index = new Map(kids.map((c, i) => [c.id, i]));
  const laneAt = new Map<string, number>();

  const lane = (k: number, x: number) => {
    const key = `${k} ${Math.round(x * 4)}`;
    let o = laneAt.get(key);
    if (o === undefined) {
      o = layer.length;
      layer.push(k);
      x0.push(x);
      w.push(0);
      isNode.push(false);
      laneAt.set(key, o);
    }
    return o;
  };

  const firstMidBelow = (y: number) => {
    let lo = 0, hi = nl;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (mid[m] < y) lo = m + 1;
      else hi = m;
    }
    return lo;
  };

  const stops: Stop[][] = out.edges.map((e) => {
    const s = index.get(e.sources[0])!;
    const t = index.get(e.targets[0])!;
    const st: Stop[] = [];
    for (const sec of e.sections ?? []) {
      const p = [sec.startPoint, ...(sec.bendPoints ?? []), sec.endPoint];
      st.push({ o: s, off: p[0].x - kids[s].x });
      for (let i = 1; i < p.length; i++) {
        if (Math.abs(p[i].x - p[i - 1].x) > 0.01) continue;
        const y1 = Math.min(p[i].y, p[i - 1].y);
        const y2 = Math.max(p[i].y, p[i - 1].y);
        const ks: number[] = [];
        for (let k = firstMidBelow(y1); k < nl && mid[k] <= y2; k++) {
          if (k !== layer[s] && k !== layer[t]) ks.push(k);
        }
        if (p[i].y < p[i - 1].y) ks.reverse();
        for (const k of ks) st.push({ o: lane(k, p[i].x), off: 0 });
      }
      st.push({ o: t, off: p[p.length - 1].x - kids[t].x });
    }
    return st;
  });

  const n = layer.length;
  const pieces: { o: number; myOff: number; itsOff: number; wt: number }[][] = Array.from(
    { length: n },
    () => [],
  );
  for (const st of stops) {
    for (let i = 1; i < st.length; i++) {
      const a = st[i - 1], b = st[i];
      const wt =
        isNode[a.o] && isNode[b.o]
          ? W_NODE_NODE
          : isNode[a.o] || isNode[b.o]
            ? W_NODE_LANE
            : W_LANE_LANE;
      pieces[a.o].push({ o: b.o, myOff: a.off, itsOff: b.off, wt });
      pieces[b.o].push({ o: a.o, myOff: b.off, itsOff: a.off, wt });
    }
  }

  const rows: number[][] = Array.from({ length: nl }, () => []);
  for (let o = 0; o < n; o++) rows[layer[o]].push(o);
  for (const r of rows) r.sort((a, b) => x0[a] - x0[b]);
  const sep = (a: number, b: number) =>
    isNode[a] && isNode[b] ? NODE_NODE : isNode[a] || isNode[b] ? EDGE_NODE : EDGE_EDGE;

  let width = 0;
  for (const r of rows) {
    let s = 0;
    for (let i = 0; i < r.length; i++) s += w[r[i]] + (i ? sep(r[i - 1], r[i]) : 0);
    width = Math.max(width, s);
  }
  let minX = Infinity, maxX = -Infinity;
  for (let o = 0; o < n; o++) {
    minX = Math.min(minX, x0[o]);
    maxX = Math.max(maxX, x0[o] + w[o]);
  }
  const scale = maxX > minX ? width / (maxX - minX) : 0;
  const x = new Float64Array(n);
  for (let o = 0; o < n; o++) x[o] = (x0[o] - minX) * scale;

  const placeRow = (r: number[], t: Float64Array, wt: Float64Array) => {
    const k = r.length;
    if (k === 0) return;
    const off = new Float64Array(k);
    for (let i = 1; i < k; i++) off[i] = off[i - 1] + w[r[i - 1]] + sep(r[i - 1], r[i]);
    const pv: number[] = [], pw: number[] = [], pn: number[] = [];
    for (let i = 0; i < k; i++) {
      let v = t[i] - off[i], vw = wt[i], cnt = 1;
      while (pv.length && pv[pv.length - 1] >= v) {
        const v2 = pv.pop()!, w2 = pw.pop()!;
        v = (v * vw + v2 * w2) / (vw + w2);
        vw += w2;
        cnt += pn.pop()!;
      }
      pv.push(v);
      pw.push(vw);
      pn.push(cnt);
    }
    const hi = width - (off[k - 1] + w[r[k - 1]]);
    for (let p = 0, i = 0; p < pv.length; p++) {
      const v = Math.min(hi, Math.max(0, pv[p]));
      for (let j = 0; j < pn[p]; j++, i++) x[r[i]] = v + off[i];
    }
  };

  for (const r of rows) {
    placeRow(r, Float64Array.from(r, (o) => x[o]), new Float64Array(r.length).fill(1));
  }
  for (let s = 0; s < SWEEPS; s++) {
    for (let q = 0; q < nl; q++) {
      const r = rows[s % 2 === 0 ? q : nl - 1 - q];
      const t = new Float64Array(r.length);
      const wt = new Float64Array(r.length);
      for (let i = 0; i < r.length; i++) {
        const o = r[i];
        if (pieces[o].length === 0) {
          t[i] = x[o];
          wt[i] = 0.01;
          continue;
        }
        const c = pieces[o]
          .map((p) => [x[p.o] + p.itsOff - p.myOff, p.wt])
          .sort((a, b) => a[0] - b[0]);
        let total = 0;
        for (const p of c) total += p[1];
        let acc = 0, j = 0;
        while (acc + c[j][1] < total / 2) acc += c[j++][1];
        t[i] = acc + c[j][1] === total / 2 && j + 1 < c.length
          ? (c[j][0] + c[j + 1][0]) / 2
          : c[j][0];
        wt[i] = total;
      }
      placeRow(r, t, wt);
    }
  }

  return {
    children: kids.map((c, i) => ({ id: c.id, x: x[i], y: c.y, width: c.width, height: c.height })),
    edges: out.edges.map((e, j) => {
      const st = stops[j];
      const bendPoints: Pt[] = [];
      for (let i = 1; i < st.length - 1; i++) {
        const o = st[i].o;
        bendPoints.push({ x: x[o], y: top[layer[o]] }, { x: x[o], y: bot[layer[o]] });
      }
      const a = st[0], b = st[st.length - 1];
      return {
        id: e.id,
        sources: e.sources,
        targets: e.targets,
        sections: st.length === 0 ? [] : [{
          id: `${e.id}s`,
          startPoint: { x: x[a.o] + a.off, y: kids[a.o].y + kids[a.o].height },
          endPoint: { x: x[b.o] + b.off, y: kids[b.o].y },
          bendPoints,
        }],
      };
    }),
  };
}
