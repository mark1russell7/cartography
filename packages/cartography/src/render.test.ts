import type { Feature, Geometry, LatLon, Position } from "@mark1russell7/geo";
import { azimuthalEquidistant } from "@mark1russell7/geo/projection";
import { mulberry32, seedOf } from "@mark1russell7/rigor-generators";
import { describe, expect, it } from "vitest";
import { MapError } from "./errors.ts";
import { frameView, type FrameView } from "./frame.ts";
import { attributionLines, checkMap, fitFrame, frameAttribution, geometryPath, mapMargins, renderMap, type Layer, type MapDocument, type Source } from "./render.ts";
import { grayColor } from "./style.ts";

// A made-up town at a made-up center. It is not the place of a person.
const CENTER: LatLon = { lat: 45, lon: 10 };
const KM_LAT = 1 / 111.13;
const KM_LON = 1 / (111.41 * Math.cos((45 * Math.PI) / 180));
const TEST_SOURCE: Source = { title: "Made-up test data", license: "CC0 1.0" };
const OTHER_SOURCE: Source = { title: "Other test data", license: "CC BY 4.0", url: "https://example.org/license", date: "2026-11-21" };

function at(eastKm: number, northKm: number): Position {
  return [CENTER.lon + eastKm * KM_LON, CENTER.lat + northKm * KM_LAT];
}

function feature(geometry: Geometry, properties: Record<string, unknown> = {}): Feature {
  return { type: "Feature", geometry, properties };
}

function circle(radiusKm: number, count: number): Geometry {
  const ring: Position[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (2 * Math.PI * i) / count;
    ring.push(at(radiusKm * Math.cos(angle), radiusKm * Math.sin(angle)));
  }
  ring.push(ring[0]!);
  return { type: "Polygon", coordinates: [ring] };
}

const park = feature({ type: "Polygon", coordinates: [[at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), at(-1, -1)]] }, { kind: "park" });
const farPark = feature({ type: "Polygon", coordinates: [[at(50, 50), at(51, 50), at(51, 51), at(50, 50)]] }, { kind: "park" });
const mainRoad = feature({ type: "LineString", coordinates: [at(-3, 0), at(3, 0)] }, { highway: "primary" });
const track = feature({ type: "LineString", coordinates: [at(0, -3), at(0, 3)] }, { highway: "track" });
const wells = feature({ type: "MultiPoint", coordinates: [at(0.5, 0.5), at(40, 40)] });

function map(layers: readonly Layer[], extra: Partial<MapDocument> = {}): MapDocument {
  return {
    id: "test-map",
    title: "A test map <of a made-up town> & its roads",
    frame: { projection: azimuthalEquidistant(CENTER), center: CENTER, scale: 24000, widthMm: 180, heightMm: 240 },
    layers,
    ...extra,
  };
}

const LAYERS: readonly Layer[] = [
  { id: "parks", features: [park, farPark], style: { fill: { gray: 0.85, hatch: { angleDegrees: 45, spacingMm: 2, widthMm: 0.2 } }, stroke: { widthMm: 0.2 } }, source: TEST_SOURCE, legend: "Park" },
  { id: "roads", features: [mainRoad, track], filter: { property: "highway", in: ["primary"] }, style: { stroke: { widthMm: 0.6 } }, source: TEST_SOURCE, legend: "Main road" },
  { id: "wells", features: [wells], style: { point: { symbol: "circle", sizeMm: 2 } }, source: OTHER_SOURCE, legend: "Well" },
];

function group(svg: string, id: string): string {
  const match = new RegExp(`<g id="${id}">(.*?)</g>`).exec(svg);
  expect(match, id).not.toBeNull();
  return match![1]!;
}

describe("renderMap", () => {
  const svg = renderMap(map(LAYERS));

  it("gives an SVG in millimetres with the title, the clip and the frame", () => {
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="180mm" height="[\d.]+mm" viewBox="0 0 180 [\d.]+"/);
    expect(svg).toContain(`aria-label="A test map &lt;of a made-up town&gt; &amp; its roads"`);
    expect(svg).toContain("<title>A test map &lt;of a made-up town&gt; &amp; its roads</title>");
    expect(svg).toContain(`<clipPath id="test-map-clip">`);
    expect(svg).toContain(`<g clip-path="url(#test-map-clip)">`);
    expect(svg.endsWith("</svg>")).toBe(true);
  });

  it("starts each identifier with the identifier of the map", () => {
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]!);
    expect(ids).toEqual(["test-map-clip", "test-map-parks-hatch", "test-map-parks", "test-map-roads", "test-map-wells"]);
    expect(group(svg, "test-map-parks")).toContain(`fill="url(#test-map-parks-hatch)"`);
  });

  it("keeps the features on the frame, and removes the features off the frame", () => {
    // The near park gives a gray path and a hatch path. The far park gives nothing.
    expect(group(svg, "test-map-parks").match(/<path /g)).toHaveLength(2);
    expect(group(svg, "test-map-wells").match(/<circle /g)).toHaveLength(1);
  });

  it("applies the filter of a layer", () => {
    const roads = group(svg, "test-map-roads");
    expect(roads.match(/<path /g)).toHaveLength(1);
    // The main road goes from west to east, so its two points have almost the same y. The clip cuts its ends out of the frame.
    const [, x1, y1, x2, y2] = /M(-?[\d.]+) (-?[\d.]+)L(-?[\d.]+) (-?[\d.]+)/.exec(roads)!.map(Number);
    expect(y1).toBeCloseTo(y2!, 1);
    expect(x1).toBeLessThan(0);
    expect(x2).toBeGreaterThan(180);
  });

  it("clips a long line to the frame, and gives one part for each pass across the frame", () => {
    // A line of 241 points from 30 km west to 30 km east, then back 20 km to the north: the frame is 4.3 km wide.
    const west = Array.from({ length: 241 }, (_, i) => at(-30 + i * 0.25, 0));
    const back = Array.from({ length: 241 }, (_, i) => at(30 - i * 0.25, 1));
    const long: Layer = { id: "long", features: [feature({ type: "MultiLineString", coordinates: [west, back] })], style: { stroke: { widthMm: 0.5 } }, source: TEST_SOURCE };
    const path = group(renderMap(map([long])), "test-map-long");
    expect(path.match(/M/g)).toHaveLength(2);
    const values = [...path.matchAll(/(-?[d.]+) (-?[d.]+)/g)].map((match) => [Number(match[1]), Number(match[2])] as const);
    expect(values.length).toBeLessThan(60);
    for (const [x, y] of values) {
      expect(x).toBeGreaterThanOrEqual(-1.5);
      expect(x).toBeLessThanOrEqual(181.5);
      expect(y).toBeGreaterThanOrEqual(-1.5);
      expect(y).toBeLessThanOrEqual(241.5);
    }
  });

  it("puts the lines of a layer in one path with the option merge, and keeps the same path data", () => {
    const roads: Layer = { id: "roads", features: [mainRoad, track, park, wells], style: { stroke: { widthMm: 0.6, dashMm: [2, 1] }, point: { symbol: "circle", sizeMm: 2 } }, source: TEST_SOURCE };
    const split = group(renderMap(map([roads]), { paths: { relative: true, decimals: 1 } }), "test-map-roads");
    const merged = group(renderMap(map([roads]), { paths: { relative: true, decimals: 1, merge: true } }), "test-map-roads");
    // A line has fill="none" and then its stroke. The area with no fill has fill="none" and then fill-rule.
    const lines = (body: string): string[] => [...body.matchAll(/<path d="([^"]*)" fill="none" stroke=/g)].map((match) => match[1]!);
    expect(lines(split)).toHaveLength(2);
    expect(lines(merged)).toEqual([lines(split).join("")]);
    // The area and the point stay as they are, above the one path of the lines.
    const rest = (body: string): string => body.replace(/<path d="[^"]*" fill="none" stroke=[^>]*\/>/g, "");
    expect(rest(merged)).toBe(rest(split));
    expect(merged.length).toBeLessThan(split.length);
  });

  it("does not change a layer with no stroke or with no line, with the option merge", () => {
    const parks = LAYERS[0]!;
    const wellsLayer = LAYERS[2]!;
    for (const layer of [parks, wellsLayer]) {
      expect(renderMap(map([layer]), { paths: { merge: true } })).toBe(renderMap(map([layer])));
    }
  });

  it("clips an area to the frame, and gives one path for an area with no hatch", () => {
    const big = feature({ type: "Polygon", coordinates: [[at(-20, -20), at(20, -20), at(20, 20), at(-20, 20), at(-20, -20)]] });
    const water: Layer = { id: "water", features: [big, farPark], style: { fill: { gray: 0.7 }, stroke: { widthMm: 0.3 } }, source: TEST_SOURCE };
    const paths = group(renderMap(map([water])), "test-map-water");
    expect(paths.match(/<path /g)).toHaveLength(1);
    expect(paths).toContain(`fill="${grayColor(0.7)}"`);
    expect(paths).toContain("stroke-width=");
    const values = [...paths.matchAll(/[ML](-?[d.]+) (-?[d.]+)/g)].map((match) => [Number(match[1]), Number(match[2])] as const);
    expect(values.length).toBeLessThanOrEqual(6);
    for (const [x, y] of values) {
      expect(Math.min(Math.abs(x + 1.3), Math.abs(x - 181.3))).toBeLessThan(1e-9);
      expect(Math.min(Math.abs(y + 1.3), Math.abs(y - 241.3))).toBeLessThan(1e-9);
    }
  });

  it("puts the scale bars, the legend, the north arrow and the attribution below the map", () => {
    expect(svg.match(/class="scale-bar"/g)).toHaveLength(2);
    expect(svg).toContain(">Park</text>");
    expect(svg).toContain(">Main road</text>");
    expect(svg).toContain(">Well</text>");
    expect(svg).toContain(`class="north-arrow"`);
    expect(svg).toContain(">Scale 1:24,000 at the center. Projection: Azimuthal equidistant.</text>");
    expect(svg).toContain(">Data: Made-up test data. License: CC0 1.0.</text>");
  });

  it("gives no scale bar and no north arrow when the map asks for none", () => {
    const plain = renderMap(map(LAYERS, { scaleBar: "none", northArrow: false }));
    expect(plain).not.toContain("scale-bar");
    expect(plain).not.toContain("north-arrow");
    expect(renderMap(map(LAYERS, { scaleBar: "metric" })).match(/class="scale-bar"/g)).toHaveLength(1);
  });

  it("simplifies the areas of a layer to the tolerance on the paper", () => {
    const round = feature(circle(1, 2000));
    const layer = (simplifyMm?: number): Layer => ({ id: "round", features: [round], style: { stroke: { widthMm: 0.2 } }, source: TEST_SOURCE, ...(simplifyMm === undefined ? {} : { simplifyMm }) });
    const count = (doc: string): number => group(doc, "test-map-round").match(/L/g)!.length;
    const full = count(renderMap(map([layer()])));
    const simplified = count(renderMap(map([layer(0.2)])));
    expect(full).toBe(2000);
    expect(simplified).toBeLessThan(200);
    expect(simplified).toBeGreaterThan(8);
  });

  it("simplifies the lines of a layer to the tolerance on the paper", () => {
    const ring = (circle(1, 2000) as Extract<Geometry, { type: "Polygon" }>).coordinates[0]!;
    const arc = ring.slice(0, 1001);
    const lines: Feature[] = [
      { type: "Feature", geometry: { type: "LineString", coordinates: arc }, properties: {} },
      { type: "Feature", geometry: { type: "MultiLineString", coordinates: [ring.slice(1000, 1501), ring.slice(1500)] }, properties: {} },
    ];
    const layer = (simplifyMm?: number): Layer => ({ id: "lines", features: lines, style: { stroke: { widthMm: 0.2 } }, source: TEST_SOURCE, ...(simplifyMm === undefined ? {} : { simplifyMm }) });
    const count = (doc: string): number => group(doc, "test-map-lines").match(/L/g)!.length;
    const full = count(renderMap(map([layer()])));
    const simplified = count(renderMap(map([layer(0.2)])));
    expect(full).toBe(2000);
    expect(simplified).toBeLessThan(200);
    expect(simplified).toBeGreaterThan(8);
  });
});

function sizeOf(svg: string): { width: number; height: number } {
  const match = /^<svg [^>]*?width="([\d.]+)mm" height="([\d.]+)mm"/.exec(svg);
  expect(match).not.toBeNull();
  return { width: Number(match![1]), height: Number(match![2]) };
}

// A made-up font: each character is two times the size of the font.
const WIDE_FONT = { family: "Test Sans", measure: (text: string, sizeMm: number): number => text.length * sizeMm * 2 };

describe("mapMargins", () => {
  it("gives the space below the frame for the legend below", () => {
    // Two scale bars and three legend entries in two columns give two rows. The attribution block has three lines.
    expect(mapMargins(map(LAYERS))).toEqual({ rightMm: 0, belowMm: 2 + 2 * 4.5 + 2.5 + 2 * 3 + 1.5, leastHeightMm: 0 });
    expect(sizeOf(renderMap(map(LAYERS)))).toEqual({ width: 180, height: 240 + 21 });
  });

  it("gives the column at the side, with an estimate of the widths of the texts when the options have no font", () => {
    // The widest text is "Main road": 9 characters of 0.6 of 2.4 mm. That is less than the least width of 30 mm.
    expect(mapMargins(map(LAYERS, { legendPlace: "side" }))).toEqual({ rightMm: 3 + 30, belowMm: 2 + 2.5 + 2 * 3 + 1.5, leastHeightMm: 1 + 5 * 4.5 + 1.5 });
  });

  it("measures the legend texts with the label font of the options", () => {
    const margins = mapMargins(map(LAYERS, { legendPlace: "side" }), { labelFont: WIDE_FONT });
    expect(margins.rightMm).toBeCloseTo(3 + 7.5 + 9 * 2.4 * 2 + 1, 9);
  });

  it("does not change with the size of the frame", () => {
    for (const legendPlace of ["below", "side"] as const) {
      const small = map(LAYERS, { legendPlace });
      const large: MapDocument = { ...small, frame: { ...small.frame, widthMm: 600, heightMm: 900 } };
      expect(mapMargins(large)).toEqual(mapMargins(small));
    }
  });

  it("gives no column when the map has no scale bar and no legend", () => {
    const plain = map([{ ...LAYERS[1]!, legend: undefined as never }], { scaleBar: "none", legendPlace: "side" });
    expect(mapMargins(plain)).toEqual({ rightMm: 0, belowMm: 2 + 2.5 + 1 * 3 + 1.5, leastHeightMm: 0 });
  });
});

describe("renderMap with the legend at the side", () => {
  const side = map(LAYERS, { legendPlace: "side" });
  const svg = renderMap(side);

  it("makes the SVG wider by the column, and keeps the attribution block below the frame", () => {
    const margins = mapMargins(side);
    expect(sizeOf(svg)).toEqual({ width: 180 + margins.rightMm, height: 240 + margins.belowMm });
    expect(svg).toContain(`<text x="0.5" y="${240 + 4.5}" font-size="2.2">Scale 1:24,000 at the center. Projection: Azimuthal equidistant.</text>`);
  });

  it("puts the scale bars and the legend in the column at the right of the frame", () => {
    expect(svg.match(/class="scale-bar"/g)).toHaveLength(2);
    const bar = /<g class="scale-bar"><rect x="([\d.]+)" y="([\d.]+)"/.exec(svg)!;
    expect(Number(bar[1])).toBe(183);
    expect(Number(bar[2])).toBe(1);
    expect(svg).toContain(`<text x="190.5" y="${1 + 2 * 4.5 + 1.5 + 2.9}" font-size="2.4">Park</text>`);
    expect(svg).toContain(`<text x="190.5" y="${1 + 3 * 4.5 + 1.5 + 2.9}" font-size="2.4">Main road</text>`);
  });

  it("keeps each scale bar and its label in the column", () => {
    // The bar of 1:24,000 is at most 18 mm, the column minus 12 mm for the label.
    for (const match of svg.matchAll(/<g class="scale-bar">(.*?)<\/g>/g)) {
      const xs = [...match[1]!.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)].map((rect) => Number(rect[1]) + Number(rect[2]));
      expect(Math.max(...xs)).toBeLessThanOrEqual(183 + 30 - 12 + 0.02);
    }
  });

  it("makes the SVG taller when the frame is shorter than the column", () => {
    const short: MapDocument = { ...side, frame: { ...side.frame, heightMm: 10 } };
    const margins = mapMargins(short);
    expect(sizeOf(renderMap(short)).height).toBeCloseTo(margins.leastHeightMm + margins.belowMm, 2);
  });
});

describe("fitFrame", () => {
  const below = 21;
  const sideRight = 33;
  const sideBelow = 12;

  it("gives the place of the legend with the largest frame", () => {
    // 200 by 300 mm: below gives 200 by 279 mm, the side gives 167 by 288 mm.
    expect(fitFrame(map(LAYERS), [{ widthMm: 200, heightMm: 300 }])).toEqual({ widthMm: 200, heightMm: 300 - below, legendPlace: "below", space: 0 });
    // 400 by 60 mm: below gives 400 by 39 mm, the side gives 367 by 48 mm.
    expect(fitFrame(map(LAYERS), [{ widthMm: 400, heightMm: 60 }])).toEqual({ widthMm: 400 - sideRight, heightMm: 60 - sideBelow, legendPlace: "side", space: 0 });
  });

  it("examines only the places of the options", () => {
    expect(fitFrame(map(LAYERS), [{ widthMm: 200, heightMm: 300 }], { places: ["side"] })).toEqual({ widthMm: 167, heightMm: 288, legendPlace: "side", space: 0 });
  });

  it("gives the space of the largest frame from a list of spaces", () => {
    // A paper with a heading of 20 mm: 300 by 100 mm gives a frame of 300 by 59 mm. In portrait, 100 by 280 mm gives 100 by 259 mm.
    const spaces = [{ widthMm: 300, heightMm: 100 - 20 }, { widthMm: 100, heightMm: 300 - 20 }];
    expect(fitFrame(map(LAYERS), spaces.slice(0, 1), { places: ["below"] }).space).toBe(0);
    expect(fitFrame(map(LAYERS), spaces, { places: ["below"] })).toEqual({ widthMm: 100, heightMm: 280 - below, legendPlace: "below", space: 1 });
    expect(() => fitFrame(map(LAYERS), [])).toThrow(expect.objectContaining({ code: "frame" }));
  });

  it("gives a frame whose SVG fills the space", () => {
    for (const space of [{ widthMm: 200, heightMm: 300 }, { widthMm: 400, heightMm: 60 }]) {
      const fit = fitFrame(map(LAYERS), [space], { labelFont: WIDE_FONT });
      const fitted = map(LAYERS, { legendPlace: fit.legendPlace });
      const size = sizeOf(renderMap({ ...fitted, frame: { ...fitted.frame, widthMm: fit.widthMm, heightMm: fit.heightMm } }, { labelFont: WIDE_FONT }));
      expect(size.width).toBeCloseTo(space.widthMm, 1);
      expect(size.height).toBeCloseTo(space.heightMm, 1);
    }
  });

  it("skips the side when the frame is shorter than the column", () => {
    // 100 by 30 mm: the side gives a frame of 18 mm, less than the column of 25 mm.
    expect(fitFrame(map(LAYERS), [{ widthMm: 100, heightMm: 30 }]).legendPlace).toBe("below");
    expect(() => fitFrame(map(LAYERS), [{ widthMm: 100, heightMm: 30 }], { places: ["side"] })).toThrow(expect.objectContaining({ code: "frame" }));
  });

  it("refuses a space or a place that is not correct", () => {
    expect(() => fitFrame(map(LAYERS), [{ widthMm: 200, heightMm: 300 }, { widthMm: 0, heightMm: 300 }])).toThrow(expect.objectContaining({ code: "frame" }));
    expect(() => fitFrame(map(LAYERS), [{ widthMm: Number.NaN, heightMm: 300 }])).toThrow(MapError);
    expect(() => fitFrame(map(LAYERS), [{ widthMm: 200, heightMm: 300 }], { places: ["top" as never] })).toThrow(expect.objectContaining({ code: "style" }));
  });
});

describe("attributionLines", () => {
  it("names each source one time, with its license, its address and its date", () => {
    expect(attributionLines(map(LAYERS))).toEqual([
      "Scale 1:24,000 at the center. Projection: Azimuthal equidistant.",
      "Data: Made-up test data. License: CC0 1.0.",
      "Data: Other test data. License: CC BY 4.0. https://example.org/license Date: 2026-11-21.",
    ]);
  });
});

describe("frameAttribution", () => {
  it("gives the lines of attributionLines from a frame and a list of sources", () => {
    const doc = map(LAYERS);
    expect(frameAttribution(doc.frame, doc.layers.map((layer) => layer.source))).toEqual(attributionLines(doc));
  });

  it("names each source one time, in the sequence of the list, and a frame with no source has only its scale", () => {
    const { frame } = map(LAYERS);
    const a = { title: "A", license: "CC0 1.0" };
    const b = { title: "B", license: "ODbL 1.0", url: "https://example.org/b" };
    expect(frameAttribution(frame, [b, a, b]).slice(1)).toEqual(["Data: B. License: ODbL 1.0. https://example.org/b", "Data: A. License: CC0 1.0."]);
    expect(frameAttribution(frame, [])).toEqual(["Scale 1:24,000 at the center. Projection: Azimuthal equidistant."]);
  });

  it("leaves out the scale with the option scale false, for a screen map", () => {
    const { frame } = map(LAYERS);
    const a = { title: "A", license: "CC0 1.0" };
    expect(frameAttribution(frame, [a], { scale: false })).toEqual(["Projection: Azimuthal equidistant.", "Data: A. License: CC0 1.0."]);
    expect(frameAttribution(frame, [a], { scale: true })).toEqual(frameAttribution(frame, [a]));
  });

  it("refuses a source with no title or no license, and names its place in the list", () => {
    const { frame } = map(LAYERS);
    const good = { title: "A", license: "CC0 1.0" };
    expect(() => frameAttribution(frame, [good, { title: "B", license: "" }])).toThrow(/the item 2 of the list of sources has no license/);
    expect(() => frameAttribution(frame, [null as never])).toThrow(expect.objectContaining({ code: "source", message: "The item 1 of the list of sources has no source" }));
  });
});

describe("checkMap", () => {
  const roads = LAYERS[1]!;

  it("refuses an identifier that is not correct, and two layers with one identifier", () => {
    expect(() => checkMap(map(LAYERS, { id: "Test Map" }))).toThrow(expect.objectContaining({ code: "id" }));
    expect(() => checkMap(map([roads, { ...roads, id: "2roads" }]))).toThrow(expect.objectContaining({ code: "id" }));
    expect(() => checkMap(map([roads, roads]))).toThrow(expect.objectContaining({ code: "id" }));
  });

  it("refuses a layer with no source, or a source with no title or no license", () => {
    for (const source of [undefined, { title: "", license: "CC0 1.0" }, { title: "Data", license: " " }]) {
      expect(() => checkMap(map([{ ...roads, source: source as never }]))).toThrow(expect.objectContaining({ code: "source" }));
    }
  });

  it("refuses a filter, a style or a tolerance that is not correct", () => {
    expect(() => checkMap(map([{ ...roads, filter: { geometry: "volume" } as never }]))).toThrow(expect.objectContaining({ code: "filter" }));
    expect(() => checkMap(map([{ ...roads, style: {} }]))).toThrow(expect.objectContaining({ code: "style" }));
    expect(() => checkMap(map([{ ...roads, simplifyMm: 0 }]))).toThrow(MapError);
    expect(() => checkMap(map(LAYERS))).not.toThrow();
  });

  it("refuses a place of the legend that is not below or side", () => {
    expect(() => checkMap(map(LAYERS, { legendPlace: "top" as never }))).toThrow(expect.objectContaining({ code: "style" }));
    expect(() => checkMap(map(LAYERS, { legendPlace: "side" }))).not.toThrow();
  });
});

describe("geometryPath", () => {
  // A view that puts the longitude on x and the latitude on y, so the path data is easy to read.
  const PLAIN = { toPaper: (point: LatLon) => ({ x: point.lon, y: point.lat }) } as unknown as FrameView;
  const square: Geometry = { type: "Polygon", coordinates: [[[10, 20], [30, 20], [30, 40], [10, 40], [10, 20]]] };

  it("gives the path data of a known polygon", () => {
    expect(geometryPath(PLAIN, square)).toBe("M10 20L30 20L30 40L10 40L10 20Z");
  });

  it("gives one closed ring for each ring of each polygon of a multi-polygon", () => {
    const geometry: Geometry = {
      type: "MultiPolygon",
      coordinates: [
        [[[0, 0], [4, 0], [4, 4], [0, 0]], [[1, 1], [2, 1], [2, 2], [1, 1]]],
        [[[-1.5, 0.25], [-1, 0.25], [-1, 0.75], [-1.5, 0.25]]],
      ],
    };
    expect(geometryPath(PLAIN, geometry)).toBe("M0 0L4 0L4 4L0 0ZM1 1L2 1L2 2L1 1ZM-1.5 0.25L-1 0.25L-1 0.75L-1.5 0.25Z");
  });

  it("gives open paths for lines, nothing for points, and each part of a collection", () => {
    expect(geometryPath(PLAIN, { type: "LineString", coordinates: [[1, 2], [3, 4]] })).toBe("M1 2L3 4");
    expect(geometryPath(PLAIN, { type: "MultiLineString", coordinates: [[[1, 2], [3, 4]], [[5, 6], [7, 8]]] })).toBe("M1 2L3 4M5 6L7 8");
    expect(geometryPath(PLAIN, { type: "Point", coordinates: [1, 2] })).toBe("");
    expect(geometryPath(PLAIN, { type: "MultiPoint", coordinates: [[1, 2]] })).toBe("");
    const collection: Geometry = { type: "GeometryCollection", geometries: [square, { type: "Point", coordinates: [0, 0] }, { type: "LineString", coordinates: [[1, 2], [3, 4]] }] };
    expect(geometryPath(PLAIN, collection)).toBe("M10 20L30 20L30 40L10 40L10 20ZM1 2L3 4");
  });

  it("rounds each value to the number of decimals, 2 by default, with no -0", () => {
    const line: Geometry = { type: "LineString", coordinates: [[1.23456, -0.0001], [2.5, 3.14159]] };
    expect(geometryPath(PLAIN, line)).toBe("M1.23 0L2.5 3.14");
    expect(geometryPath(PLAIN, line, { decimals: 0 })).toBe("M1 0L3 3");
    expect(geometryPath(PLAIN, line, { decimals: 4 })).toBe("M1.2346 -0.0001L2.5 3.1416");
  });

  it("refuses a number of decimals that is not an integer from 0 to 10", () => {
    for (const decimals of [-1, 1.5, 11, Number.NaN]) {
      expect(() => geometryPath(PLAIN, square, { decimals }), String(decimals)).toThrow(expect.objectContaining({ code: "style" }));
      expect(() => geometryPath(PLAIN, square, { decimals, relative: true }), String(decimals)).toThrow(expect.objectContaining({ code: "style" }));
    }
  });

  it("gives the short relative form of a known polygon and a known line", () => {
    expect(geometryPath(PLAIN, square, { relative: true })).toBe("M10 20l20 0 0 20-20 0z");
    expect(geometryPath(PLAIN, { type: "LineString", coordinates: [[0.3, -0.25], [0.1, 0.05]] }, { relative: true })).toBe("M.3-.25l-.2 .3");
    expect(geometryPath(PLAIN, { type: "MultiLineString", coordinates: [[[1, 2], [3, 4]], [[5, 6], [7, 8]]] }, { relative: true })).toBe("M1 2l2 2M5 6l2 2");
  });

  it("leaves out a step of zero after the rounding, and keeps a point alone as its move", () => {
    expect(geometryPath(PLAIN, { type: "LineString", coordinates: [[1, 1], [1.001, 1], [2, 1]] }, { relative: true })).toBe("M1 1l1 0");
    expect(geometryPath(PLAIN, { type: "LineString", coordinates: [[1, 1], [1.004, 1.004]] }, { relative: true })).toBe("M1 1");
    expect(geometryPath(PLAIN, { type: "LineString", coordinates: [[1.04, 1], [2.06, 1]] }, { relative: true, decimals: 1 })).toBe("M1 1l1.1 0");
  });

  it("draws the same points in the relative form as in the absolute form, for seeded lines and rings", () => {
    const next = mulberry32(seedOf("cartography/relative-path"));
    // The points of a path data, in units of the last decimal: a list of points for each move.
    const absolute = (d: string, factor: number): number[][][] =>
      d.split("M").filter((part) => part !== "").map((part) => {
        const values = part.replace(/[LZ]/g, " ").trim().split(/\s+/).map((value) => Math.round(Number(value) * factor));
        return Array.from({ length: values.length / 2 }, (_, i) => [values[2 * i]!, values[2 * i + 1]!]);
      });
    const relative = (d: string, factor: number): number[][][] =>
      d.split("M").filter((part) => part !== "").map((part) => {
        const values = (part.replace(/z$/, "").match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map((value) => Math.round(Number(value) * factor));
        const points = [[values[0]!, values[1]!]];
        for (let i = 2; i < values.length; i += 2) points.push([points.at(-1)![0]! + values[i]!, points.at(-1)![1]! + values[i + 1]!]);
        return points;
      });
    const distinct = (points: number[][], close: boolean): number[][] => {
      const kept = points.filter((point, i) => i === 0 || point[0] !== points[i - 1]![0] || point[1] !== points[i - 1]![1]);
      return close && kept.length > 1 && kept.at(-1)![0] === kept[0]![0] && kept.at(-1)![1] === kept[0]![1] ? kept.slice(0, -1) : kept;
    };
    let shortTotal = 0;
    let longTotal = 0;
    for (let round = 0; round < 200; round++) {
      const decimals = Math.floor(next() * 4);
      const factor = 10 ** decimals;
      const count = 2 + Math.floor(next() * 12);
      const points: Position[] = [];
      for (let i = 0; i < count; i++) points.push(next() < 0.2 && i > 0 ? [...points[i - 1]!] : [next() * 400 - 200, next() * 400 - 200]);
      const close = next() < 0.5;
      const geometry: Geometry = close ? { type: "Polygon", coordinates: [[...points, points[0]!]] } : { type: "LineString", coordinates: points };
      const short = geometryPath(PLAIN, geometry, { decimals, relative: true });
      const long = geometryPath(PLAIN, geometry, { decimals });
      expect(relative(short, factor), `round ${round}`).toEqual(absolute(long, factor).map((part) => distinct(part, close)));
      shortTotal += short.length;
      longTotal += long.length;
    }
    // A step can have more digits than its point (1 to -199 is a step of -200), so only the sum is shorter.
    expect(shortTotal).toBeLessThan(longTotal);
  });

  it("draws the lines and the areas of renderMap in the form of its option paths", () => {
    const document = map(LAYERS);
    const d = geometryPath(frameView(document.frame), park.geometry as Geometry, { relative: true, decimals: 1 });
    const svg = renderMap(document, { paths: { relative: true, decimals: 1 } });
    expect(svg).toContain(`d="${d}"`);
    expect(svg.length).toBeLessThan(renderMap(document).length);
    expect(() => renderMap(document, { paths: { decimals: 11 } })).toThrow(expect.objectContaining({ code: "style" }));
  });

  it("gives the path data that renderMap draws for an area", () => {
    const document = map(LAYERS);
    const d = geometryPath(frameView(document.frame), park.geometry as Geometry);
    expect(renderMap(document)).toContain(`d="${d}"`);
  });

  it("puts the points of seeded polygons on the paper of a real frame", () => {
    const view = frameView(map(LAYERS).frame);
    const random = mulberry32(seedOf("cartography geometry path"));
    for (let round = 0; round < 25; round += 1) {
      const rings = Array.from({ length: 1 + Math.floor(random() * 3) }, () => {
        const ring = Array.from({ length: 3 + Math.floor(random() * 6) }, () => at((random() - 0.5) * 6, (random() - 0.5) * 6));
        return [...ring, ring[0]!];
      });
      const d = geometryPath(view, { type: "Polygon", coordinates: rings }, { decimals: 6 });
      const parts = d.split("Z").filter((part) => part !== "");
      expect(parts.length, `round ${round}`).toBe(rings.length);
      parts.forEach((part, i) => {
        const points = part
          .slice(1)
          .split("L")
          .map((pair) => pair.split(" ").map(Number));
        expect(points.length, `round ${round}`).toBe(rings[i]!.length);
        points.forEach(([x, y], j) => {
          const position = rings[i]![j]!;
          const paper = view.toPaper({ lon: position[0]!, lat: position[1]! });
          expect(Math.abs(x! - paper.x), `round ${round}`).toBeLessThanOrEqual(5e-7);
          expect(Math.abs(y! - paper.y), `round ${round}`).toBeLessThanOrEqual(5e-7);
        });
      });
    }
  });
});
