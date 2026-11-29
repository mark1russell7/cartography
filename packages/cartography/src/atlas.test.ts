import { geodesicDirect, type LatLon } from "@mark1russell7/geo";
import { azimuthalEquidistant } from "@mark1russell7/geo/projection";
import { pointInRings, segmentsCross, type Rect } from "@mark1russell7/layout-contract";
import { mulberry32, seedOf } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import {
  ATLAS_OVERLAP_MM,
  atlasIndexFrame,
  atlasOutlines,
  atlasPages,
  atlasRegionPages,
  columnName,
  type AtlasPlan,
  type AtlasRegion,
  type AtlasRegionPlan,
  type RegionAtlas,
} from "./atlas.ts";
import { MapError } from "./errors.ts";
import { frameView, type PaperPoint } from "./frame.ts";

// A made-up center. It is not the place of a person.
const CENTER: LatLon = { lat: 45, lon: 10 };
const PLAN: AtlasPlan = { projection: azimuthalEquidistant(CENTER), center: CENTER, radiusMeters: 25_000, scale: 63_360, widthMm: 190, heightMm: 230 };
const inside = (point: PaperPoint, widthMm: number, heightMm: number, margin = 0): boolean =>
  point.x >= -margin && point.x <= widthMm + margin && point.y >= -margin && point.y <= heightMm + margin;
/** This function gives the distance on the paper from a point to the rectangle of a page, in millimetres. */
const toRectangle = (point: PaperPoint, widthMm: number, heightMm: number): number =>
  Math.hypot(Math.max(-point.x, 0, point.x - widthMm), Math.max(-point.y, 0, point.y - heightMm));

describe("columnName", () => {
  it("gives A to Z, then AA, AB and the next names", () => {
    expect([0, 1, 25, 26, 27, 51, 52, 701, 702].map(columnName)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA", "ZZ", "AAA"]);
  });

  it("refuses an index that is not an integer of 0 or more", () => {
    for (const index of [-1, 1.5, Number.NaN]) expect(() => columnName(index)).toThrow(MapError);
  });
});

describe("atlasPages", () => {
  const atlas = atlasPages(PLAN);
  const radiusMm = PLAN.radiusMeters * (1000 / PLAN.scale);

  it("gives the smallest grid that shows the circle, with its middle at the center", () => {
    // 50 km at 1:63,360 is 789 mm. Steps of 180 mm and 220 mm need 5 columns and 4 rows.
    expect(atlas).toMatchObject({ columns: 5, rows: 4 });
    const xs = atlas.pages.map((page) => frameView(page.frame).toPaper(CENTER).x);
    expect(Math.max(...xs) + Math.min(...xs)).toBeCloseTo(PLAN.widthMm, 6);
  });

  it("keeps each page that shows a part of the circle, and only those pages", () => {
    for (const page of atlas.pages) expect(toRectangle(frameView(page.frame).toPaper(CENTER), PLAN.widthMm, PLAN.heightMm)).toBeLessThan(radiusMm);
    expect(atlas.pages).toHaveLength(20);
    // The circle of 30 km needs a grid of 6 by 5 pages. The circle does not reach the 4 corner pages: their nearest corner is at 481 mm.
    const wide = atlasPages({ ...PLAN, radiusMeters: 30_000 });
    expect(wide).toMatchObject({ columns: 6, rows: 5 });
    expect(wide.pages).toHaveLength(26);
    for (const id of ["A1", "F1", "A5", "F5"]) expect(wide.pages.map((page) => page.id)).not.toContain(id);
    for (const page of wide.pages) expect(toRectangle(frameView(page.frame).toPaper(CENTER), PLAN.widthMm, PLAN.heightMm)).toBeLessThan(30_000 * (1000 / PLAN.scale));
    expect(wide.pages.find((page) => page.id === "B1")?.neighbors).toEqual({ right: "C1", bottom: "B2" });
  });

  it("shows each point of the circle on a page, for a seeded draw of points", () => {
    let state = 2024;
    const next = (): number => {
      state = (state * 48271) % 2147483647;
      return state / 2147483647;
    };
    const views = atlas.pages.map((page) => frameView(page.frame));
    for (let i = 0; i < 400; i += 1) {
      const point = geodesicDirect(CENTER, 360 * next(), PLAN.radiusMeters * Math.sqrt(next())).point;
      expect(views.some((view) => inside(view.toPaper(point), PLAN.widthMm, PLAN.heightMm)), `point ${i}`).toBe(true);
    }
  });

  it("names the neighbor pages, in both directions", () => {
    const byId = new Map(atlas.pages.map((page) => [page.id, page]));
    expect(byId.get("C2")?.neighbors).toEqual({ top: "C1", right: "D2", bottom: "C3", left: "B2" });
    for (const page of atlas.pages) {
      for (const [edge, back] of [["top", "bottom"], ["right", "left"], ["bottom", "top"], ["left", "right"]] as const) {
        const id = page.neighbors[edge];
        if (id !== undefined) expect(byId.get(id)?.neighbors[back]).toBe(page.id);
      }
    }
  });

  it("gives neighbor pages a shared strip of the overlap, and their edges agree to 0.01 mm", () => {
    const byId = new Map(atlas.pages.map((page) => [page.id, page]));
    for (const page of atlas.pages) {
      const view = frameView(page.frame);
      const east = page.neighbors.right === undefined ? undefined : byId.get(page.neighbors.right);
      if (east !== undefined) {
        const point = view.fromPaper({ x: PLAN.widthMm - ATLAS_OVERLAP_MM / 2, y: 40 });
        const there = frameView(east.frame).toPaper(point);
        expect(there.x).toBeCloseTo(ATLAS_OVERLAP_MM / 2, 2);
        expect(there.y).toBeCloseTo(40, 2);
      }
      const south = page.neighbors.bottom === undefined ? undefined : byId.get(page.neighbors.bottom);
      if (south !== undefined) {
        const point = view.fromPaper({ x: 20, y: PLAN.heightMm - ATLAS_OVERLAP_MM / 2 });
        const there = frameView(south.frame).toPaper(point);
        expect(there.x).toBeCloseTo(20, 2);
        expect(there.y).toBeCloseTo(ATLAS_OVERLAP_MM / 2, 2);
      }
    }
  });

  it("gives one page with no neighbors for a small area", () => {
    const one = atlasPages({ ...PLAN, radiusMeters: 1000, overlapMm: 0 });
    expect(one).toMatchObject({ columns: 1, rows: 1 });
    expect(one.pages).toHaveLength(1);
    expect(one.pages[0]).toMatchObject({ id: "A1", column: 0, row: 0, neighbors: {} });
    expect(one.pages[0]!.frame.center.lat).toBeCloseTo(CENTER.lat, 9);
    expect(one.pages[0]!.frame.center.lon).toBeCloseTo(CENTER.lon, 9);
  });

  it("refuses a radius, an overlap or a frame that is not correct", () => {
    const code = (plan: AtlasPlan): string | undefined => {
      try {
        atlasPages(plan);
        return undefined;
      } catch (error) {
        return error instanceof MapError ? error.code : "other";
      }
    };
    expect(code({ ...PLAN, radiusMeters: 0 })).toBe("atlas");
    expect(code({ ...PLAN, radiusMeters: Number.POSITIVE_INFINITY })).toBe("atlas");
    expect(code({ ...PLAN, overlapMm: -1 })).toBe("atlas");
    expect(code({ ...PLAN, overlapMm: 95 })).toBe("atlas");
    expect(code({ ...PLAN, scale: 0 })).toBe("frame");
  });
});

describe("atlasOutlines", () => {
  const atlas = atlasPages(PLAN);

  it("gives a closed counterclockwise polygon for each page, with the name of the page", () => {
    const outlines = atlasOutlines(atlas, 4);
    expect(outlines).toHaveLength(atlas.pages.length);
    outlines.forEach((outline, index) => {
      const page = atlas.pages[index]!;
      expect(outline.properties).toEqual({ id: page.id });
      if (outline.geometry?.type !== "Polygon") throw new Error("not a polygon");
      const ring = outline.geometry.coordinates[0]!;
      expect(ring).toHaveLength(4 * 4 + 1);
      expect(ring.at(-1)).toEqual(ring[0]);
      let twice = 0;
      for (let i = 1; i < ring.length; i += 1) twice += ring[i - 1]![0] * ring[i]![1] - ring[i]![0] * ring[i - 1]![1];
      expect(twice).toBeGreaterThan(0);
      const view = frameView(page.frame);
      for (const position of ring) expect(toRectangle(view.toPaper({ lon: position[0], lat: position[1] }), PLAN.widthMm, PLAN.heightMm)).toBeLessThan(1e-6);
    });
  });

  it("refuses a number of points that is not an integer of 1 or more", () => {
    expect(() => atlasOutlines(atlas, 0)).toThrow(MapError);
  });
});

describe("atlasIndexFrame", () => {
  it("shows all the pages of the grid, and the grid touches two edges of the space", () => {
    const atlas = atlasPages(PLAN);
    const index = atlasIndexFrame(atlas, 190, 120);
    const view = frameView(index);
    const corners = atlas.pages.flatMap((page) => {
      const pageView = frameView(page.frame);
      return [
        { x: 0, y: 0 },
        { x: PLAN.widthMm, y: 0 },
        { x: PLAN.widthMm, y: PLAN.heightMm },
        { x: 0, y: PLAN.heightMm },
      ].map((corner) => view.toPaper(pageView.fromPaper(corner)));
    });
    // Each page has the scale at its own center, so a corner can differ from the grid by a small part of a micrometre.
    for (const corner of corners) expect(inside(corner, 190, 120, 0.001)).toBe(true);
    const top = Math.min(...corners.map((corner) => corner.y));
    const bottom = Math.max(...corners.map((corner) => corner.y));
    expect(top).toBeCloseTo(0, 2);
    expect(bottom).toBeCloseTo(120, 2);
  });
});

describe("atlasRegionPages", () => {
  // A made-up middle. It is not the place of a person.
  const MIDDLE: LatLon = { lat: 10, lon: 20 };
  const projection = azimuthalEquidistant(MIDDLE);
  const PAGES = { projection, scale: 63_360, widthMm: 190, heightMm: 230 } as const;
  const MM_PER_METER = 1000 / PAGES.scale;
  /** This function gives the point on the Earth at a point of the plane, in kilometres. */
  const at = (xKm: number, yKm: number): LatLon => projection.fromPlane({ x: xKm * 1000, y: yKm * 1000 });
  // A line with two bends, approximately 60 km long, and a corridor of 1 km on each side.
  const BENT: AtlasRegionPlan = { ...PAGES, region: { kind: "corridor", line: [at(-21, -21), at(0, 0), at(19.7, 3.5), at(21.4, 13.3)], halfWidthMeters: 1000 } };
  // A long thin diagonal corridor: 200 km from the south-west to the north-east.
  const DIAGONAL: AtlasRegionPlan = { ...PAGES, region: { kind: "corridor", line: [at(-70.7, -70.7), at(70.7, 70.7)], halfWidthMeters: 1000 } };
  // A concave polygon in the shape of an L, and a square with a large hole.
  const L_RINGS = [[at(-30, -20), at(30, -20), at(30, 0), at(0, 0), at(0, 25), at(-30, 25), at(-30, -20)]];
  const L_SHAPE: AtlasRegionPlan = { ...PAGES, region: { kind: "polygon", rings: L_RINGS } };
  const FRAME_RINGS = [
    [at(-40, -40), at(40, -40), at(40, 40), at(-40, 40)],
    [at(-25, -25), at(-25, 25), at(25, 25), at(25, -25)],
  ];
  const FRAME_SHAPE: AtlasRegionPlan = { ...PAGES, region: { kind: "polygon", rings: FRAME_RINGS } };

  /** This function gives the rectangle of each page on the paper of a frame at the middle of the grid. The y axis points down. */
  const pageRects = (atlas: RegionAtlas): { readonly id: string; readonly rect: Rect }[] => {
    const view = frameView({ ...PAGES, center: atlas.middle });
    return atlas.pages.map((page) => {
      const center = view.toPaper(page.frame.center);
      return { id: page.id, rect: { x: center.x - PAGES.widthMm / 2, y: center.y - PAGES.heightMm / 2, w: PAGES.widthMm, h: PAGES.heightMm } };
    });
  };
  const inRect = (point: PaperPoint, rect: Rect): boolean => point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
  const toRect = (point: PaperPoint, rect: Rect): number =>
    Math.hypot(Math.max(rect.x - point.x, 0, point.x - rect.x - rect.w), Math.max(rect.y - point.y, 0, point.y - rect.y - rect.h));
  /** This function tells if each point of a seeded draw is on a page of the atlas. */
  const allOnPages = (atlas: RegionAtlas, points: readonly LatLon[]): void => {
    const views = atlas.pages.map((page) => frameView(page.frame));
    points.forEach((point, i) => {
      expect(views.some((view) => inside(view.toPaper(point), PAGES.widthMm, PAGES.heightMm)), `point ${i}`).toBe(true);
    });
  };
  /** This function gives a seeded draw of points in a corridor, on the plane of the projection. */
  const corridorDraw = (plan: AtlasRegionPlan, seed: string, count: number): LatLon[] => {
    if (plan.region.kind !== "corridor") throw new Error("not a corridor");
    const random = mulberry32(seedOf(seed));
    const view = frameView({ ...PAGES, center: atlasRegionPages(plan).middle });
    const halfPlane = plan.region.halfWidthMeters * (view.mmPerMeter / view.mmPerPlaneMeter);
    const line = plan.region.line.map((point) => projection.toPlane(point));
    return Array.from({ length: count }, () => {
      const k = Math.min(line.length - 2, Math.floor(random() * (line.length - 1)));
      const a = line[k]!;
      const b = line[k + 1]!;
      const t = random();
      const r = 0.999 * halfPlane * Math.sqrt(random());
      const angle = 2 * Math.PI * random();
      return projection.fromPlane({ x: a.x + t * (b.x - a.x) + r * Math.cos(angle), y: a.y + t * (b.y - a.y) + r * Math.sin(angle) });
    });
  };
  /** This function gives a seeded draw of points in a polygon, on the plane of the projection. */
  const polygonDraw = (rings: readonly (readonly LatLon[])[], seed: string, count: number): LatLon[] => {
    const random = mulberry32(seedOf(seed));
    const plane = rings.map((ring) => ring.map((point) => projection.toPlane(point)).map((p) => [p.x, p.y] as const));
    const xs = plane[0]!.map((p) => p[0]);
    const ys = plane[0]!.map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const points: LatLon[] = [];
    while (points.length < count) {
      const x = minX + random() * (maxX - minX);
      const y = minY + random() * (maxY - minY);
      if (pointInRings(x, y, plane)) points.push(projection.fromPlane({ x, y }));
    }
    return points;
  };
  /** This function tells if the neighbors agree in both directions, and the edges of neighbor pages agree to 0.01 mm. */
  const neighborsAgree = (atlas: RegionAtlas): void => {
    const byId = new Map(atlas.pages.map((page) => [page.id, page]));
    for (const page of atlas.pages) {
      for (const [edge, back] of [["top", "bottom"], ["right", "left"], ["bottom", "top"], ["left", "right"]] as const) {
        const id = page.neighbors[edge];
        if (id !== undefined) expect(byId.get(id)?.neighbors[back]).toBe(page.id);
      }
      const view = frameView(page.frame);
      const east = page.neighbors.right === undefined ? undefined : byId.get(page.neighbors.right);
      if (east !== undefined) {
        const there = frameView(east.frame).toPaper(view.fromPaper({ x: PAGES.widthMm - ATLAS_OVERLAP_MM / 2, y: 40 }));
        expect(there.x).toBeCloseTo(ATLAS_OVERLAP_MM / 2, 2);
        expect(there.y).toBeCloseTo(40, 2);
      }
      const south = page.neighbors.bottom === undefined ? undefined : byId.get(page.neighbors.bottom);
      if (south !== undefined) {
        const there = frameView(south.frame).toPaper(view.fromPaper({ x: 20, y: PAGES.heightMm - ATLAS_OVERLAP_MM / 2 }));
        expect(there.x).toBeCloseTo(20, 2);
        expect(there.y).toBeCloseTo(ATLAS_OVERLAP_MM / 2, 2);
      }
    }
  };

  it("gives the same pages as atlasPages for a circle", () => {
    for (const radiusMeters of [1000, 25_000, 30_000]) {
      const plan: AtlasPlan = { ...PLAN, radiusMeters };
      const old = atlasPages(plan);
      const atlas = atlasRegionPages({ ...PLAN, region: { kind: "circle", center: CENTER, radiusMeters } });
      expect(atlas.middle).toBe(CENTER);
      expect({ columns: atlas.columns, rows: atlas.rows, pages: atlas.pages }).toEqual({ columns: old.columns, rows: old.rows, pages: old.pages });
      expect(atlasIndexFrame(atlas, 190, 120)).toEqual(atlasIndexFrame(old, 190, 120));
    }
  });

  it("gives one row of pages for a straight corridor along the x axis, with the middle of the grid at the middle of the line", () => {
    // 60 km at 1:63,360 is 947 mm, and the two sides add 32 mm. Steps of 180 mm need 6 columns. The height of 32 mm needs 1 row.
    const atlas = atlasRegionPages({ ...PAGES, region: { kind: "corridor", line: [at(-30, 0), at(30, 0)], halfWidthMeters: 1000 } });
    expect(atlas).toMatchObject({ columns: 6, rows: 1 });
    expect(atlas.pages.map((page) => page.id)).toEqual(["A1", "B1", "C1", "D1", "E1", "F1"]);
    expect(atlas.middle.lat).toBeCloseTo(MIDDLE.lat, 9);
    expect(atlas.middle.lon).toBeCloseTo(MIDDLE.lon, 9);
  });

  it("puts the middle of the grid at the middle of the box of the region on the plane", () => {
    const atlas = atlasRegionPages(L_SHAPE);
    const middle = projection.toPlane(atlas.middle);
    expect(middle.x).toBeCloseTo(0, 3);
    expect(middle.y).toBeCloseTo(2500, 3);
  });

  it("shows each point of a corridor on a page, for a seeded draw of points", () => {
    allOnPages(atlasRegionPages(BENT), corridorDraw(BENT, "cartography atlas bent corridor", 600));
    allOnPages(atlasRegionPages(DIAGONAL), corridorDraw(DIAGONAL, "cartography atlas diagonal corridor", 600));
  });

  it("shows each point of a polygon on a page, for a seeded draw of points", () => {
    allOnPages(atlasRegionPages(L_SHAPE), polygonDraw(L_RINGS, "cartography atlas polygon", 600));
    allOnPages(atlasRegionPages(FRAME_SHAPE), polygonDraw(FRAME_RINGS, "cartography atlas polygon with a hole", 600));
  });

  it("keeps only the pages that touch a corridor, and far fewer pages than the full grid for a thin diagonal", () => {
    for (const plan of [BENT, DIAGONAL]) {
      if (plan.region.kind !== "corridor") throw new Error("not a corridor");
      const atlas = atlasRegionPages(plan);
      const view = frameView({ ...PAGES, center: atlas.middle });
      // The points of the line at each 0.5 mm on the paper.
      const line = plan.region.line.map((point) => view.toPaper(point));
      const samples: PaperPoint[] = [];
      for (let i = 1; i < line.length; i += 1) {
        const a = line[i - 1]!;
        const b = line[i]!;
        const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.5);
        for (let s = 0; s <= steps; s += 1) samples.push({ x: a.x + ((b.x - a.x) * s) / steps, y: a.y + ((b.y - a.y) * s) / steps });
      }
      const halfWidthMm = plan.region.halfWidthMeters * MM_PER_METER;
      for (const { id, rect } of pageRects(atlas)) {
        expect(Math.min(...samples.map((point) => toRect(point, rect))), id).toBeLessThan(halfWidthMm + 0.5);
      }
    }
    const diagonal = atlasRegionPages(DIAGONAL);
    // 200 km on the diagonal at 1:63,360 is a box of approximately 2263 mm: a grid of 13 by 11 pages.
    expect(diagonal).toMatchObject({ columns: 13, rows: 11 });
    expect(diagonal.pages.length).toBeLessThan((diagonal.columns * diagonal.rows) / 3);
  });

  it("keeps only the pages that touch a polygon, and leaves out a page inside a hole", () => {
    for (const [plan, rings] of [[L_SHAPE, L_RINGS], [FRAME_SHAPE, FRAME_RINGS]] as const) {
      const atlas = atlasRegionPages(plan);
      const view = frameView({ ...PAGES, center: atlas.middle });
      const paper = rings.map((ring) => ring.map((point) => view.toPaper(point)));
      const paperRings = paper.map((ring) => ring.map((p) => [p.x, p.y] as const));
      for (const { id, rect } of pageRects(atlas)) {
        const corners = [
          { x: rect.x, y: rect.y },
          { x: rect.x + rect.w, y: rect.y },
          { x: rect.x + rect.w, y: rect.y + rect.h },
          { x: rect.x, y: rect.y + rect.h },
        ];
        const cornerIn = [...corners, { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }].some((p) => pointInRings(p.x, p.y, paperRings));
        const vertexIn = paper.flat().some((p) => inRect(p, rect));
        const sidesCross = paper.some((ring) => ring.some((a, i) => corners.some((c, k) => segmentsCross(a, ring[(i + 1) % ring.length]!, c, corners[(k + 1) % 4]!))));
        expect(cornerIn || vertexIn || sidesCross, id).toBe(true);
      }
    }
    const frame = atlasRegionPages(FRAME_SHAPE);
    // 80 km at 1:63,360 is 1263 mm: a grid of 7 by 6 pages. The hole of 50 km contains the page D3 at the middle.
    expect(frame).toMatchObject({ columns: 7, rows: 6 });
    expect(frame.pages.map((page) => page.id)).not.toContain("D3");
    expect(frame.pages.find((page) => page.id === "D2")?.neighbors).not.toHaveProperty("bottom");
    // The L leaves out the pages at its north-east.
    const l = atlasRegionPages(L_SHAPE);
    expect(l.pages.length).toBeLessThan(l.columns * l.rows);
  });

  it("names the neighbor pages in both directions, and their edges agree to 0.01 mm", () => {
    for (const plan of [BENT, DIAGONAL, L_SHAPE, FRAME_SHAPE]) neighborsAgree(atlasRegionPages(plan));
  });

  it("gives an index frame that shows all the kept pages, and an outline with the name of each page", () => {
    for (const plan of [BENT, DIAGONAL, L_SHAPE, FRAME_SHAPE]) {
      const atlas = atlasRegionPages(plan);
      const view = frameView(atlasIndexFrame(atlas, 190, 120));
      for (const page of atlas.pages) {
        const pageView = frameView(page.frame);
        for (const corner of [{ x: 0, y: 0 }, { x: PAGES.widthMm, y: 0 }, { x: PAGES.widthMm, y: PAGES.heightMm }, { x: 0, y: PAGES.heightMm }]) {
          expect(inside(view.toPaper(pageView.fromPaper(corner)), 190, 120, 0.001), page.id).toBe(true);
        }
      }
      expect(atlasOutlines(atlas, 4).map((outline) => outline.properties?.["id"])).toEqual(atlas.pages.map((page) => page.id));
    }
  });

  it("gives the pages of the circle for a line of one point", () => {
    const point = at(3, -4);
    const line = atlasRegionPages({ ...PAGES, region: { kind: "corridor", line: [point], halfWidthMeters: 25_000 } });
    const circle = atlasPages({ ...PAGES, center: point, radiusMeters: 25_000 });
    expect({ columns: line.columns, rows: line.rows }).toEqual({ columns: circle.columns, rows: circle.rows });
    expect(line.pages.map((page) => [page.id, page.neighbors])).toEqual(circle.pages.map((page) => [page.id, page.neighbors]));
    line.pages.forEach((page, i) => {
      expect(page.frame.center.lat).toBeCloseTo(circle.pages[i]!.frame.center.lat, 9);
      expect(page.frame.center.lon).toBeCloseTo(circle.pages[i]!.frame.center.lon, 9);
    });
  });

  it("refuses a region, an overlap or a frame that is not correct", () => {
    const code = (plan: AtlasRegionPlan): string | undefined => {
      try {
        atlasRegionPages(plan);
        return undefined;
      } catch (error) {
        return error instanceof MapError ? error.code : "other";
      }
    };
    const line = [at(0, 0), at(10, 0)];
    expect(code({ ...PAGES, region: { kind: "corridor", line: [], halfWidthMeters: 1000 } })).toBe("atlas");
    for (const halfWidthMeters of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(code({ ...PAGES, region: { kind: "corridor", line, halfWidthMeters } })).toBe("atlas");
    expect(code({ ...PAGES, region: { kind: "polygon", rings: [] } })).toBe("atlas");
    expect(code({ ...PAGES, region: { kind: "polygon", rings: [[at(0, 0), at(10, 0)]] } })).toBe("atlas");
    // A closed ring of three points has only two corners.
    expect(code({ ...PAGES, region: { kind: "polygon", rings: [[at(0, 0), at(10, 0), at(0, 0)]] } })).toBe("atlas");
    expect(code({ ...PAGES, region: { kind: "polygon", rings: [L_RINGS[0]!, [at(-5, -5), at(-4, -5)]] } })).toBe("atlas");
    expect(code({ ...PAGES, region: { kind: "circle", center: MIDDLE, radiusMeters: 0 } })).toBe("atlas");
    expect(code({ ...PAGES, region: { kind: "square" } as unknown as AtlasRegion })).toBe("atlas");
    expect(code({ ...BENT, overlapMm: 95 })).toBe("atlas");
    expect(code({ ...BENT, scale: 0 })).toBe("frame");
    expect(code({ ...PAGES, region: { kind: "polygon", rings: [[at(0, 0), at(10, 0), at(10, 10)]] } })).toBeUndefined();
  });

  describe("a union of regions", () => {
    const ids = (atlas: { pages: readonly { id: string }[] }): string[] => atlas.pages.map((page) => page.id);
    /** This function tells if a point of the plane, in kilometres, is on a page of the atlas. */
    const onPage = (atlas: { pages: readonly { frame: { center: LatLon } }[] }, xKm: number, yKm: number): boolean =>
      atlas.pages.some((page) => {
        const center = projection.toPlane(page.frame.center);
        return Math.abs(xKm * 1000 - center.x) <= PAGES.widthMm / 2 / MM_PER_METER && Math.abs(yKm * 1000 - center.y) <= PAGES.heightMm / 2 / MM_PER_METER;
      });
    // Two routes between the same two places: the fast route goes to the east of the slow route.
    const FAST = [at(-30, -30), at(10, -20), at(30, 30)];
    const SLOW = [at(-30, -30), at(-35, 10), at(-10, 40), at(30, 30)];
    const corridor = (line: readonly LatLon[]): AtlasRegion => ({ kind: "corridor", line, halfWidthMeters: 1000 });

    it("gives the pages of the region alone for a union of one region", () => {
      for (const region of [BENT.region, L_SHAPE.region, { kind: "circle", center: MIDDLE, radiusMeters: 30_000 } as const]) {
        const alone = atlasRegionPages({ ...PAGES, region });
        const union = atlasRegionPages({ ...PAGES, region: { kind: "union", regions: [region] } });
        expect(ids(union)).toEqual(ids(alone));
        expect([union.columns, union.rows]).toEqual([alone.columns, alone.rows]);
      }
    });

    it("shows each point of each route of a pair", () => {
      const fast = atlasRegionPages({ ...PAGES, region: corridor(FAST) });
      const both = atlasRegionPages({ ...PAGES, region: { kind: "union", regions: [corridor(FAST), corridor(SLOW)] } });
      // The corridor of the fast route alone leaves a part of the slow route off its pages.
      const along = (line: readonly LatLon[]): [number, number][] =>
        line.slice(1).flatMap((end, index) => {
          const a = projection.toPlane(line[index]!);
          const b = projection.toPlane(end);
          return Array.from({ length: 50 }, (_, step): [number, number] => [(a.x + ((b.x - a.x) * step) / 49) / 1000, (a.y + ((b.y - a.y) * step) / 49) / 1000]);
        });
      expect(along(SLOW).every(([x, y]) => onPage(fast, x, y))).toBe(false);
      expect([...along(FAST), ...along(SLOW)].every(([x, y]) => onPage(both, x, y))).toBe(true);
      expect(both.pages.length).toBeGreaterThan(fast.pages.length);
    });

    it("places a circle away from the middle of the grid, and gives the same pages for a nested union", () => {
      const circle: AtlasRegion = { kind: "circle", center: at(60, 0), radiusMeters: 5000 };
      const union = atlasRegionPages({ ...PAGES, region: { kind: "union", regions: [corridor(FAST), circle] } });
      expect(onPage(union, 60, 0) && onPage(union, 64, 0) && onPage(union, 60, -4)).toBe(true);
      const nested = atlasRegionPages({ ...PAGES, region: { kind: "union", regions: [{ kind: "union", regions: [corridor(FAST)] }, circle] } });
      expect(ids(nested)).toEqual(ids(union));
    });

    it("refuses an empty union and a union with a region that is not correct", () => {
      expect(() => atlasRegionPages({ ...PAGES, region: { kind: "union", regions: [] } })).toThrow(MapError);
      expect(() => atlasRegionPages({ ...PAGES, region: { kind: "union", regions: [corridor([])] } })).toThrow(/no point/);
    });
  });
});
