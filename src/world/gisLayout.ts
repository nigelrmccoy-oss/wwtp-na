/**
 * GIS footprint snap — place process units on real OSM water / basin polygons
 * from public/geo bakes (© OpenStreetMap contributors, ODbL).
 *
 * Prioritises Waterloo + Kitchener where schematic trains previously sat on
 * pavement beside the real clarifier / aeration footprints.
 * v0.3.10: asphalt = process yard only; siteBounds = full WWTP; true OSM basins.
 */
import type { GeoFeature, PlantGeoPack } from './osmBake';
import footprintRegistry from '../data/footprints.json';

/** v0.3.16 footprint registry (scripts/footprint-roles.json → scripts/bakeFootprints.py). */
export type FootprintBasis = 'OSM-TAGGED' | 'SOURCE' | 'ESTIMATE';
export interface RegistryUnit {
  shape: 'cyl' | 'basin' | 'lanes' | 'building';
  basis: FootprintBasis;
  note: string;
  label?: string;
  lanes?: number;
  height?: number;
  /** Invented geometry (ESTIMATE): circles [x, z, r]; rects [x, z, width(E–W), depth(N–S)] in local metres. */
  synthetic?: { circles?: number[][]; rects?: number[][] };
  sources: string[];
  osm: { way: string; url: string; areaM2: number; ring: number[][] }[];
}
export interface RegistryPlant {
  plantWay: string;
  plantWayUrl: string;
  units: Record<string, RegistryUnit>;
  keepHeuristic: string[];
  notes: Record<string, string>;
  excluded: { way: string; reason: string }[];
  unmapped: string[];
  conflicts: string[];
}
const REGISTRY = (footprintRegistry as unknown as { plants: Record<string, RegistryPlant> }).plants;
export function footprintRegistryFor(plantId: string): RegistryPlant | null {
  return REGISTRY[plantId] ?? null;
}

export interface FootprintRing {
  ring: number[][];
  cx: number;
  cz: number;
  area: number;
  /** Axis-aligned bbox (legacy; prefer obb* / ring for meshing). */
  width: number;
  depth: number;
  /** Oriented bbox along yaw — closer to true footprint than AABB for rotated basins. */
  obbWidth: number;
  obbDepth: number;
  circularity: number;
  yaw: number;
  kind: 'clarifier' | 'basin' | 'other';
}

export interface GisUnitSnap {
  id: string;
  label: string;
  kind: 'cyl' | 'basin' | 'rect' | 'uv' | 'chlorine' | 'ditch';
  /** World X (local metres, same frame as geo bake). */
  x: number;
  z: number;
  yaw: number;
  /** Per-tank / basin count placed at this snap. */
  count: number;
  /**
   * True when the unit is NOT on a mapped OSM process footprint (placeholder / invented geometry).
   * The scene suffixes the label with "(est.)" and HoverTip shows estimateNote.
   */
  estimated?: boolean;
  estimateNote?: string;
  /**
   * v0.3.16: footprint provenance for HoverTip — OSM way(s), basis (OSM-TAGGED / SOURCE /
   * ESTIMATE) and the public document that places the unit.
   */
  sourceNote?: string;
  /** Footprints are real building outlines → extrude as a roofed building (not an open tank). */
  building?: boolean;
  buildingHeightM?: number;
  /** Real footprint size hints (metres). */
  radiusM?: number;
  widthM?: number;
  depthM?: number;
  footprints: FootprintRing[];
}

export interface GisLayoutResult {
  used: boolean;
  snaps: GisUnitSnap[];
  /**
   * Asphalt process yard only — process footprint AABB ∪ headworks/UV/solids + ~50 m margin.
   * Not the full WWTP landuse polygon (that is siteBounds).
   */
  pad: { cx: number; cz: number; w: number; d: number; yaw: number } | null;
  /** Full WWTP amenity footprint (grass/gravel/landuse context; camera/minimap). */
  siteBounds: { cx: number; cz: number; w: number; d: number } | null;
  /** Natural waterway/pond rings for terrain carve (excludes process basins/clarifiers). */
  waterMasks: FootprintRing[];
  outfallHint: { x: number; z: number; yaw: number } | null;
  pipingHints: { x0: number; z0: number; x1: number; z1: number }[];
  summary: string;
}

function polygonArea(ring: number[][]): number {
  let a = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return Math.abs(a) * 0.5;
}

/** Area-weighted polygon centroid (vertex mean is biased by uneven OSM node spacing). */
function centroid(ring: number[][]): { x: number; z: number } {
  let a = 0;
  let x = 0;
  let z = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const c = ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    a += c;
    x += (ring[i][0] + ring[i + 1][0]) * c;
    z += (ring[i][1] + ring[i + 1][1]) * c;
  }
  if (Math.abs(a) > 1e-6) return { x: x / (3 * a), z: z / (3 * a) };
  // Degenerate ring: vertex mean
  x = 0;
  z = 0;
  const n = Math.max(1, ring.length - 1);
  for (let i = 0; i < n; i++) {
    x += ring[i][0];
    z += ring[i][1];
  }
  return { x: x / n, z: z / n };
}

function perimeter(ring: number[][]): number {
  let p = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const dx = ring[i + 1][0] - ring[i][0];
    const dz = ring[i + 1][1] - ring[i][1];
    p += Math.hypot(dx, dz);
  }
  return p;
}

function bbox(ring: number[][]): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of ring) {
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minZ = Math.min(minZ, p[1]);
    maxZ = Math.max(maxZ, p[1]);
  }
  return { minX, maxX, minZ, maxZ };
}

function majorAxisYaw(ring: number[][]): number {
  const c = centroid(ring);
  let xx = 0;
  let xz = 0;
  let zz = 0;
  const n = Math.max(1, ring.length - 1);
  for (let i = 0; i < n; i++) {
    const dx = ring[i][0] - c.x;
    const dz = ring[i][1] - c.z;
    xx += dx * dx;
    xz += dx * dz;
    zz += dz * dz;
  }
  return 0.5 * Math.atan2(2 * xz, xx - zz);
}

/** Project ring onto yaw axes → oriented width (along yaw) / depth (perp). */
function orientedExtents(ring: number[][], yaw: number, cx: number, cz: number): { w: number; d: number } {
  const cos = Math.cos(-yaw);
  const sin = Math.sin(-yaw);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  const n = Math.max(1, ring.length - 1);
  for (let i = 0; i < n; i++) {
    const dx = ring[i][0] - cx;
    const dz = ring[i][1] - cz;
    const u = dx * cos - dz * sin;
    const v = dx * sin + dz * cos;
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  return { w: Math.max(1, maxU - minU), d: Math.max(1, maxV - minV) };
}

export function classifyFootprint(ring: number[][]): FootprintRing | null {
  if (ring.length < 3) return null;
  const area = polygonArea(ring);
  if (area < 80 || area > 80000) return null;
  const per = perimeter(ring);
  if (per < 20) return null;
  const circ = (4 * Math.PI * area) / (per * per);
  const b = bbox(ring);
  const width = b.maxX - b.minX;
  const depth = b.maxZ - b.minZ;
  const c = centroid(ring);
  let kind: FootprintRing['kind'] = 'other';
  // High circularity → clarifier tanks; elongated / large rectangles → aeration basins
  if (circ >= 0.82 && Math.abs(width - depth) / Math.max(width, depth) < 0.35) {
    kind = 'clarifier';
  } else if (area >= 800 && (width > 25 || depth > 25)) {
    kind = 'basin';
  } else if (circ >= 0.7 && area >= 200) {
    kind = 'clarifier';
  }
  const yaw = majorAxisYaw(ring);
  const obb = orientedExtents(ring, yaw, c.x, c.z);
  return {
    ring,
    cx: c.x,
    cz: c.z,
    area,
    width,
    depth,
    obbWidth: obb.w,
    obbDepth: obb.d,
    circularity: circ,
    yaw,
    kind,
  };
}

function wwtpBounds(pack: PlantGeoPack): { minX: number; maxX: number; minZ: number; maxZ: number } | null {
  for (const f of pack.geojson.features) {
    if (f.properties.kind !== 'wwtp' || f.geometry.type !== 'Polygon') continue;
    const ring = f.geometry.coordinates[0] as number[][];
    return bbox(ring);
  }
  return null;
}

function wwtpRing(pack: PlantGeoPack): number[][] | null {
  for (const f of pack.geojson.features) {
    if (f.properties.kind === 'wwtp' && f.geometry.type === 'Polygon') return f.geometry.coordinates[0] as number[][];
  }
  return null;
}

function inside(b: { minX: number; maxX: number; minZ: number; maxZ: number }, x: number, z: number, pad = 40): boolean {
  return x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad;
}

function clusterByX(items: FootprintRing[], gap = 80): FootprintRing[][] {
  const sorted = [...items].sort((a, b) => a.cx - b.cx);
  const groups: FootprintRing[][] = [];
  for (const it of sorted) {
    const last = groups[groups.length - 1];
    if (!last || Math.abs(it.cx - last[last.length - 1].cx) > gap) groups.push([it]);
    else last.push(it);
  }
  return groups;
}

function meanYaw(items: FootprintRing[]): number {
  if (!items.length) return 0;
  return items.reduce((s, f) => s + f.yaw, 0) / items.length;
}

function connectChain(points: { x: number; z: number }[]): GisLayoutResult['pipingHints'] {
  const out: GisLayoutResult['pipingHints'] = [];
  for (let i = 0; i < points.length - 1; i++) {
    out.push({ x0: points[i].x, z0: points[i].z, x1: points[i + 1].x, z1: points[i + 1].z });
  }
  return out;
}

/** Known-bad OSM water polys that flood / mis-snap process units (centroid ≈). */
const WATER_DENYLIST: Record<string, { cx: number; cz: number; tol?: number }[]> = {
  // Kitchener: NE pond/oxbow mis-typed as a giant clarifier (~3701 m², circ~0.85)
  kitchener: [{ cx: 323.5, cz: 165.1, tol: 12 }],
};

function isDenied(plantId: string, cx: number, cz: number): boolean {
  const list = WATER_DENYLIST[plantId];
  if (!list) return false;
  return list.some((d) => Math.hypot(cx - d.cx, cz - d.cz) <= (d.tol ?? 15));
}

function makeRectBasin(cx: number, cz: number, hw: number, hd: number, yaw: number): FootprintRing {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const local = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
    [-hw, -hd],
  ];
  const ring = local.map(([u0, v0]) => [cx + cos * u0 - sin * v0, cz + sin * u0 + cos * v0]);
  return {
    ring,
    cx,
    cz,
    area: hw * 2 * hd * 2,
    width: hw * 2,
    depth: hd * 2,
    obbWidth: hw * 2,
    obbDepth: hd * 2,
    circularity: 0.35,
    yaw,
    kind: 'basin',
  };
}

/** OSM carriageway width (m) by highway class — shared with osmBake road meshes. */
export function roadWidth(highway: string | null | undefined): number {
  if (!highway) return 4;
  if (/motorway|trunk/.test(highway)) return 10;
  if (/primary|secondary/.test(highway)) return 7;
  if (/tertiary|residential|unclassified/.test(highway)) return 5;
  if (/service|track|path|footway|cycleway/.test(highway)) return 2.8;
  return 4.5;
}

function pointInRing(x: number, z: number, ring: number[][]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function segsCross(a: number[], b: number[], c: number[], d: number[]): boolean {
  const o = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Do two simple polygons (closed rings) overlap — vertex containment or edge crossing. */
function ringsOverlap(a: number[][], b: number[][]): boolean {
  for (const p of a) if (pointInRing(p[0], p[1], b)) return true;
  for (const p of b) if (pointInRing(p[0], p[1], a)) return true;
  for (let i = 0; i < a.length - 1; i++)
    for (let j = 0; j < b.length - 1; j++) if (segsCross(a[i], a[i + 1], b[j], b[j + 1])) return true;
  return false;
}

function rectRing(cx: number, cz: number, hw: number, hd: number, yaw: number): number[][] {
  return makeRectBasin(cx, cz, hw, hd, yaw).ring;
}

type Box = { minX: number; maxX: number; minZ: number; maxZ: number };

/**
 * Real-world obstacles for estimated (non-OSM) unit placement: mapped buildings, roads/paths
 * (by carriageway width), mapped process footprints / already-placed units, and the WWTP
 * fence (the man_made=wastewater_plant polygon). Fences, rail and gates are not in the bake,
 * so the plant polygon edge stands in for the fence line.
 */
class SiteObstacles {
  readonly polys: { ring: number[][]; box: Box }[] = [];
  readonly roads: { a: number[]; b: number[]; hw: number; box: Box }[] = [];
  constructor(
    pack: PlantGeoPack,
    readonly fence: number[][] | null,
    near: Box,
  ) {
    const touches = (b: Box) => b.maxX > near.minX && b.minX < near.maxX && b.maxZ > near.minZ && b.minZ < near.maxZ;
    for (const f of pack.geojson.features as GeoFeature[]) {
      const k = f.properties.kind;
      if (k === 'building' && f.geometry.type === 'Polygon') {
        const ring = f.geometry.coordinates[0] as number[][];
        const box = bbox(ring);
        if (touches(box)) this.polys.push({ ring, box });
      } else if (k === 'road' && f.geometry.type === 'LineString') {
        const c = f.geometry.coordinates as number[][];
        const hw = roadWidth(f.properties.highway) / 2;
        for (let i = 0; i < c.length - 1; i++) {
          const box = {
            minX: Math.min(c[i][0], c[i + 1][0]),
            maxX: Math.max(c[i][0], c[i + 1][0]),
            minZ: Math.min(c[i][1], c[i + 1][1]),
            maxZ: Math.max(c[i][1], c[i + 1][1]),
          };
          if (touches(box)) this.roads.push({ a: c[i], b: c[i + 1], hw, box });
        }
      }
    }
  }
  /** 40 m spatial hash over polys/roads so rectClear only tests local obstacles. */
  private static readonly CELL = 40;
  private grid: Map<string, { polys: number[]; roads: number[] }> | null = null;
  private keyRange(b: Box): string[] {
    const C = SiteObstacles.CELL;
    const out: string[] = [];
    for (let i = Math.floor(b.minX / C); i <= Math.floor(b.maxX / C); i++)
      for (let j = Math.floor(b.minZ / C); j <= Math.floor(b.maxZ / C); j++) out.push(`${i},${j}`);
    return out;
  }
  private index(): Map<string, { polys: number[]; roads: number[] }> {
    if (this.grid) return this.grid;
    const g = new Map<string, { polys: number[]; roads: number[] }>();
    const cell = (k: string) => {
      let c = g.get(k);
      if (!c) g.set(k, (c = { polys: [], roads: [] }));
      return c;
    };
    this.polys.forEach((p, i) => this.keyRange(p.box).forEach((k) => cell(k).polys.push(i)));
    this.roads.forEach((r, i) => {
      const m = r.hw + 20;
      this.keyRange({ minX: r.box.minX - m, maxX: r.box.maxX + m, minZ: r.box.minZ - m, maxZ: r.box.maxZ + m }).forEach((k) => cell(k).roads.push(i));
    });
    return (this.grid = g);
  }
  addRing(ring: number[][]): void {
    this.polys.push({ ring, box: bbox(ring) });
    this.grid = null;
  }
  addRect(cx: number, cz: number, hw: number, hd: number, yaw = 0): void {
    this.addRing(rectRing(cx, cz, hw, hd, yaw));
  }
  /** Rectangle (centre, half sizes, yaw) is on clear ground inside the fence. */
  rectClear(cx: number, cz: number, hw: number, hd: number, yaw: number, margin = 6, fenceMargin = 10, roadMargin = 6): boolean {
    const r = rectRing(cx, cz, hw + margin, hd + margin, yaw);
    const rb = bbox(r);
    const g = this.index();
    const pi = new Set<number>();
    const ri = new Set<number>();
    for (const k of this.keyRange(rb)) {
      const c = g.get(k);
      if (!c) continue;
      c.polys.forEach((i) => pi.add(i));
      c.roads.forEach((i) => ri.add(i));
    }
    for (const i of pi) {
      const p = this.polys[i];
      if (p.box.maxX < rb.minX || p.box.minX > rb.maxX || p.box.maxZ < rb.minZ || p.box.minZ > rb.maxZ) continue;
      if (ringsOverlap(r, p.ring)) return false;
    }
    for (const i of ri) {
      const rd = this.roads[i];
      // v0.3.13: clearance is measured from the carriageway edge, not the centreline. Public
      // roads get the full unit margin; on-site service drives / paths / cycleways (≤2.8 m wide,
      // which a headworks or UV building normally fronts) get roadMargin — never overlap.
      // v0.3.13: est. boxes use 6 m (roof overhang + measurement slack keeps the drawn building
      // ≥4 m off the carriageway edge; QA measured Galt headworks at 3.8 m with the old 4 m).
      const minor = rd.hw <= 1.4 + 1e-6;
      const m = rd.hw + (minor ? roadMargin : Math.max(margin, roadMargin));
      const rr = rectRing(cx, cz, hw + m, hd + m, yaw);
      const b = bbox(rr);
      if (rd.box.maxX < b.minX || rd.box.minX > b.maxX || rd.box.maxZ < b.minZ || rd.box.minZ > b.maxZ) continue;
      if (pointInRing(rd.a[0], rd.a[1], rr) || pointInRing(rd.b[0], rd.b[1], rr)) return false;
      for (let i = 0; i < rr.length - 1; i++) if (segsCross(rr[i], rr[i + 1], rd.a, rd.b)) return false;
    }
    if (this.fence) {
      const fr = rectRing(cx, cz, hw + fenceMargin, hd + fenceMargin, yaw);
      for (const p of fr) if (!pointInRing(p[0], p[1], this.fence)) return false;
      for (let i = 0; i < fr.length - 1; i++)
        for (let j = 0; j < this.fence.length - 1; j++) if (segsCross(fr[i], fr[i + 1], this.fence[j], this.fence[j + 1])) return false;
    }
    return true;
  }
}

/**
 * Clear spot for an hw×hd box that minimises `score` over every ring/angle sample within
 * rMin…rMax of the anchor (placeClearBox stops at the first ring; this looks at all of them).
 */
function bestClearBox(
  obs: SiteObstacles,
  anchor: { x: number; z: number },
  hw: number,
  hd: number,
  rMin: number,
  rMax: number,
  margin: number,
  fenceMargin: number,
  score: (x: number, z: number) => number,
): { x: number; z: number } | null {
  let best: { x: number; z: number; s: number } | null = null;
  for (let r = rMin; r <= rMax; r += 2) {
    const n = Math.max(24, Math.round((2 * Math.PI * r) / 2.5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const x = anchor.x + Math.cos(a) * r;
      const z = anchor.z + Math.sin(a) * r;
      const sc = score(x, z);
      if (best && sc >= best.s) continue;
      if (obs.rectClear(x, z, hw, hd, 0, margin, fenceMargin)) best = { x, z, s: sc };
    }
  }
  return best ? { x: best.x, z: best.z } : null;
}

/** Clearance ladder for estimated boxes: full 15 m first, tighter fence inset, then relax. */
const EST_CLEAR_STEPS: [number, number][] = [
  [15, 8],
  [15, 3],
  [12, 3],
  [10, 3],
  [8, 3],
  [5, 3],
];

/** Ring-search clear ground for a w×d building near an anchor (nearest clear spot wins). */
function placeClearBox(
  obs: SiteObstacles,
  anchor: { x: number; z: number },
  hw: number,
  hd: number,
  rMin: number,
  rMax: number,
  prefer: number | null = null,
  margin = 5,
  fenceMargin = 8,
): { x: number; z: number } | null {
  const base = prefer ?? 0;
  for (let r = rMin; r <= rMax; r += 4) {
    const n = Math.max(12, Math.round((2 * Math.PI * r) / 6));
    for (let k = 0; k < n; k++) {
      const off = Math.ceil(k / 2) * ((2 * Math.PI) / n) * (k % 2 ? 1 : -1);
      const a = base + off;
      const x = anchor.x + Math.cos(a) * r;
      const z = anchor.z + Math.sin(a) * r;
      if (obs.rectClear(x, z, hw, hd, 0, margin, fenceMargin)) return { x, z };
    }
  }
  return null;
}

/**
 * Build GIS-snapped unit placements for a plant. Returns used=false when the
 * bake lacks enough on-site water footprints (caller falls back to schematic).
 */
/**
 * Digesters that OSM maps only as arcs of an untagged compound building outline.
 *
 * Kitchener WWTP (way 515109518, `building=yes`, 93 vertices live / 48 in the bake) traces the
 * solids area as ONE polygon: four round tank walls joined by the digester/boiler building. There
 * is no man_made=storage_tank tag anywhere on site, so the storage-tank rule above finds nothing.
 * Least-squares circles fitted to the way's own vertices (v0.3.13 QA, scripts in the PR body):
 *   dome E  centre (-246.06, -194.47) m, r 15.58 m (d 31.2 m, 762 m²), RMS 0.003 m over 328° of arc
 *   dome W  centre (-275.09, -174.24) m, r 15.80 m (d 31.6 m, 784 m²), RMS 0.003 m over 305° of arc
 * Esri World Imagery shows both as domed/membrane-roofed tanks beside the boiler building, and the
 * Region's TM2/TM7 give 2 primary digesters, 16,490 m³ at 10.9 m SWD → 756 m² (d 31.0 m) each.
 * (The two bigger, ribbed tanks on the west end of the same way carry rake bridges — clarifiers /
 * thickeners — and are deliberately not used.) Coordinates are bake metres (same frame as the geo pack).
 */
const ARC_DIGESTERS: Record<string, { wayId: number; tanks: { cx: number; cz: number; r: number }[] }> = {
  kitchener: {
    wayId: 515109518,
    tanks: [
      { cx: -246.06, cz: -194.47, r: 15.58 },
      { cx: -275.09, cz: -174.24, r: 15.8 },
    ],
  },
};

/** Ring (closed, 72 vertices on the circle) for a fitted tank. */
function circleRing(cx: number, cz: number, r: number): number[][] {
  const n = 72;
  const ring: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    ring.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  ring.push(ring[0].slice());
  return ring;
}

/** True when ≥ minVerts vertices of some mapped building lie within tol m of the fitted circle. */
function circleSupportedByBuilding(pack: PlantGeoPack, t: { cx: number; cz: number; r: number }, minVerts = 8, tol = 0.15): boolean {
  for (const f of pack.geojson.features as GeoFeature[]) {
    if (f.properties.kind !== 'building' || f.geometry.type !== 'Polygon') continue;
    const ring = f.geometry.coordinates[0] as number[][];
    let n = 0;
    for (const p of ring) if (Math.abs(Math.hypot(p[0] - t.cx, p[1] - t.cz) - t.r) <= tol) n++;
    if (n >= minVerts) return true;
  }
  return false;
}

export function buildGisLayout(
  pack: PlantGeoPack | null,
  plantId: string,
  counts: {
    primary: number;
    secondary: number;
    aeration: number;
    hasPrimary: boolean;
    hasOxidationDitch: boolean;
    disinfection: 'uv' | 'chlorine' | 'none';
    uvBanks: number;
    chlorineChannels: number;
    /** research.process includes anaerobic_digestion → snap OSM storage tanks as digesters. */
    hasDigestion?: boolean;
  },
): GisLayoutResult {
  const empty: GisLayoutResult = {
    used: false,
    snaps: [],
    pad: null,
    siteBounds: null,
    waterMasks: [],
    outfallHint: null,
    pipingHints: [],
    summary: 'schematic (no GIS footprints)',
  };
  if (!pack || plantId === 'farm-septic') return empty;

  const bounds = wwtpBounds(pack);
  if (!bounds) return empty;

  const footprints: FootprintRing[] = [];
  const waterMasks: FootprintRing[] = [];
  const waterwayTips: { x: number; z: number }[] = [];

  for (const f of pack.geojson.features as GeoFeature[]) {
    const kind = f.properties.kind;
    if ((kind === 'water' || kind === 'waterway') && f.geometry.type === 'Polygon') {
      const ring = f.geometry.coordinates[0] as number[][];
      const fp = classifyFootprint(ring);
      if (!fp) continue;
      if (isDenied(plantId, fp.cx, fp.cz)) continue;
      // Carve masks: natural waterways / ponds only. Process clarifiers & basins
      // already have mesh floors — carving them leaves floating water sheets.
      if (fp.kind === 'other') waterMasks.push(fp);
      if (!inside(bounds, fp.cx, fp.cz, 60)) continue;
      if (fp.kind === 'clarifier' || fp.kind === 'basin') footprints.push(fp);
    }
    if (kind === 'waterway' && f.geometry.type === 'LineString') {
      const coords = f.geometry.coordinates as number[][];
      if (coords.length < 2) continue;
      const tip = coords[coords.length - 1];
      if (inside(bounds, tip[0], tip[1], 120)) waterwayTips.push({ x: tip[0], z: tip[1] });
    }
  }

  let clarifiers = footprints
    .filter((f) => f.kind === 'clarifier')
    .sort((a, b) => a.area - b.area);
  let basins = footprints
    .filter((f) => f.kind === 'basin')
    .sort((a, b) => b.area - a.area);

  // Basin-only plants (e.g. Woodward / Ashbridges bakes): promote smaller basins
  // to clarifier slots so we still place circular-ish tanks at real footprints.
  if (clarifiers.length === 0 && basins.length >= 3) {
    const byArea = [...basins].sort((a, b) => a.area - b.area);
    const promoteN = Math.min(
      (counts.primary + counts.secondary) || 4,
      Math.max(2, Math.floor(byArea.length * 0.55)),
    );
    clarifiers = byArea.slice(0, promoteN).map((f) => ({ ...f, kind: 'clarifier' as const }));
    const promoted = new Set(clarifiers.map((f) => `${f.cx.toFixed(1)},${f.cz.toFixed(1)}`));
    basins = basins.filter((f) => !promoted.has(`${f.cx.toFixed(1)},${f.cz.toFixed(1)}`));
  }

  // Need a meaningful set — Waterloo/Kitchener have 4+ circular + basins
  const reg = footprintRegistryFor(plantId);
  if (clarifiers.length + basins.length < 2 && !reg) {
    return { ...empty, waterMasks, summary: 'schematic (sparse water footprints)' };
  }

  const snaps: GisUnitSnap[] = [];

  // Split clarifiers into primary (smaller) vs secondary (larger) when both exist.
  // v0.3.16: Kitchener's rectangular primaries come from the footprint registry (EA Fig. 2-1),
  // replacing the v0.3.12 synthetic 45×18 m bank.
  let primaryFs: FootprintRing[] = [];
  let secondaryFs: FootprintRing[] = [];
  if (counts.hasPrimary && clarifiers.length >= 2) {
    const mid = Math.ceil(clarifiers.length / 2);
    // Prefer smaller half as primary when size contrast is clear
    const sorted = [...clarifiers].sort((a, b) => a.area - b.area);
    const small = sorted.slice(0, Math.min(counts.primary || mid, sorted.length));
    const large = sorted.slice(small.length);
    // If areas are similar, split by X clusters (west primary, east secondary — common NA layout)
    const areasSimilar =
      large.length && small.length
        ? large[0].area / Math.max(small[small.length - 1].area, 1) < 1.35
        : true;
    if (areasSimilar && clarifiers.length >= 4) {
      const clusters = clusterByX(clarifiers, 90);
      if (clusters.length >= 2) {
        primaryFs = clusters[0].slice(0, counts.primary || clusters[0].length);
        secondaryFs = clusters
          .slice(1)
          .flat()
          .slice(0, counts.secondary || 99);
      } else {
        primaryFs = small.slice(0, counts.primary);
        secondaryFs = large.slice(0, counts.secondary);
      }
    } else {
      primaryFs = small.slice(0, counts.primary);
      secondaryFs = (large.length ? large : sorted.slice(small.length)).slice(0, counts.secondary);
    }
  } else {
    secondaryFs = clarifiers.slice(0, counts.secondary || clarifiers.length);
  }

  // Use real OSM basins — do NOT invent splits to force schematic aeration counts.
  // Exception: Waterloo (and similar non-KIT) may merge twin tanks into one poly.
  let aerationFs = basins.slice(0, Math.max(1, basins.length));
  if (counts.aeration > 0) {
    aerationFs = basins.slice(0, Math.max(1, Math.min(counts.aeration, basins.length)));
  }
  // v0.3.11: no forced 1→N rectangle split (it drew OBB slices ~1.9× the real L-shaped
  // Waterloo footprint). Twin tanks that OSM merged into one polygon stay one true-ring basin.

  const siteCx = (bounds.minX + bounds.maxX) / 2;
  const siteCz = (bounds.minZ + bounds.maxZ) / 2;
  const fence = wwtpRing(pack);
  const obs = new SiteObstacles(pack, fence, {
    minX: bounds.minX - 60,
    maxX: bounds.maxX + 60,
    minZ: bounds.minZ - 60,
    maxZ: bounds.maxZ + 60,
  });
  // Every mapped process footprint is an obstacle for estimated units.
  for (const f of footprints) obs.addRing(f.ring);

  // Anaerobic digesters: OSM man_made=storage_tank rings inside the plant fence (Waterloo
  // ways 799495393/799495394). Footprint-backed → true ring, real size, not estimated.
  const digesterFs: FootprintRing[] = [];
  if (counts.hasDigestion && fence) {
    for (const f of pack.geojson.features as GeoFeature[]) {
      if (f.properties.kind !== 'building' || f.geometry.type !== 'Polygon') continue;
      if (f.properties.man_made !== 'storage_tank' && f.properties.building !== 'storage_tank') continue;
      const ring = f.geometry.coordinates[0] as number[][];
      const fp = classifyFootprint(ring);
      if (!fp || fp.circularity < 0.85 || fp.area < 300 || fp.area > 3000) continue;
      if (!pointInRing(fp.cx, fp.cz, fence)) continue;
      digesterFs.push({ ...fp, kind: 'clarifier' });
    }
  }

  // No storage-tank tags (Kitchener): use the circles mapped inside the untagged compound building
  // way, but only while the bake still holds vertices lying on each fitted circle.
  const arcCfg = ARC_DIGESTERS[plantId];
  if (counts.hasDigestion && fence && !digesterFs.length && arcCfg) {
    for (const t of arcCfg.tanks) {
      if (!circleSupportedByBuilding(pack, t)) continue;
      const fp = classifyFootprint(circleRing(t.cx, t.cz, t.r));
      if (!fp) continue;
      if (!pointInRing(fp.cx, fp.cz, fence)) continue;
      // True-scale circle: centroid is the fitted centre, area is exactly πr².
      digesterFs.push({ ...fp, cx: t.cx, cz: t.cz, area: Math.PI * t.r * t.r, kind: 'clarifier' });
    }
  }

  // v0.3.13: mapped digesters are obstacles too, so est. headworks/UV/solids keep their clearance from them.
  for (const f of digesterFs) obs.addRing(f.ring);

  for (const f of primaryFs) if (f.circularity < 0.7) obs.addRing(f.ring);

  if (primaryFs.length && counts.hasPrimary) {
    const c = centroidOf(primaryFs);
    const rectPrimary = primaryFs.every((f) => f.circularity < 0.7);
    snaps.push({
      id: 'primary',
      label: 'Primary Clarifiers',
      kind: rectPrimary ? 'basin' : 'cyl',
      x: c.x,
      z: c.z,
      yaw: meanYaw(primaryFs),
      count: primaryFs.length,
      radiusM: rectPrimary ? undefined : avgRadius(primaryFs),
      widthM: rectPrimary ? Math.max(...primaryFs.map((f) => f.obbWidth)) : undefined,
      depthM: rectPrimary ? Math.max(...primaryFs.map((f) => f.obbDepth)) : undefined,
      footprints: primaryFs,
    });
  }

  if (aerationFs.length && !counts.hasOxidationDitch) {
    const c = centroidOf(aerationFs);
    snaps.push({
      id: 'aeration',
      label: 'Aeration Basins',
      kind: 'basin',
      x: c.x,
      z: c.z,
      yaw: meanYaw(aerationFs),
      count: aerationFs.length,
      widthM: Math.max(...aerationFs.map((f) => f.obbWidth)),
      depthM: Math.max(...aerationFs.map((f) => f.obbDepth)),
      footprints: aerationFs,
    });
  } else if (counts.hasOxidationDitch && basins[0]) {
    snaps.push({
      id: 'primary',
      label: 'Oxidation Ditch',
      kind: 'ditch',
      x: basins[0].cx,
      z: basins[0].cz,
      yaw: basins[0].yaw,
      count: 1,
      widthM: basins[0].width,
      depthM: basins[0].depth,
      footprints: [basins[0]],
    });
  }

  if (secondaryFs.length) {
    const c = centroidOf(secondaryFs);
    snaps.push({
      id: 'secondary',
      label: 'Secondary Clarifiers',
      kind: 'cyl',
      x: c.x,
      z: c.z,
      yaw: meanYaw(secondaryFs),
      count: secondaryFs.length,
      radiusM: avgRadius(secondaryFs),
      footprints: secondaryFs,
    });
  }

  if (digesterFs.length) {
    const c = centroidOf(digesterFs);
    snaps.push({
      id: 'digesters',
      label: 'Anaerobic Digesters',
      kind: 'cyl',
      x: c.x,
      z: c.z,
      yaw: 0,
      count: digesterFs.length,
      radiusM: avgRadius(digesterFs),
      footprints: digesterFs,
    });
  }

  // Unused / standby clarifiers (e.g. KIT south ~885 m² tanks) — keep visible + labelled.
  // v0.3.13: key on every footprint handed to primary/secondary (not just circular ones) —
  // Ashbridges Bay promotes low-circularity basins to clarifier slots, and skipping those
  // re-listed the same two 2753 m² tanks as "standby", stacking duplicate meshes under the real
  // primaries (hover then picked the wrong unit). Synthetic KIT rect primaries never share a
  // key with a mapped clarifier, so they are harmless here.
  const usedClarKeys = new Set([...primaryFs, ...secondaryFs].map((f) => `${f.cx.toFixed(1)},${f.cz.toFixed(1)}`));
  const unusedClar = clarifiers.filter((f) => !usedClarKeys.has(`${f.cx.toFixed(1)},${f.cz.toFixed(1)}`));
  if (unusedClar.length) {
    const c = centroidOf(unusedClar);
    snaps.push({
      id: 'clarifiers-standby',
      label: `Clarifiers (standby · ${unusedClar.length})`,
      kind: 'cyl',
      x: c.x,
      z: c.z,
      yaw: meanYaw(unusedClar),
      count: unusedClar.length,
      radiusM: avgRadius(unusedClar),
      footprints: unusedClar,
    });
  }

  if (reg) applyRegistryTanks(snaps, reg, obs);

  // Full WWTP amenity bounds — grass/gravel/landuse context (NOT asphalt).
  const siteBounds = {
    cx: siteCx,
    cz: siteCz,
    w: Math.max(80, (bounds.maxX - bounds.minX) * 0.98),
    d: Math.max(60, (bounds.maxZ - bounds.minZ) * 0.98),
  };

  // Headworks / UV / solids: park beside the process cluster (not full WWTP corners).
  const processPts = snaps.filter((s) => s.id !== 'digesters').flatMap((s) =>
    s.footprints.length
      ? s.footprints.map((f) => ({ x: f.cx, z: f.cz }))
      : [{ x: s.x, z: s.z }],
  );
  if (processPts.length) {
    const xs = processPts.map((p) => p.x);
    const zs = processPts.map((p) => p.z);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const midZ = (minZ + maxZ) / 2;
    let headX = minX - 36;
    let headZ = midZ;
    // Headworks box is 16×12 m; keep it off mapped buildings/roads/tanks and inside the fence.
    // v0.3.13: ≥15 m clear of every mapped unit/building (v0.3.12 used 5 m, which left WAT's
    // est. headworks ~6 m from Primary #3). Relax only if no 15 m spot exists inside the fence.
    const HEAD_CLEAR_M = 15;
    if (!obs.rectClear(headX, headZ, 8, 6, 0, HEAD_CLEAR_M, 8)) {
      // Upstream of the primaries (away from aeration), else of the westernmost unit.
      const pri = snaps.find((s) => s.id === 'primary');
      const aerS = snaps.find((s) => s.id === 'aeration');
      const anchor = pri ? { x: pri.x, z: pri.z } : { x: minX, z: midZ };
      const away = pri && aerS ? Math.atan2(pri.z - aerS.z, pri.x - aerS.x) : Math.PI;
      // v0.3.13 QA: the nearest-ring search kept 15 m but stretched WAT's feed from 24.6 to
      // 89 m. Score every clear spot by the gap to the nearest primary tank (feed length), with a
      // small bias to the upstream side, and take the best at the strictest clearance available.
      const feedTanks = pri?.footprints.length ? pri.footprints : null;
      const feedGap = (x: number, z: number): number => {
        const gap = feedTanks
          ? Math.min(...feedTanks.map((f) => Math.hypot(f.cx - x, f.cz - z) - Math.sqrt(f.area / Math.PI)))
          : Math.hypot(anchor.x - x, anchor.z - z);
        const dev = Math.abs(Math.atan2(Math.sin(Math.atan2(z - anchor.z, x - anchor.x) - away), Math.cos(Math.atan2(z - anchor.z, x - anchor.x) - away)));
        return gap + dev * 4;
      };
      // Fence inset 3 m at every step: a short feed matters more than a wider fence strip.
      for (const [margin, fenceMargin] of EST_CLEAR_STEPS.filter(([m, f]) => f === 3 && m <= HEAD_CLEAR_M)) {
        const hp = bestClearBox(obs, anchor, 8, 6, 12, 160, margin, fenceMargin, feedGap);
        if (hp) {
          headX = hp.x;
          headZ = hp.z;
          break;
        }
      }
    }
    obs.addRect(headX, headZ, 8, 6);
    snaps.unshift({
      id: 'headworks',
      label: 'Headworks',
      kind: 'rect',
      x: headX,
      z: headZ,
      yaw: 0,
      count: 1,
      footprints: [],
      estimated: true,
      estimateNote: 'Estimated placement, not from OSM — schematic headworks building placed upstream of the process train.',
    });

    const sec = snaps.find((s) => s.id === 'secondary');
    const aer = snaps.find((s) => s.id === 'aeration');
    const dis = placeDisinfection(obs, sec, aer ? { x: aer.x, z: aer.z } : null, { x: maxX, z: midZ });
    obs.addRect(dis.x, dis.z, 10, 6);
    if (counts.disinfection === 'uv' && counts.uvBanks > 0) {
      snaps.push({
        id: 'disinfection',
        label: 'UV Disinfection',
        kind: 'uv',
        x: dis.x,
        z: dis.z,
        yaw: 0,
        count: counts.uvBanks,
        footprints: [],
        estimated: true,
        estimateNote: dis.note,
      });
    } else if (counts.disinfection === 'chlorine' && counts.chlorineChannels > 0) {
      snaps.push({
        id: 'disinfection',
        label: 'Chlorine Contact',
        kind: 'chlorine',
        x: dis.x,
        z: dis.z,
        yaw: 0,
        count: counts.chlorineChannels,
        footprints: [],
        estimated: true,
        estimateNote: dis.note,
      });
    }

    // Solids building (22×14 m): beside the mapped digesters when present, else south of the train.
    let solids = { x: (minX + maxX) / 2, z: maxZ + 32 };
    let solidsNote = 'Estimated placement, not from OSM — schematic solids building.';
    if (digesterFs.length) {
      const dc = centroidOf(digesterFs);
      const dr = Math.max(...digesterFs.map((f) => Math.hypot(f.cx - dc.x, f.cz - dc.z) + Math.sqrt(f.area / Math.PI)));
      // v0.3.13: the 15 m headworks clearance can take the ground beside the digesters (Waterloo), so
      // try hard to stay within ~50 m of them (tighter fence inset / margin) before searching further out.
      // v0.3.13: same clearance ladder as every est. box (15 m first), but stop at 8 m from the
      // digesters while still within ~50 m of them; only then search further out / relax to 5 m.
      let sp: { x: number; z: number } | null = null;
      for (const [rMax, steps] of [
        [dr + 50, EST_CLEAR_STEPS.filter(([m]) => m >= 8)],
        [dr + 120, EST_CLEAR_STEPS],
      ] as [number, [number, number][]][]) {
        for (const [margin, fenceMargin] of steps) {
          // Fine scan, nearest to the digesters wins (WAT's only ≥8 m pocket is ~4 m across).
          sp = bestClearBox(obs, dc, 11, 7, 10, rMax, margin, fenceMargin, (x, z) =>
            Math.min(...digesterFs.map((f) => Math.hypot(f.cx - x, f.cz - z) - Math.sqrt(f.area / Math.PI))),
          );
          if (sp) break;
        }
        if (sp) break;
      }
      if (sp) {
        solids = sp;
        solidsNote =
          'Estimated placement, not from OSM — schematic solids building set on clear ground beside the mapped anaerobic digesters (OSM does not tag a solids/dewatering building).';
      }
    } else if (!obs.rectClear(solids.x, solids.z, 11, 7, 0, 15, 8)) {
      for (const [margin, fenceMargin] of EST_CLEAR_STEPS) {
        const sp = placeClearBox(obs, { x: (minX + maxX) / 2, z: maxZ }, 11, 7, 24, 200, Math.PI / 2, margin, fenceMargin);
        if (sp) {
          solids = sp;
          break;
        }
      }
    }
    obs.addRect(solids.x, solids.z, 11, 7);
    snaps.push({
      id: 'solids',
      label: 'Solids Handling',
      kind: 'rect',
      x: solids.x,
      z: solids.z,
      yaw: 0,
      count: 1,
      footprints: [],
      estimated: true,
      estimateNote: solidsNote,
    });
  }

  if (reg) applyRegistryBuildings(snaps, reg);

  // Asphalt = process footprint AABB ∪ headworks/UV/solids + ~50 m margin.
  const asphaltPts: { x: number; z: number }[] = [];
  for (const s of snaps) {
    if (s.footprints.length) {
      for (const f of s.footprints) {
        const b = bbox(f.ring);
        asphaltPts.push({ x: b.minX, z: b.minZ }, { x: b.maxX, z: b.maxZ });
      }
    } else {
      // Rect / UV / solids footprints are schematic ~20–30 m boxes
      const half = s.kind === 'uv' || s.kind === 'chlorine' ? 12 : 18;
      asphaltPts.push(
        { x: s.x - half, z: s.z - half },
        { x: s.x + half, z: s.z + half },
      );
    }
  }
  const MARGIN = 50;
  let pad: GisLayoutResult['pad'] = null;
  if (asphaltPts.length) {
    const minX = Math.min(...asphaltPts.map((p) => p.x)) - MARGIN;
    const maxX = Math.max(...asphaltPts.map((p) => p.x)) + MARGIN;
    const minZ = Math.min(...asphaltPts.map((p) => p.z)) - MARGIN;
    const maxZ = Math.max(...asphaltPts.map((p) => p.z)) + MARGIN;
    pad = {
      cx: (minX + maxX) / 2,
      cz: (minZ + maxZ) / 2,
      w: Math.max(60, maxX - minX),
      d: Math.max(50, maxZ - minZ),
      yaw: 0,
    };
  } else {
    pad = { cx: siteBounds.cx, cz: siteBounds.cz, w: Math.min(140, siteBounds.w * 0.35), d: Math.min(100, siteBounds.d * 0.35), yaw: 0 };
  }

  // Outfall: prefer waterway tip near site, else east of disinfection
  let outfallHint: GisLayoutResult['outfallHint'] = null;
  if (waterwayTips.length) {
    // v0.3.16: anchor on the disinfection unit when known so the final-effluent pipe does not
    // cut diagonally across the whole site (WAT drew a ~330 m line from UV to a west tip).
    const dis0 = snaps.find((s) => s.id === 'disinfection');
    const ax = dis0 ? dis0.x : siteBounds.cx;
    const az = dis0 ? dis0.z : siteBounds.cz;
    const tip = waterwayTips.sort((a, b) => Math.hypot(a.x - ax, a.z - az) - Math.hypot(b.x - ax, b.z - az))[0];
    outfallHint = { x: tip.x, z: tip.z, yaw: Math.atan2(tip.z - siteBounds.cz, tip.x - siteBounds.cx) };
  } else {
    const dis = snaps.find((s) => s.id === 'disinfection');
    if (dis) outfallHint = { x: dis.x + 40, z: dis.z, yaw: 0 };
  }

  const chain = ['headworks', 'primary', 'aeration', 'secondary', 'tertiary', 'disinfection']
    .map((id) => snaps.find((s) => s.id === id))
    .filter(Boolean)
    .map((s) => ({ x: s!.x, z: s!.z }));
  if (outfallHint) chain.push({ x: outfallHint.x, z: outfallHint.z });
  const pipingHints = connectChain(chain);
  // v0.3.13: the raw-sewage feed runs from the headworks to a primary tank (the inlet channel),
  // not to the centroid of the whole primary group. Pick the shortest straight or L-shaped route
  // to any primary tank that does not run through another tank, digester or estimated building.
  const hw = snaps.find((s) => s.id === 'headworks');
  const pr = snaps.find((s) => s.id === 'primary');
  if (hw && pr?.footprints.length && pipingHints.length) {
    const EST_HALF: Record<string, [number, number]> = { solids: [11, 7], disinfection: [10, 6] };
    const estRings = snaps
      .filter((s) => s.estimated && !s.footprints.length && EST_HALF[s.id])
      .map((s) => rectRing(s.x, s.z, EST_HALF[s.id][0], EST_HALF[s.id][1], 0));
    let bestRoute: number[][] | null = null;
    let bestLen = Infinity;
    for (const tank of pr.footprints) {
      const others = [...snaps.filter((s) => s !== hw).flatMap((s) => s.footprints).filter((f) => f !== tank).map((f) => f.ring), ...estRings];
      const hits = (a: number[], b: number[]) =>
        others.some((r) => pointInRing(a[0], a[1], r) || pointInRing(b[0], b[1], r) || r.some((p, i) => i > 0 && segsCross(r[i - 1], p, a, b)));
      const A = [hw.x, hw.z];
      const B = [tank.cx, tank.cz];
      for (const rt of [[A, B], [A, [B[0], A[1]], B], [A, [A[0], B[1]], B]]) {
        if (rt.some((p, i) => i > 0 && hits(rt[i - 1], p))) continue;
        const len = rt.reduce((acc, p, i) => (i ? acc + Math.hypot(p[0] - rt[i - 1][0], p[1] - rt[i - 1][1]) : 0), 0);
        if (len < bestLen) {
          bestLen = len;
          bestRoute = rt;
        }
      }
    }
    if (bestRoute) {
      const rt = bestRoute;
      pipingHints.splice(0, 1, ...rt.slice(1).map((p, i) => ({ x0: rt[i][0], z0: rt[i][1], x1: p[0], z1: p[1] })));
    }
  }

  const summary = `GIS snap · ${clarifiers.length} clarifier (${unusedClar.length} standby) · ${aerationFs.length}/${basins.length} basin · asphalt ${pad.w.toFixed(0)}×${pad.d.toFixed(0)} m`;
  return {
    used: snaps.some((s) => s.footprints.length > 0),
    snaps,
    pad,
    siteBounds,
    waterMasks,
    outfallHint,
    pipingHints,
    summary,
  };
}

function centroidOf(fs: FootprintRing[]): { x: number; z: number } {
  const x = fs.reduce((s, f) => s + f.cx, 0) / fs.length;
  const z = fs.reduce((s, f) => s + f.cz, 0) / fs.length;
  return { x, z };
}

function avgRadius(fs: FootprintRing[]): number {
  const rs = fs.map((f) => Math.sqrt(f.area / Math.PI));
  return rs.reduce((a, b) => a + b, 0) / rs.length;
}

/**
 * Clear ground for the estimated disinfection box (UV channel / chlorine contact, 20×12 m).
 * v0.3.13: uses the same obstacle model as headworks/solids — mapped buildings, roads and
 * cycleways by carriageway edge, every placed unit, and the plant fence — with the 15 m ladder.
 * (v0.3.12 snapped it onto the nearest OSM building or checked process tanks only, which left
 * KIT's UV outside the fence on a cycleway and Galt/Hamilton's on a service road.)
 */
function placeDisinfection(
  obs: SiteObstacles,
  sec: GisUnitSnap | undefined,
  upstream: { x: number; z: number } | null,
  fallback: { x: number; z: number },
): { x: number; z: number; note: string } {
  const HALF_W = 10;
  const HALF_D = 6;
  const anchor = sec ? { x: sec.x, z: sec.z } : fallback;
  const secR = sec?.footprints.length
    ? Math.max(...sec.footprints.map((f) => Math.hypot(f.cx - anchor.x, f.cz - anchor.z) + Math.sqrt(f.area / Math.PI)))
    : 30;
  // Nearest clear ring first, angles nearest the downstream direction (away from aeration) first.
  const downA = upstream ? Math.atan2(anchor.z - upstream.z, anchor.x - upstream.x) : 0;
  for (const [margin, fenceMargin] of EST_CLEAR_STEPS) {
    const p = placeClearBox(obs, anchor, HALF_W, HALF_D, Math.max(8, secR * 0.5), secR + 220, downA, margin, fenceMargin);
    if (p) {
      return {
        x: p.x,
        z: p.z,
        note: `Estimated placement, not from OSM — set on clear ground inside the plant fence, ≥${margin} m from mapped units, buildings and roads, downstream of the secondary clarifiers.`,
      };
    }
  }
  return { x: fallback.x + 40, z: fallback.z, note: 'Estimated placement, not from OSM.' };
}

/** Footprint from an arbitrary ring (no classifier size gates — registry rings are authoritative). */
function ringFootprint(open: number[][], kind: FootprintRing['kind']): FootprintRing {
  // Geo helpers (centroid / area / perimeter / yaw) expect a closed GeoJSON-style ring.
  const f = open[0];
  const l = open[open.length - 1];
  const ring = f[0] === l[0] && f[1] === l[1] ? open : [...open, f];
  const area = polygonArea(ring);
  const per = perimeter(ring);
  const b = bbox(ring);
  const c = centroid(ring);
  const yaw = majorAxisYaw(ring);
  const obb = orientedExtents(ring, yaw, c.x, c.z);
  return {
    ring,
    cx: c.x,
    cz: c.z,
    area,
    width: b.maxX - b.minX,
    depth: b.maxZ - b.minZ,
    obbWidth: obb.w,
    obbDepth: obb.d,
    circularity: per > 0 ? (4 * Math.PI * area) / (per * per) : 0,
    yaw,
    kind,
  };
}

/** Split an OSM outline into n equal parallel lanes along its major axis (1 m common walls). */
function laneFootprints(ring: number[][], n: number): FootprintRing[] {
  const fp = ringFootprint(ring, 'basin');
  // Minimum-area bounding rectangle over edge directions (covariance yaw skews on rings with
  // uneven vertex spacing, e.g. KIT way/39457430 has two extra vertices on one wall).
  const extents = (yaw: number) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const [x, z] of ring) {
      const dx = x - fp.cx;
      const dz = z - fp.cz;
      const u = dx * c + dz * s;
      const v = -dx * s + dz * c;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    return { minU, maxU, minV, maxV, area: (maxU - minU) * (maxV - minV) };
  };
  let yaw = fp.yaw;
  let best = extents(yaw);
  for (let i = 1; i < ring.length; i++) {
    const y = Math.atan2(ring[i][1] - ring[i - 1][1], ring[i][0] - ring[i - 1][0]);
    const e = extents(y);
    if (e.area < best.area - 1e-6) {
      best = e;
      yaw = y;
    }
  }
  // Lanes run along the long side.
  if (best.maxV - best.minV > best.maxU - best.minU) {
    yaw += Math.PI / 2;
    best = extents(yaw);
  }
  const { minU, maxU, minV, maxV } = best;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const laneW = (maxV - minV) / n;
  const out: FootprintRing[] = [];
  for (let i = 0; i < n; i++) {
    const uc = (minU + maxU) / 2;
    const vc = minV + laneW * (i + 0.5);
    const cx = fp.cx + cos * uc - sin * vc;
    const cz = fp.cz + sin * uc + cos * vc;
    out.push(makeRectBasin(cx, cz, (maxU - minU) / 2, laneW / 2 - 0.5, yaw));
  }
  return out;
}

const UNIT_LABELS: Record<string, string> = {
  headworks: 'Headworks',
  primary: 'Primary Clarifiers',
  aeration: 'Aeration Basins',
  secondary: 'Secondary Clarifiers',
  tertiary: 'Tertiary Filters',
  digesters: 'Anaerobic Digesters',
  solids: 'Solids Handling',
};
const BUILDING_UNITS = new Set(['headworks', 'solids', 'disinfection']);

function registrySourceNote(u: RegistryUnit): string {
  const ways = u.osm.map((o) => o.way).join(', ');
  const geom = u.synthetic ? 'geometry ESTIMATE (not mapped in OSM)' : `OSM ${ways} (ODbL)`;
  return `Footprint: ${geom} · role ${u.basis} — ${u.note}`;
}

function registrySnap(id: string, u: RegistryUnit, prev: GisUnitSnap | undefined): GisUnitSnap | null {
  let fps: FootprintRing[];
  if (u.synthetic) {
    fps = [
      ...(u.synthetic.circles ?? []).map(([x, z, r]) => ({ ...ringFootprint(circleRing(x, z, r), 'clarifier'), cx: x, cz: z, area: Math.PI * r * r })),
      ...(u.synthetic.rects ?? []).map(([x, z, w, d]) => ringFootprint(rectRing(x, z, w / 2, d / 2, 0), 'other')),
    ];
  } else if (u.shape === 'lanes') {
    fps = u.osm.flatMap((o) => laneFootprints(o.ring, u.lanes ?? 2));
  } else {
    fps = u.osm.map((o) => ringFootprint(o.ring, u.shape === 'cyl' ? 'clarifier' : u.shape === 'building' ? 'other' : 'basin'));
  }
  if (!fps.length) return null;
  const c = centroidOf(fps);
  const isBuilding = u.shape === 'building';
  const kind: GisUnitSnap['kind'] = u.shape === 'cyl' ? 'cyl' : isBuilding ? (prev?.kind ?? 'rect') : 'basin';
  return {
    id,
    label: u.label ?? prev?.label ?? UNIT_LABELS[id] ?? id,
    kind,
    x: c.x,
    z: c.z,
    yaw: kind === 'cyl' || isBuilding ? 0 : meanYaw(fps),
    count: u.shape === 'lanes' ? fps.length : isBuilding ? (prev?.count ?? 1) : fps.length,
    radiusM: kind === 'cyl' ? avgRadius(fps) : undefined,
    widthM: kind === 'basin' ? Math.max(...fps.map((f) => f.obbWidth)) : undefined,
    depthM: kind === 'basin' ? Math.max(...fps.map((f) => f.obbDepth)) : undefined,
    footprints: fps,
    // Only invented geometry is "(est.)"; a real OSM outline with an inferred role carries its
    // ESTIMATE in sourceNote (HoverTip) instead.
    estimated: !!u.synthetic,
    estimateNote: u.synthetic ? `Estimated placement, not from OSM — ${u.note}` : undefined,
    sourceNote: registrySourceNote(u),
    building: isBuilding,
    buildingHeightM: u.height,
  };
}

/** Replace heuristic tank snaps with the registry's real OSM outlines (tanks only). */
function applyRegistryTanks(snaps: GisUnitSnap[], reg: RegistryPlant, obs: SiteObstacles): void {
  // Registry plants assign every mapped tank explicitly — heuristic "standby" leftovers would
  // duplicate tanks the registry already claimed.
  const standby = snaps.findIndex((s) => s.id === 'clarifiers-standby');
  if (standby >= 0) snaps.splice(standby, 1);
  for (const [id, u] of Object.entries(reg.units)) {
    if (BUILDING_UNITS.has(id)) continue;
    const i = snaps.findIndex((s) => s.id === id);
    const snap = registrySnap(id, u, i >= 0 ? snaps[i] : undefined);
    if (!snap) continue;
    for (const f of snap.footprints) obs.addRing(f.ring);
    if (i >= 0) snaps[i] = snap;
    else snaps.push(snap);
  }
  for (const id of reg.keepHeuristic) {
    const s = snaps.find((x) => x.id === id);
    if (s && reg.notes[id]) s.sourceNote = `Footprint: ${reg.notes[id]}`;
  }
}

/** Swap estimated headworks / UV / solids boxes for the registry's real OSM building outlines. */
function applyRegistryBuildings(snaps: GisUnitSnap[], reg: RegistryPlant): void {
  for (const id of BUILDING_UNITS) {
    const u = reg.units[id];
    if (!u) continue;
    const i = snaps.findIndex((s) => s.id === id);
    const snap = registrySnap(id, u, i >= 0 ? snaps[i] : undefined);
    if (!snap) continue;
    if (i >= 0) snaps[i] = snap;
    else snaps.push(snap);
  }
}
