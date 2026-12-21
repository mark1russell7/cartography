import { describe, expect, it } from "vitest";
import { frameFromData, MAP_RECORD, pickAt } from "./catalog.ts";
import { featureCenter } from "./catalog-pick.ts";
import { frameView } from "./frame.ts";
import type { MapDocument } from "./render.ts";

const SOURCE = { title: "A source", license: "CC0 1.0" };
const FRAME = frameFromData({ center: { lat: 45, lon: 10 }, scale: 5000, widthMm: 120, heightMm: 80 });
const view = frameView(FRAME);
/** This function gives the position on the Earth that is at a point of the paper. */
const at = (x: number, y: number): [number, number] => {
  const p = view.fromPaper({ x, y });
  return [p.lon, p.lat];
};
const square = (x0: number, y0: number, x1: number, y1: number) => [[at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1), at(x0, y0)]];

const MAP: MapDocument = {
  id: "test",
  title: "Test",
  frame: FRAME,
  layers: [
    { id: "area", features: [{ type: "Feature", properties: { name: "Area" }, geometry: { type: "Polygon", coordinates: square(20, 20, 100, 60) } }], style: { fill: { gray: 0.9 } }, source: SOURCE },
    { id: "line", features: [{ type: "Feature", properties: null, geometry: { type: "LineString", coordinates: [at(20, 40), at(100, 40)] } }], style: { stroke: { widthMm: 0.5 } }, source: SOURCE },
    {
      id: "point",
      features: [
        { type: "Feature", properties: null, geometry: { type: "Point", coordinates: at(60, 40) } },
        { type: "Feature", properties: { hidden: true }, geometry: { type: "Point", coordinates: at(30, 30) } },
      ],
      filter: { property: "hidden", exists: false },
      style: { point: { symbol: "circle", sizeMm: 2 } },
      source: SOURCE,
    },
  ],
};

describe("pickAt", () => {
  it("gives a point before a line, and a line before the area under it", () => {
    expect(pickAt(MAP, { x: 60, y: 40.5 }, 2)).toMatchObject({ layer: 2, index: 0 });
    expect(pickAt(MAP, { x: 80, y: 41 }, 2)).toMatchObject({ layer: 1, index: 0 });
    expect(pickAt(MAP, { x: 80, y: 55 }, 2)).toMatchObject({ layer: 0, index: 0, distanceMm: 0 });
  });

  it("gives nothing for a point outside the frame, and nothing for empty paper", () => {
    expect(pickAt(MAP, { x: -1, y: 10 }, 2)).toBeUndefined();
    expect(pickAt(MAP, { x: 121, y: 10 }, 2)).toBeUndefined();
    expect(pickAt(MAP, { x: 5, y: 5 }, 2)).toBeUndefined();
  });

  it("does not pick a feature that the filter hides", () => {
    // The hidden point is at (30, 30), inside the area, so the area is the hit and not the point.
    expect(pickAt(MAP, { x: 30, y: 30 }, 1)).toMatchObject({ layer: 0 });
  });

  it("does not pick the hole of an area", () => {
    const ring = square(20, 20, 100, 60)[0]!;
    const hole = square(40, 30, 60, 50)[0]!;
    const holed: MapDocument = { ...MAP, layers: [{ ...MAP.layers[0]!, features: [{ type: "Feature", properties: null, geometry: { type: "Polygon", coordinates: [ring, hole] } }] }] };
    expect(pickAt(holed, { x: 50, y: 40 }, 1)).toBeUndefined();
    expect(pickAt(holed, { x: 30, y: 25 }, 1)).toMatchObject({ layer: 0 });
  });

  it("reads the collections and the multi parts", () => {
    const layer = {
      id: "many",
      features: [
        { type: "Feature" as const, properties: null, geometry: { type: "GeometryCollection" as const, geometries: [{ type: "Point" as const, coordinates: at(10, 10) }, { type: "MultiPoint" as const, coordinates: [at(90, 10), at(95, 10)] }] } },
        { type: "Feature" as const, properties: null, geometry: { type: "MultiLineString" as const, coordinates: [[at(10, 70), at(30, 70)], [at(50, 70), at(70, 70)]] } },
        { type: "Feature" as const, properties: null, geometry: { type: "MultiPolygon" as const, coordinates: [square(80, 65, 90, 75), square(100, 65, 110, 75)] } },
      ],
      style: { stroke: { widthMm: 0.4 } },
      source: SOURCE,
    };
    const many: MapDocument = { ...MAP, layers: [layer] };
    expect(pickAt(many, { x: 95, y: 10.5 }, 1)).toMatchObject({ index: 0 });
    expect(pickAt(many, { x: 60, y: 70 }, 1)).toMatchObject({ index: 1 });
    expect(pickAt(many, { x: 105, y: 70 }, 1)).toMatchObject({ index: 2 });
  });

  it("gives the same answer as the record preview: the preview map has a shelter at its center", () => {
    const preview = MAP_RECORD.preview.props;
    const frame = frameFromData(preview.frame);
    const layers = preview.layers.map((layer) => ({ ...layer, features: layer.features as never, style: layer.style as never }));
    expect(pickAt({ id: "p", title: "p", frame, layers }, { x: 60, y: 40 }, 2)).toMatchObject({ layer: 2, index: 0 });
  });
});

describe("featureCenter", () => {
  it("gives the middle of the box of a feature", () => {
    const center = featureCenter(MAP.layers[0]!.features[0]!, view);
    expect(center?.x).toBeCloseTo(60, 1);
    expect(center?.y).toBeCloseTo(40, 1);
  });

  it("gives nothing for a feature with no geometry", () => {
    expect(featureCenter({ type: "Feature", properties: null, geometry: null }, view)).toBeUndefined();
  });
});
