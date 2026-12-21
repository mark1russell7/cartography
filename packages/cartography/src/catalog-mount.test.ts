import { describe, expect, it } from "vitest";
import { FakeNode, fakeHost } from "../test/fake-page.ts";
import { MAP_METRICS, MAP_RENDER_ATTRIBUTES, MAP_RENDER_SPAN, MAP_RECORD, mountMap, type MapPicked, type MapProps, type MapRows } from "./catalog.ts";
import type { MapAttributes, MapMeter, MapSpan, MapTelemetry } from "./catalog-telemetry.ts";
import { frameView } from "./frame.ts";
import { frameFromData } from "./catalog.ts";

const PREVIEW = MAP_RECORD.preview.props as unknown as MapProps;

interface Recorded {
  readonly spans: { name: string; attributes: MapAttributes; set: MapAttributes[]; ended: boolean; errors: string[] }[];
  readonly counts: { name: string; value: number; attributes: MapAttributes | undefined }[];
  readonly times: { name: string; value: number; attributes: MapAttributes | undefined }[];
  readonly telemetry: MapTelemetry;
}

/** This function gives a tracer and a meter that keep what they get. */
function recorder(): Recorded {
  const spans: Recorded["spans"] = [];
  const counts: Recorded["counts"] = [];
  const times: Recorded["times"] = [];
  const meter: MapMeter = {
    createCounter: (name) => ({ add: (value, attributes) => void counts.push({ name, value, attributes }) }),
    createHistogram: (name) => ({ record: (value, attributes) => void times.push({ name, value, attributes }) }),
  };
  return {
    spans,
    counts,
    times,
    telemetry: {
      meter,
      tracer: {
        startSpan: (name, options) => {
          const entry = { name, attributes: options?.attributes ?? {}, set: [] as MapAttributes[], ended: false, errors: [] as string[] };
          spans.push(entry);
          const span: MapSpan = {
            setAttributes: (attributes) => void entry.set.push(attributes),
            setStatus: () => undefined,
            recordException: (exception) => void entry.errors.push(String(exception)),
            end: () => void (entry.ended = true),
          };
          return span;
        },
      },
    },
  };
}

function mounted(props: MapProps | null = PREVIEW, extra: { rows?: MapRows; theme?: "light" | "dark"; dark?: boolean; width?: number } = {}) {
  const { page, host } = fakeHost(extra.width ?? 390, extra.dark ?? false);
  const picks: MapPicked[] = [];
  const warnings: { message: string; attributes: Readonly<Record<string, string>> }[] = [];
  const telemetry = recorder();
  const mount = mountMap(host, {
    props,
    ...(extra.rows === undefined ? {} : { rows: extra.rows }),
    ...(extra.theme === undefined ? {} : { theme: extra.theme }),
    emit: (event, payload) => {
      expect(event).toBe("pick");
      picks.push(payload as MapPicked);
    },
    logger: { warn: (message, attributes) => void warnings.push({ message, attributes }) },
    telemetry: telemetry.telemetry,
  });
  return { page, host, mount, picks, warnings, telemetry };
}

const one = (host: FakeNode, name: string): FakeNode => {
  const found = host.all(name);
  expect(found).toHaveLength(1);
  return found[0]!;
};

describe("mountMap: the picture and its text", () => {
  it("draws the SVG of the map, and it fills the element", () => {
    const { host } = mounted();
    const view = one(host, "cartography-map-view");
    expect(view.innerHTML).toMatch(/^<svg /);
    expect(view.innerHTML).toContain('role="img"');
    expect(view.innerHTML).toContain('aria-label="A park with a path and a shelter"');
    expect(view.innerHTML).toContain('width="100%"');
    expect(view.innerHTML).not.toMatch(/width="[0-9.]+mm"/);
    expect(view.style.width).toBe("100%");
  });

  it("shows the attribution of each source as text that is always there", () => {
    const { host } = mounted();
    const lines = one(host, "cartography-map-attribution");
    // The list is not inside the closed details of the data, so each person sees it.
    for (let node: FakeNode | undefined = lines; node !== undefined; node = node.parent) expect(node.tag).not.toBe("details");
    const text = lines.textContent;
    expect(text).toContain("© Example mapmakers");
    expect(text).toContain("CC0 1.0");
    expect(text).toContain("1:5,000");
    // A source that two layers share is named one time.
    expect(text.split("© Example mapmakers").length - 1).toBe(1);
  });

  it("has a list of the features as buttons, and names each layer with its source", () => {
    const { host } = mounted();
    expect(one(host, "cartography-map-data").textContent).toContain("Map data as text");
    expect(host.all("cartography-map-layer").map((node) => node.textContent)).toEqual([
      "Park: 1 features. Source: © Example mapmakers, CC0 1.0.",
      "Path: 1 features. Source: © Example mapmakers, CC0 1.0.",
      "Shelter: 1 features. Source: © Example mapmakers, CC0 1.0.",
    ]);
    expect(host.all("cartography-map-choose").map((node) => node.textContent)).toEqual(["Park", "Main path", "Shelter"]);
  });

  it("keeps the size on the paper for print, with a scroll that a keyboard reaches", () => {
    const { host } = mounted({ ...PREVIEW, style: "print" });
    const view = one(host, "cartography-map-view");
    expect(view.innerHTML).toMatch(/width="120mm"/);
    expect(view.style.width).toMatch(/mm$/);
    const scroll = one(host, "cartography-map-scroll");
    expect(scroll.tabIndex).toBe(0);
    expect(scroll.attributes.get("role")).toBe("group");
    expect(scroll.style.overflowX).toBe("auto");
  });

  it("has no scroll stop for the screen style", () => {
    const { host } = mounted();
    expect(one(host, "cartography-map-scroll").tabIndex).toBe(-1);
  });

  it("draws no legend with legend false", () => {
    const withLegend = one(mounted().host, "cartography-map-view").innerHTML;
    const without = one(mounted({ ...PREVIEW, legend: false }).host, "cartography-map-view").innerHTML;
    expect(withLegend).toContain("Shelter</text>");
    expect(without).not.toContain("Shelter</text>");
  });

  it("uses the label as the name of the picture, and the id as the start of each identifier", () => {
    const { host } = mounted({ ...PREVIEW, label: "My map", id: "town" });
    const svg = one(host, "cartography-map-view").innerHTML;
    expect(svg).toContain('aria-label="My map"');
    expect(svg).toContain('id="town-park"');
  });

  it("escapes a title, a legend and a source in the SVG and in the text", () => {
    const evil = '<img src=x onerror="alert(1)">';
    const layers = PREVIEW.layers!.map((layer) => ({ ...layer, legend: evil, source: { title: evil, license: evil } }));
    const { host } = mounted({ ...PREVIEW, label: evil, layers });
    const svg = one(host, "cartography-map-view").innerHTML;
    expect(svg).not.toContain("<img");
    expect(svg).toContain("&lt;img");
    expect(svg).toContain("&quot;");
    // The text nodes are not HTML: the fake page keeps them as given, and a browser shows them as text.
    expect(one(host, "cartography-map-attribution").children.every((child) => typeof child !== "string" && child.tag === "li")).toBe(true);
  });

  it("takes the frame and the layers from the rows when the host gives them", () => {
    const rows: MapRows = { frame: PREVIEW.frame!, layers: PREVIEW.layers! };
    const { host } = mounted({ label: "From rows" }, { rows });
    expect(one(host, "cartography-map-view").innerHTML).toContain('aria-label="From rows"');
    expect(host.all("cartography-map-choose")).toHaveLength(3);
  });

  it("shows a text and no picture for a map with no data", () => {
    const { host, warnings } = mounted({});
    expect(one(host, "cartography-map-view").innerHTML).toBe("");
    expect(one(host, "cartography-map-status").textContent).toBe("The map has no data.");
    expect(warnings).toEqual([]);
  });

  it("limits the list of a large layer, and says how many features it leaves out", () => {
    const features = Array.from({ length: 120 }, (_, i) => ({ type: "Feature" as const, properties: { name: `Place ${i}` }, geometry: { type: "Point" as const, coordinates: [10 + i * 0.00001, 45] as [number, number] } }));
    const layers = [{ id: "many", features, style: { point: { symbol: "circle" as const, sizeMm: 1 } }, source: { title: "S", license: "L" } }];
    const { host } = mounted({ frame: PREVIEW.frame!, layers });
    expect(host.all("cartography-map-choose")).toHaveLength(50);
    expect(one(host, "cartography-map-more").textContent).toBe("70 more features are on the map.");
  });
});

describe("mountMap: the choice", () => {
  const center = (host: FakeNode, width: number) => {
    // The shelter is at the center of the frame: 60 mm and 40 mm on the paper.
    const pixelsPerMm = width / boxWidth(host);
    return { clientX: 10 + 60 * pixelsPerMm, clientY: 20 + 40 * pixelsPerMm };
  };
  const boxWidth = (host: FakeNode): number => Number(/viewBox="0 0 ([0-9.]+) /.exec(one(host, "cartography-map-view").innerHTML)?.[1]);

  it("gives the event pick for a click on a feature, with a mark on the picture and a text for a reader", () => {
    const { host, picks } = mounted();
    one(host, "cartography-map-view").dispatch("click", center(host, 390));
    expect(picks).toEqual([{ layer: "shelter", index: 0, id: null, properties: { name: "Shelter" } }]);
    expect(one(host, "cartography-map-view").innerHTML).toContain('<g class="pick">');
    expect(one(host, "cartography-map-status").textContent).toBe("Chosen: Shelter, layer Shelter.");
  });

  it("gives the same event for the button of the feature in the list, with aria-pressed", () => {
    const { host, picks } = mounted();
    const buttons = host.all("cartography-map-choose");
    buttons[1]!.dispatch("click");
    expect(picks).toEqual([{ layer: "path", index: 0, id: null, properties: { name: "Main path" } }]);
    expect(buttons.map((b) => b.attributes.get("aria-pressed"))).toEqual(["false", "true", "false"]);
    buttons[1]!.dispatch("click");
    expect(picks.at(-1)).toEqual({ layer: null, index: null, id: null, properties: null });
    expect(buttons.map((b) => b.attributes.get("aria-pressed"))).toEqual(["false", "false", "false"]);
  });

  it("leaves the choice with the key Escape, and with a click on empty paper", () => {
    const { host, picks } = mounted();
    host.all("cartography-map-choose")[2]!.dispatch("click");
    one(host, "cartography-map").dispatch("keydown", { key: "Enter" });
    expect(picks).toHaveLength(1);
    one(host, "cartography-map").dispatch("keydown", { key: "Escape" });
    expect(picks).toHaveLength(2);
    expect(picks[1]).toEqual({ layer: null, index: null, id: null, properties: null });
    expect(one(host, "cartography-map-view").innerHTML).not.toContain('<g class="pick">');
    expect(one(host, "cartography-map-status").textContent).toBe("");
    // A key Escape with no choice gives no event.
    one(host, "cartography-map").dispatch("keydown", { key: "Escape" });
    expect(picks).toHaveLength(2);
    one(host, "cartography-map-view").dispatch("click", { clientX: 10 + 3, clientY: 20 + 3 });
    expect(picks).toHaveLength(3);
    expect(picks[2]!.layer).toBeNull();
  });

  it("picks on a narrow element of 390 pixels with the right tolerance", () => {
    const { host, picks } = mounted(PREVIEW, { width: 390 });
    // 8 pixels are 8 * 120 / 390 = 2.5 mm on the paper. The shelter is at 60 mm and 40 mm.
    const unit = 120 / 390;
    one(host, "cartography-map-view").dispatch("click", { clientX: 10 + 60 / unit, clientY: 20 + 40 / unit });
    expect(picks.at(-1)?.layer).toBe("shelter");
    one(host, "cartography-map-view").dispatch("click", { clientX: 10 + 112 / unit, clientY: 20 + 75 / unit });
    expect(picks.at(-1)?.layer).toBeNull();
  });
});

describe("mountMap: the color scheme", () => {
  it("inverts the picture in a dark page, and not in a light page", () => {
    expect(one(mounted(PREVIEW, { theme: "dark" }).host, "cartography-map-view").style.filter).toBe("invert(1)");
    expect(one(mounted(PREVIEW, { theme: "light" }).host, "cartography-map-view").style.filter).toBe("");
    expect(one(mounted().host, "cartography-map").style.colorScheme).toBe("light dark");
  });

  it("follows a change of prefers-color-scheme with no new render", () => {
    const { host, page, telemetry } = mounted();
    const view = one(host, "cartography-map-view");
    page.media.change(true);
    expect(view.style.filter).toBe("invert(1)");
    page.media.change(false);
    expect(view.style.filter).toBe("");
    expect(telemetry.spans).toHaveLength(1);
  });

  it("keeps black on white for the style print, in a dark page", () => {
    expect(one(mounted({ ...PREVIEW, style: "print" }, { theme: "dark" }).host, "cartography-map-view").style.filter).toBe("");
  });
});

describe("mountMap: update and destroy", () => {
  it("shows new data, gives a default to a prop that is gone, and removes the choice", () => {
    const { host, mount, picks } = mounted({ ...PREVIEW, label: "First", style: "print" });
    host.all("cartography-map-choose")[0]!.dispatch("click");
    mount.update(null, { frame: PREVIEW.frame!, layers: PREVIEW.layers!.slice(0, 1) });
    expect(host.all("cartography-map-choose")).toHaveLength(1);
    expect(one(host, "cartography-map-view").innerHTML).toContain('aria-label="Map"');
    expect(one(host, "cartography-map-view").style.width).toBe("100%");
    expect(one(host, "cartography-map-scroll").tabIndex).toBe(-1);
    expect(one(host, "cartography-map-status").textContent).toBe("");
    expect(picks).toHaveLength(1);
  });

  it("leaves nothing in the host after destroy, and each listener is gone", () => {
    const { host, page, mount } = mounted();
    expect(page.listenerCount()).toBeGreaterThan(0);
    expect(host.children).toHaveLength(1);
    mount.destroy();
    expect(host.children).toHaveLength(0);
    expect(page.listenerCount()).toBe(0);
    mount.destroy();
    expect(host.children).toHaveLength(0);
  });
});

describe("mountMap: a wrong row", () => {
  it("gives a warning with the code and a text, and it does not throw", () => {
    const bad = { ...PREVIEW, layers: [{ ...PREVIEW.layers![0]!, source: { title: "Roads", license: "" } }] };
    const { host, warnings, mount } = mounted(bad);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.message).toBe("The map cannot be drawn");
    expect(warnings[0]!.attributes).toMatchObject({ "error.type": "MapError", "cartography.map.code": "source" });
    expect(one(host, "cartography-map-status").textContent).toMatch(/^The map cannot be drawn: /);
    expect(one(host, "cartography-map-view").innerHTML).toBe("");
    expect(host.all("cartography-map-choose")).toHaveLength(0);
    // The next good data draws again.
    mount.update(null, PREVIEW);
    expect(one(host, "cartography-map-view").innerHTML).toMatch(/^<svg /);
  });

  it("gives a warning for a position that the projection refuses, and for a value that is not an object", () => {
    const off = { ...PREVIEW, frame: { ...PREVIEW.frame!, center: { lat: 200, lon: 10 } } };
    expect(mounted(off).warnings).toHaveLength(1);
    const strange = mounted({ frame: PREVIEW.frame!, layers: [null as never] });
    expect(strange.warnings).toHaveLength(1);
    expect(strange.warnings[0]!.attributes["cartography.map.code"]).toBe("unexpected");
  });

  it("does not stop for a logger that throws", () => {
    const { host } = fakeHost();
    expect(() => mountMap(host, { props: { frame: PREVIEW.frame!, layers: [null as never] }, logger: { warn: () => { throw new Error("no"); } } })).not.toThrow();
  });
});

describe("mountMap: the telemetry", () => {
  it("has a span and two metric points for each render, with no title and no data in them", () => {
    const { telemetry, mount } = mounted();
    expect(telemetry.spans).toHaveLength(1);
    expect(telemetry.spans[0]).toMatchObject({ name: MAP_RENDER_SPAN, attributes: { [MAP_RENDER_ATTRIBUTES.cause]: "create" }, ended: true });
    expect(telemetry.spans[0]!.set).toEqual([{ [MAP_RENDER_ATTRIBUTES.state]: "ready", [MAP_RENDER_ATTRIBUTES.marks]: 3 }]);
    expect(telemetry.counts).toEqual([{ name: MAP_METRICS.renders, value: 1, attributes: { [MAP_RENDER_ATTRIBUTES.cause]: "create", [MAP_RENDER_ATTRIBUTES.state]: "ready" } }]);
    expect(telemetry.times).toHaveLength(1);
    expect(telemetry.times[0]!.name).toBe(MAP_METRICS.duration);
    expect(telemetry.times[0]!.value).toBeGreaterThanOrEqual(0);
    mount.update(null, { ...PREVIEW, label: "Second" });
    expect(telemetry.spans).toHaveLength(2);
    expect(telemetry.spans[1]!.attributes[MAP_RENDER_ATTRIBUTES.cause]).toBe("data");
    expect(JSON.stringify(telemetry)).not.toContain("park");
    expect(JSON.stringify([telemetry.spans, telemetry.counts])).not.toContain("Second");
  });

  it("records the state empty and the state fault", () => {
    expect(mounted({}).telemetry.counts[0]!.attributes).toMatchObject({ [MAP_RENDER_ATTRIBUTES.state]: "empty" });
    const fault = mounted({ frame: PREVIEW.frame!, layers: [null as never] }).telemetry;
    expect(fault.counts[0]!.attributes).toMatchObject({ [MAP_RENDER_ATTRIBUTES.state]: "fault" });
    expect(fault.spans[0]!.ended).toBe(true);
  });

  it("works with no telemetry, and with a telemetry that throws", () => {
    const { host } = fakeHost();
    const broken = {
      tracer: { startSpan: () => { throw new Error("no"); } },
      meter: { createCounter: () => { throw new Error("no"); }, createHistogram: () => { throw new Error("no"); } },
    };
    expect(() => mountMap(host, { props: PREVIEW })).not.toThrow();
    const { host: other } = fakeHost();
    mountMap(other, { props: PREVIEW, telemetry: broken });
    expect(other.all("cartography-map-choose")).toHaveLength(3);
  });

  it("uses the scope name of the entry for its warnings", () => {
    const { warnings } = mounted({ frame: PREVIEW.frame!, layers: [null as never] });
    expect(warnings[0]!.attributes["scope"]).toBe("@mark1russell7/cartography/catalog");
  });
});

describe("the preview of the record", () => {
  it("has a frame whose center is the shelter", () => {
    const view = frameView(frameFromData(PREVIEW.frame!));
    const p = view.toPaper({ lat: 45, lon: 10 });
    expect(p.x).toBeCloseTo(60, 3);
    expect(p.y).toBeCloseTo(40, 3);
  });
});
