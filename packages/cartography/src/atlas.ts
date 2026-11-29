/**
 * An atlas: the pages of a large area at one scale, with the names of the neighbor pages and the outlines for an index map.
 *
 * @packageDocumentation
 */

import type { Feature, LatLon } from "@mark1russell7/geo";
import type { Projection } from "@mark1russell7/geo/projection";
import { pointRegionDistance, pointSegmentDistance, regionHitsRect, segmentsCross, type Point, type Rect, type Region } from "@mark1russell7/layout-contract";
import { MapError } from "./errors.ts";
import { checkFrame, frameView, type Frame } from "./frame.ts";
import type { FrameEdge } from "./marks.ts";

/** The plan of an atlas: the area, the scale and the size of the map on each page. */
export interface AtlasPlan {
  /** The projection of all the pages. One projection puts the pages on one plane, so the edges of neighbor pages agree. */
  readonly projection: Projection;
  /** The center of the area on the Earth. The grid of the pages has its middle at this point. */
  readonly center: LatLon;
  /** The radius of the area on the ground, in metres. The atlas keeps each page that shows a part of the circle. */
  readonly radiusMeters: number;
  /** The denominator of the scale of each page: 63360 for the scale 1:63,360 (1 inch for 1 mile). */
  readonly scale: number;
  /** The width of the map on each page, in millimetres. */
  readonly widthMm: number;
  /** The height of the map on each page, in millimetres. */
  readonly heightMm: number;
  /** The width of the strip at each edge that the neighbor page also shows, in millimetres. The default is 10. */
  readonly overlapMm?: number | undefined;
}

/** A circle on the Earth: the area of `atlasPages`. */
export interface AtlasCircle {
  /** The kind of the region. */
  readonly kind: "circle";
  /** The center of the circle. The grid of the pages has its middle at this point. */
  readonly center: LatLon;
  /** The radius of the circle on the ground, in metres. */
  readonly radiusMeters: number;
}

/**
 * A corridor: the points of the plane of the projection that are nearer to a line than the half-width.
 * Each part of the line between two points is straight on the plane.
 */
export interface AtlasCorridor {
  /** The kind of the region. */
  readonly kind: "corridor";
  /** The points of the line, in sequence. A line of one point gives the circle with that center and the half-width as its radius. */
  readonly line: readonly LatLon[];
  /** The distance on the ground from the line to each side of the corridor, in metres. */
  readonly halfWidthMeters: number;
}

/**
 * A polygon on the plane of the projection. Each side of a ring is straight on the plane.
 * A point is in the polygon by the even-odd rule over all the rings.
 */
export interface AtlasPolygon {
  /** The kind of the region. */
  readonly kind: "polygon";
  /**
   * The rings of the polygon, as in GeoJSON: the first ring is the outer ring, and each next ring is a hole.
   * A ring can go in each direction. Its last point can be the same as its first point.
   */
  readonly rings: readonly (readonly LatLon[])[];
}

/**
 * A union of regions: the points that are in one or more of the regions. For example, the corridors of two routes
 * between the same places give one atlas that shows each route.
 */
export interface AtlasUnion {
  /** The kind of the region. */
  readonly kind: "union";
  /** The regions of the union. A region of the list can also be a union. */
  readonly regions: readonly AtlasRegion[];
}

/** The region of an atlas on the Earth: a circle, a corridor along a line, a polygon, or a union of regions. */
export type AtlasRegion = AtlasCircle | AtlasCorridor | AtlasPolygon | AtlasUnion;

/** The plan of an atlas of a region: the region, the scale and the size of the map on each page. */
export interface AtlasRegionPlan {
  /** The projection of all the pages. One projection puts the pages on one plane, so the edges of neighbor pages agree. */
  readonly projection: Projection;
  /** The region of the atlas. The atlas keeps each page that shows a part of the region. */
  readonly region: AtlasRegion;
  /** The denominator of the scale of each page: 63360 for the scale 1:63,360 (1 inch for 1 mile). */
  readonly scale: number;
  /** The width of the map on each page, in millimetres. */
  readonly widthMm: number;
  /** The height of the map on each page, in millimetres. */
  readonly heightMm: number;
  /** The width of the strip at each edge that the neighbor page also shows, in millimetres. The default is 10. */
  readonly overlapMm?: number | undefined;
}

/** One page of an atlas. */
export interface AtlasPage {
  /**
   * The name of the page: the letters of its column and the number of its row, for example `B3`.
   * The columns go from west to east, and the rows from north to south.
   */
  readonly id: string;
  /** The index of the column in the grid, from 0 at the west. */
  readonly column: number;
  /** The index of the row in the grid, from 0 at the north. */
  readonly row: number;
  /** The frame of the map of the page. */
  readonly frame: Frame;
  /**
   * The names of the neighbor pages at the edges of the page. An edge with no page in the atlas has no name.
   * The top edge is at the north of the center of the area.
   */
  readonly neighbors: Readonly<Partial<Record<FrameEdge, string>>>;
}

/** The pages of an atlas, in the order of the rows and then the columns. */
export interface Atlas {
  /** The plan of the atlas. */
  readonly plan: AtlasPlan;
  /** The number of columns of the grid. */
  readonly columns: number;
  /** The number of rows of the grid. */
  readonly rows: number;
  /** The pages that show a part of the area. A page of the grid outside the circle is not in the list. */
  readonly pages: readonly AtlasPage[];
}

/** The pages of an atlas of a region, in the order of the rows and then the columns. */
export interface RegionAtlas {
  /** The plan of the atlas. */
  readonly plan: AtlasRegionPlan;
  /**
   * The point on the Earth at the middle of the grid. For a circle, it is the center.
   * For a corridor or a polygon, it is the middle of the box of the region on the plane.
   * For a union, it is the middle of the box of the points of its regions on the plane, with the center of each circle.
   */
  readonly middle: LatLon;
  /** The number of columns of the grid. */
  readonly columns: number;
  /** The number of rows of the grid. */
  readonly rows: number;
  /** The pages that show a part of the region. A page of the grid outside the region is not in the list. */
  readonly pages: readonly AtlasPage[];
}

/** The default width of the overlap of neighbor pages, in millimetres. */
export const ATLAS_OVERLAP_MM = 10;

/**
 * This function gives the name of a column: A to Z, then AA, AB and the next names.
 *
 * @throws MapError - The code is `atlas`. The index is not an integer of 0 or more.
 */
export function columnName(index: number): string {
  if (!(Number.isInteger(index) && index >= 0)) throw new MapError("atlas", `The column ${index} is not an integer of 0 or more`);
  let name = "";
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
  return name;
}

/**
 * This function gives the pages of an atlas: a grid of frames on the plane of the projection.
 * The middle of the grid is at the center of the area.
 *
 * - Neighbor pages share a strip of `overlapMm` at their common edge.
 * - The grid has the smallest number of columns and rows that shows the full circle.
 * - Each page has the scale of the plan at its own center. For `azimuthalEquidistant` over 50 km, the edges of neighbor pages agree to 0.01 mm.
 * - For a corridor or a polygon, `atlasRegionPages` gives the pages.
 *
 * @throws MapError - The code is `frame` or `atlas`.
 */
export function atlasPages(plan: AtlasPlan): Atlas {
  const grid = regionGrid(plan, { kind: "circle", center: plan.center, radiusMeters: plan.radiusMeters });
  return { plan, columns: grid.columns, rows: grid.rows, pages: grid.pages };
}

/**
 * This function gives the pages of an atlas of a region: a grid of frames on the plane of the projection.
 *
 * - For a circle, the pages are the same as the pages of `atlasPages` with the same center and radius.
 * - For a corridor or a polygon, the middle of the grid is the middle of the box of the region on the plane. Thus the grid has the same margin on its two sides.
 * - The grid has the smallest number of columns and rows that shows the full box of the region.
 * - The atlas keeps only the pages that show a part of the region. Only kept pages are neighbors.
 * - A page shows a part of a corridor when the distance from its rectangle to the line is less than the half-width, on the paper.
 * - A page shows a part of a polygon when the inside of its rectangle and the inside of the polygon have a common point.
 * - A page shows a part of a union when it shows a part of one of its regions.
 *
 * @throws MapError - The code is `frame` or `atlas`.
 */
export function atlasRegionPages(plan: AtlasRegionPlan): RegionAtlas {
  const grid = regionGrid(plan, plan.region);
  return { plan, middle: grid.middle, columns: grid.columns, rows: grid.rows, pages: grid.pages };
}

/** The size and the scale of the pages of a plan. */
interface PageSpec {
  readonly projection: Projection;
  readonly scale: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly overlapMm?: number | undefined;
}

/** The pages of a grid over a region, with the middle of the grid. */
interface Grid {
  readonly middle: LatLon;
  readonly columns: number;
  readonly rows: number;
  readonly pages: readonly AtlasPage[];
}

/**
 * The shape of a region on the paper, at the scale of the middle of the grid.
 * The coordinates are millimetres from the middle, with the y axis to the north.
 */
interface RegionShape {
  readonly middle: LatLon;
  /** The width of a box with its middle at the middle of the grid that contains the region. */
  readonly boxWidthMm: number;
  /** The height of that box. */
  readonly boxHeightMm: number;
  /** This function tells if the page with its center at (`x`, `y`) shows a part of the region. */
  readonly shows: (x: number, y: number) => boolean;
}

/** This function gives the pages of a grid of a plan over a region. */
function regionGrid(plan: PageSpec, region: AtlasRegion): Grid {
  const overlapMm = plan.overlapMm ?? ATLAS_OVERLAP_MM;
  checkFrame(plan);
  checkRegion(region);
  if (!(Number.isFinite(overlapMm) && overlapMm >= 0 && overlapMm < Math.min(plan.widthMm, plan.heightMm) / 2)) {
    throw new MapError("atlas", `The overlap ${overlapMm} of the atlas is not from 0 to less than half of the smaller side of the page`);
  }
  const shape = regionShape(plan, region);
  const middle = frameView({ ...frameSpec(plan), center: shape.middle });
  const origin = plan.projection.toPlane(shape.middle);
  // All the sizes are in millimetres on the paper, at the scale of the middle of the grid.
  const stepX = plan.widthMm - overlapMm;
  const stepY = plan.heightMm - overlapMm;
  const columns = Math.max(1, Math.ceil((shape.boxWidthMm - plan.widthMm) / stepX) + 1);
  const rows = Math.max(1, Math.ceil((shape.boxHeightMm - plan.heightMm) / stepY) + 1);
  const offsetX = (column: number): number => (column - (columns - 1) / 2) * stepX;
  const offsetY = (row: number): number => ((rows - 1) / 2 - row) * stepY;
  const kept: boolean[] = [];
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) kept.push(shape.shows(offsetX(column), offsetY(row)));
  const shows = (column: number, row: number): boolean => column >= 0 && column < columns && row >= 0 && row < rows && kept[row * columns + column]!;
  const name = (column: number, row: number): string => `${columnName(column)}${row + 1}`;
  const pages: AtlasPage[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (!shows(column, row)) continue;
      const center = plan.projection.fromPlane({ x: origin.x + offsetX(column) / middle.mmPerPlaneMeter, y: origin.y + offsetY(row) / middle.mmPerPlaneMeter });
      const neighbors: Partial<Record<FrameEdge, string>> = {};
      for (const [edge, dc, dr] of [["top", 0, -1], ["right", 1, 0], ["bottom", 0, 1], ["left", -1, 0]] as const) {
        if (shows(column + dc, row + dr)) neighbors[edge] = name(column + dc, row + dr);
      }
      const frame: Frame = { projection: plan.projection, center, scale: plan.scale, widthMm: plan.widthMm, heightMm: plan.heightMm };
      pages.push({ id: name(column, row), column, row, frame, neighbors });
    }
  }
  return { middle: shape.middle, columns, rows, pages };
}

/** This function gives the fields of a frame of a plan, with no center. */
function frameSpec(plan: PageSpec): Omit<Frame, "center"> {
  return { projection: plan.projection, scale: plan.scale, widthMm: plan.widthMm, heightMm: plan.heightMm };
}

/** This function refuses a region with a size that is not correct, or with too few points. */
function checkRegion(region: AtlasRegion): void {
  switch (region.kind) {
    case "circle":
      if (!(Number.isFinite(region.radiusMeters) && region.radiusMeters > 0)) throw new MapError("atlas", `The radius ${region.radiusMeters} of the atlas is not a finite number more than 0`);
      return;
    case "corridor":
      if (region.line.length === 0) throw new MapError("atlas", "The line of the corridor has no point");
      if (!(Number.isFinite(region.halfWidthMeters) && region.halfWidthMeters > 0)) {
        throw new MapError("atlas", `The half-width ${region.halfWidthMeters} of the corridor is not a finite number more than 0`);
      }
      return;
    case "polygon":
      if (region.rings.length === 0) throw new MapError("atlas", "The polygon has no ring");
      region.rings.forEach((ring, index) => {
        if (openRing(ring).length < 3) throw new MapError("atlas", `The ring ${index} of the polygon has fewer than 3 points`);
      });
      return;
    case "union":
      if (region.regions.length === 0) throw new MapError("atlas", "The union has no region");
      region.regions.forEach(checkRegion);
      return;
    default:
      throw new MapError("atlas", `The kind ${String((region as { kind?: unknown }).kind)} of the region is not circle, corridor, polygon or union`);
  }
}

/** This function gives the points of a ring with no last point that is the same as the first point. */
function openRing(ring: readonly LatLon[]): readonly LatLon[] {
  const first = ring[0];
  const last = ring.at(-1);
  return ring.length > 1 && first !== undefined && last !== undefined && first.lat === last.lat && first.lon === last.lon ? ring.slice(0, -1) : ring;
}

/** This function gives the points of a region that set the middle of its grid. A circle gives its center, and a line or a ring gives each point. */
function regionPoints(region: AtlasRegion): readonly LatLon[] {
  switch (region.kind) {
    case "circle":
      return [region.center];
    case "corridor":
      return region.line;
    case "polygon":
      return region.rings.flatMap(openRing);
    case "union":
      return region.regions.flatMap(regionPoints);
  }
}

/**
 * This function gives the shape of a region on the paper, at the scale of the middle of its grid. The middle is the
 * middle of the grid of a union that holds the region. Without it, the function uses the middle of the region.
 */
function regionShape(plan: PageSpec, region: AtlasRegion, at?: LatLon): RegionShape {
  const spec = frameSpec(plan);
  const halfW = plan.widthMm / 2;
  const halfH = plan.heightMm / 2;
  if (region.kind === "union") {
    const middle = at ?? boxMiddle(plan.projection, regionPoints(region));
    const shapes = region.regions.map((part) => regionShape(plan, part, middle));
    return {
      middle,
      boxWidthMm: Math.max(...shapes.map((shape) => shape.boxWidthMm)),
      boxHeightMm: Math.max(...shapes.map((shape) => shape.boxHeightMm)),
      shows: (x, y) => shapes.some((shape) => shape.shows(x, y)),
    };
  }
  if (region.kind === "circle") {
    const middle = at ?? region.center;
    const view = frameView({ ...spec, center: middle });
    const radiusMm = region.radiusMeters * view.mmPerMeter;
    // The center of the circle on the paper. It is (0, 0) when the circle has the middle of the grid at its center.
    const origin = plan.projection.toPlane(middle);
    const plane = plan.projection.toPlane(region.center);
    const cx = at === undefined ? 0 : (plane.x - origin.x) * view.mmPerPlaneMeter;
    const cy = at === undefined ? 0 : (plane.y - origin.y) * view.mmPerPlaneMeter;
    return {
      middle,
      boxWidthMm: 2 * (Math.abs(cx) + radiusMm),
      boxHeightMm: 2 * (Math.abs(cy) + radiusMm),
      shows: (x, y) => {
        const dx = Math.max(Math.abs(x - cx) - halfW, 0);
        const dy = Math.max(Math.abs(y - cy) - halfH, 0);
        return dx * dx + dy * dy < radiusMm * radiusMm;
      },
    };
  }
  const rings = region.kind === "corridor" ? [region.line] : region.rings.map(openRing);
  const middle = at ?? boxMiddle(plan.projection, rings.flat());
  const view = frameView({ ...spec, center: middle });
  const origin = plan.projection.toPlane(middle);
  const onPaper = (point: LatLon): Point => {
    const plane = plan.projection.toPlane(point);
    return { x: (plane.x - origin.x) * view.mmPerPlaneMeter, y: (plane.y - origin.y) * view.mmPerPlaneMeter };
  };
  const paperRings = rings.map((ring) => ring.map(onPaper));
  const all = paperRings.flat();
  // The box has its middle at the middle of the grid, so a rounding of the middle does not put the region out of the grid.
  const reachX = all.reduce((reach, point) => Math.max(reach, Math.abs(point.x)), 0);
  const reachY = all.reduce((reach, point) => Math.max(reach, Math.abs(point.y)), 0);
  const pageAt = (x: number, y: number): Rect => ({ x: x - halfW, y: y - halfH, w: plan.widthMm, h: plan.heightMm });
  if (region.kind === "corridor") {
    const halfWidthMm = region.halfWidthMeters * view.mmPerMeter;
    const line = paperRings[0]!;
    return { middle, boxWidthMm: 2 * (reachX + halfWidthMm), boxHeightMm: 2 * (reachY + halfWidthMm), shows: (x, y) => rectLineDistance(pageAt(x, y), line) < halfWidthMm };
  }
  const polygon: Region = { kind: "polygon", points: paperRings[0]!.map(pair), holes: paperRings.slice(1).map((ring) => ring.map(pair)) };
  return { middle, boxWidthMm: 2 * reachX, boxHeightMm: 2 * reachY, shows: (x, y) => regionHitsRect(polygon, pageAt(x, y)) };
}

/**
 * This function gives the point on the Earth at the middle of the box of the points on the plane of the projection.
 * The function rounds the middle to 0.001 of a unit of the plane.
 *
 * Thus a middle at the center of `azimuthalEquidistant` is exactly that center.
 * In geo 0.5.22, the scale factor of that projection is not stable at a point less than 1e-9 degrees from its center.
 *
 * @throws MapError - The code is `atlas`. A point is not on the plane of the projection.
 */
function boxMiddle(projection: Projection, points: readonly LatLon[]): LatLon {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const point of points) {
    const plane = projection.toPlane(point);
    if (!(Number.isFinite(plane.x) && Number.isFinite(plane.y))) throw new MapError("atlas", `The point ${point.lat}, ${point.lon} of the region is not on the plane of the projection`);
    minX = Math.min(minX, plane.x);
    minY = Math.min(minY, plane.y);
    maxX = Math.max(maxX, plane.x);
    maxY = Math.max(maxY, plane.y);
  }
  const round = (value: number): number => Math.round(value * 1000) / 1000 + 0;
  return projection.fromPlane({ x: round((minX + maxX) / 2), y: round((minY + maxY) / 2) });
}

/** This function gives the corner of a ring of `@mark1russell7/layout-contract` for a point. */
function pair(point: Point): readonly [number, number] {
  return [point.x, point.y];
}

/**
 * This function gives the shortest distance from a rectangle to a line of points on the plane. A line of one point is that point.
 *
 * The home of geometry on a plane, `@mark1russell7/layout-contract`, has no distance between a rectangle and a segment.
 * This function makes it from the functions of that home. The function belongs in that home.
 */
function rectLineDistance(rect: Rect, line: readonly Point[]): number {
  const box: Region = { kind: "rect", ...rect };
  const corners: Point[] = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.h },
    { x: rect.x, y: rect.y + rect.h },
  ];
  let best = pointRegionDistance(line[0]!, box);
  for (let i = 1; i < line.length && best > 0; i += 1) {
    const a = line[i - 1]!;
    const b = line[i]!;
    // A segment that goes through the rectangle with its two ends outside crosses a side of the rectangle.
    if (corners.some((corner, k) => segmentsCross(a, b, corner, corners[(k + 1) % 4]!))) return 0;
    best = Math.min(best, pointRegionDistance(b, box), ...corners.map((corner) => pointSegmentDistance(corner, a, b)));
  }
  return best;
}

/**
 * This function gives the outline of each page of an atlas as a polygon feature, with the name of the page in the property `id`.
 * A layer of an index map draws them. Each edge has `pointsPerEdge` points, because the edges of the pages are curves on the Earth.
 *
 * @throws MapError - The code is `atlas`. The number of points is not an integer of 1 or more.
 */
export function atlasOutlines(atlas: Atlas | RegionAtlas, pointsPerEdge = 16): Feature[] {
  if (!(Number.isInteger(pointsPerEdge) && pointsPerEdge >= 1)) throw new MapError("atlas", `The number of points ${pointsPerEdge} of an edge is not an integer of 1 or more`);
  return atlas.pages.map((page) => {
    const view = frameView(page.frame);
    const { widthMm: w, heightMm: h } = page.frame;
    const ring: [number, number][] = [];
    for (let i = 0; i < pointsPerEdge; i += 1) ring.push(lonLat(view.fromPaper({ x: (i / pointsPerEdge) * w, y: 0 })));
    for (let i = 0; i < pointsPerEdge; i += 1) ring.push(lonLat(view.fromPaper({ x: w, y: (i / pointsPerEdge) * h })));
    for (let i = 0; i < pointsPerEdge; i += 1) ring.push(lonLat(view.fromPaper({ x: w - (i / pointsPerEdge) * w, y: h })));
    for (let i = 0; i < pointsPerEdge; i += 1) ring.push(lonLat(view.fromPaper({ x: 0, y: h - (i / pointsPerEdge) * h })));
    // GeoJSON gives the outer ring of a polygon in the counterclockwise direction. The walk on the paper is clockwise, so it is reversed.
    ring.reverse();
    ring.push(ring[0]!);
    return { type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: { id: page.id } };
  });
}

/**
 * This function gives the frame of an index map of an atlas. The frame shows all the pages of the grid in the space, at the largest scale.
 * Its center is the middle of the grid.
 *
 * @throws MapError - The code is `frame`.
 */
export function atlasIndexFrame(atlas: Atlas | RegionAtlas, widthMm: number, heightMm: number): Frame {
  const { plan } = atlas;
  checkFrame({ scale: plan.scale, widthMm, heightMm });
  const overlapMm = plan.overlapMm ?? ATLAS_OVERLAP_MM;
  const gridWidthMm = (atlas.columns - 1) * (plan.widthMm - overlapMm) + plan.widthMm;
  const gridHeightMm = (atlas.rows - 1) * (plan.heightMm - overlapMm) + plan.heightMm;
  const scale = plan.scale * Math.max(gridWidthMm / widthMm, gridHeightMm / heightMm);
  const center = "middle" in atlas ? atlas.middle : atlas.plan.center;
  return { projection: plan.projection, center, scale, widthMm, heightMm };
}

/** This function gives the GeoJSON position `[lon, lat]` of a point. */
function lonLat(point: LatLon): [number, number] {
  return [point.lon, point.lat];
}
