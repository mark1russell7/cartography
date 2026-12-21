import type { Feature, Geometry } from "@mark1russell7/geo";
import { pointPolylineDistance, pointRegionDistance, type Point, type Ring } from "@mark1russell7/layout-contract";
import { matchesFilter } from "./filter.ts";
import { frameView, type FrameView } from "./frame.ts";
import type { MapDocument } from "./render.ts";

/** A feature that a pick found: the place of its layer in the map and its place in the features of the layer. */
export interface MapPick {
  /** The place of the layer in the list of layers of the map. */
  readonly layer: number;
  /** The place of the feature in the features of the layer, before the filter. */
  readonly index: number;
  /** The distance from the point to the feature on the paper, in millimetres. An area that holds the point gives 0. */
  readonly distanceMm: number;
}

/** The pieces of a geometry on the paper: points, lines and areas as rings. */
interface Pieces {
  readonly points: Point[];
  readonly lines: Point[][];
  readonly areas: { readonly outer: Ring; readonly holes: Ring[] }[];
}

/** This function adds the pieces of a geometry to `into`. A position that the projection refuses gives no piece. */
function collect(geometry: Geometry, view: FrameView, into: Pieces): void {
  const paper = (position: readonly number[]): Point => {
    const point = view.toPaper({ lat: position[1] as number, lon: position[0] as number });
    return { x: point.x, y: point.y };
  };
  const ring = (positions: readonly (readonly number[])[]): Ring => positions.map((position) => {
    const point = paper(position);
    return [point.x, point.y] as const;
  });
  switch (geometry.type) {
    case "Point":
      into.points.push(paper(geometry.coordinates));
      return;
    case "MultiPoint":
      for (const position of geometry.coordinates) into.points.push(paper(position));
      return;
    case "LineString":
      into.lines.push(geometry.coordinates.map(paper));
      return;
    case "MultiLineString":
      for (const line of geometry.coordinates) into.lines.push(line.map(paper));
      return;
    case "Polygon": {
      const [outer, ...holes] = geometry.coordinates;
      if (outer !== undefined) into.areas.push({ outer: ring(outer), holes: holes.map(ring) });
      return;
    }
    case "MultiPolygon":
      for (const polygon of geometry.coordinates) {
        const [outer, ...holes] = polygon;
        if (outer !== undefined) into.areas.push({ outer: ring(outer), holes: holes.map(ring) });
      }
      return;
    case "GeometryCollection":
      for (const part of geometry.geometries) collect(part, view, into);
  }
}

/** This function gives the distance on the paper from a point to a feature, and `Infinity` for a feature that it cannot place. */
function distanceTo(feature: Feature, view: FrameView, at: Point): { readonly distance: number; readonly area: boolean } {
  if (feature.geometry === null) return { distance: Infinity, area: false };
  const pieces: Pieces = { points: [], lines: [], areas: [] };
  try {
    collect(feature.geometry, view, pieces);
  } catch {
    return { distance: Infinity, area: false };
  }
  let near = Infinity;
  for (const point of pieces.points) near = Math.min(near, Math.hypot(at.x - point.x, at.y - point.y));
  for (const line of pieces.lines) near = Math.min(near, pointPolylineDistance(at, line));
  let inside = Infinity;
  for (const area of pieces.areas) inside = Math.min(inside, pointRegionDistance(at, { kind: "polygon", points: area.outer, holes: area.holes }));
  return near <= inside ? { distance: near, area: false } : { distance: inside, area: true };
}

/**
 * This function finds the feature of a map under a point of the paper, in millimetres from the top left corner of the frame.
 * A point or a line within `toleranceMm` is a hit, and an area that holds the point is a hit. A line near the point wins over the area under it.
 * With equal hits, the layer on top wins. A layer filter is part of the map: a feature that the filter hides gives no hit.
 * The function gives `undefined` for a point outside the frame, or with no hit.
 */
export function pickAt(map: MapDocument, at: Point, toleranceMm: number): MapPick | undefined {
  const { widthMm, heightMm } = map.frame;
  if (!(at.x >= 0 && at.y >= 0 && at.x <= widthMm && at.y <= heightMm)) return undefined;
  const view = frameView(map.frame);
  let best: (MapPick & { readonly score: number }) | undefined;
  for (let l = map.layers.length - 1; l >= 0; l--) {
    const layer = map.layers[l]!;
    layer.features.forEach((feature, index) => {
      if (feature.geometry === null || (layer.filter !== undefined && !matchesFilter(layer.filter, feature))) return;
      const { distance, area } = distanceTo(feature, view, at);
      // A point or a line must be within the tolerance. An area must hold the point.
      if (area ? distance > 0 : distance > toleranceMm) return;
      // An area scores the tolerance, so a line or a point that is nearer than the tolerance wins over it.
      const score = area ? toleranceMm : distance;
      if (best === undefined || score < best.score) best = { layer: l, index, distanceMm: distance, score };
    });
  }
  return best === undefined ? undefined : { layer: best.layer, index: best.index, distanceMm: best.distanceMm };
}

/**
 * This function gives the middle of the box of a feature on the paper, for a mark on the map. It gives `undefined` for a feature with no position.
 */
export function featureCenter(feature: Feature, view: FrameView): Point | undefined {
  if (feature.geometry === null) return undefined;
  const pieces: Pieces = { points: [], lines: [], areas: [] };
  try {
    collect(feature.geometry, view, pieces);
  } catch {
    return undefined;
  }
  const all: Point[] = [...pieces.points, ...pieces.lines.flat(), ...pieces.areas.flatMap((area) => area.outer.map(([x, y]) => ({ x, y })))];
  if (all.length === 0) return undefined;
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}
