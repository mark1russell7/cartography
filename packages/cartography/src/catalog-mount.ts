import type { LatLon } from "@mark1russell7/geo";
import { azimuthalEquidistant, WEB_MERCATOR } from "@mark1russell7/geo/projection";
import { MapError } from "./errors.ts";
import type { Frame } from "./frame.ts";
import { frameView } from "./frame.ts";
import { labelText } from "./labels.ts";
import { featureCenter, pickAt } from "./catalog-pick.ts";
import { MAP_SCOPE, mapRenderTelemetry, type MapRenderCause, type MapRenderFacts, type MapTelemetry } from "./catalog-telemetry.ts";
import { attributionLines, checkMap, renderMap, type Layer, type MapDocument } from "./render.ts";

/** The frame of a map as JSON data: the projection is a name. The default projection is `azimuthal-equidistant` at the center. */
export interface MapFrameData {
  /** The projection. `web-mercator` is for a map of a large area. */
  readonly projection?: "azimuthal-equidistant" | "web-mercator" | undefined;
  /** The point on the Earth at the middle of the map. */
  readonly center: LatLon;
  /** The denominator of the scale at the center. */
  readonly scale: number;
  /** The width of the map on the paper, in millimetres. */
  readonly widthMm: number;
  /** The height of the map on the paper, in millimetres. */
  readonly heightMm: number;
}

/** The rows of the map: its frame and its layers. A host that has a shape for a map gives them as rows. They replace the props `frame` and `layers`. */
export interface MapRows {
  readonly frame?: MapFrameData | undefined;
  readonly layers?: readonly Layer[] | undefined;
}

/** The props of the map in a page document. Each prop is optional, and `MAP_RECORD` has their JSON Schema. */
export interface MapProps {
  /** The name of the map for a person who does not see it. The default is `Map`. */
  readonly label?: string | undefined;
  /** With `screen`, the map fills its element and follows the color scheme. With `print`, it keeps its size on the paper. The default is `screen`. */
  readonly style?: "screen" | "print" | undefined;
  /** With `false`, the map has no legend. The default is `true`. */
  readonly legend?: boolean | undefined;
  /** The identifier of the map in the SVG. The default is `map`. */
  readonly id?: string | undefined;
  /** The frame. With no frame, the map is empty. */
  readonly frame?: MapFrameData | undefined;
  /** The layers, from the bottom to the top. */
  readonly layers?: readonly Layer[] | undefined;
}

/** The payload of the event `pick`: the chosen feature, or `null` fields when a person leaves the map. */
export interface MapPicked {
  /** The identifier of the layer of the feature. */
  readonly layer: string | null;
  /** The place of the feature in the features of its layer. */
  readonly index: number | null;
  /** The identifier of the feature, when it has one. */
  readonly id?: string | number | null;
  /** The properties of the feature. */
  readonly properties?: { readonly [name: string]: unknown } | null;
}

/** The logger of the warnings of the map. It needs only `warn`. */
export interface MapLogger {
  warn(message: string, attributes: Readonly<Record<string, string>>): void;
}

/** The part of an event target that the map uses. A browser `EventTarget` fits it. */
export interface MapEvents {
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
}

/** The part of a media query list that the map uses, to follow the color scheme of the page. */
export interface MapMedia extends MapEvents {
  readonly matches: boolean;
}

/** The part of a page that the map uses. A browser `Document` fits it. */
export interface MapPage {
  createElement(tag: string): MapNode;
  readonly defaultView?: { matchMedia?(query: string): MapMedia } | null | undefined;
}

/** A child that `append` takes: a text, or a node of the same page. A browser `Node` fits it. */
export interface MapChild {
  readonly ownerDocument: unknown;
}

/** The part of an element that the map uses. A browser `HTMLElement` fits it. The map needs no other part of the DOM. */
export interface MapNode extends MapEvents {
  readonly ownerDocument: MapPage;
  className: string;
  textContent: string | null;
  innerHTML: string;
  tabIndex: number;
  readonly style: { filter: string; colorScheme: string; overflowX: string; width: string; maxWidth: string };
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  append(...items: (MapChild | string)[]): void;
  replaceChildren(...items: (MapChild | string)[]): void;
  remove(): void;
  getBoundingClientRect(): { readonly left: number; readonly top: number; readonly width: number };
}

/** The input of `mountMap`: the props and the rows of a block of a page, and the functions that the page gives. */
export interface MapMountInput {
  readonly props?: MapProps | null | undefined;
  readonly rows?: MapRows | null | undefined;
  /** This function gets each event of the map. The record names the event `pick`. */
  readonly emit?: ((event: string, payload?: unknown) => void) | undefined;
  /** The color scheme of the page at the mount. The map follows the changes of `prefers-color-scheme` after it, with no new render. The default is `light`. */
  readonly theme?: "light" | "dark" | undefined;
  /** The logger of the warnings. With no logger, the warnings go nowhere. */
  readonly logger?: MapLogger | undefined;
  /** The tracer and the meter of the page, for a span and the metrics of each render. With no telemetry, a render records nothing. */
  readonly telemetry?: MapTelemetry | undefined;
}

/** A map that a host of components put in its page. */
export interface MapMounted {
  /** This function shows new rows and new props. A prop that the new props do not have gets its default again. It removes the choice. */
  update(rows: MapRows | null | undefined, props?: MapProps | null): void;
  /** This function removes the map from the page, with its listeners. */
  destroy(): void;
}

/** The most features of a layer that the list of the data has. The list is for a keyboard and a screen reader. */
export const MAP_LIST_LIMIT = 50;

/** The distance of a click from a feature that still picks it, in CSS pixels. */
const PICK_PX = 8;

/** The radius of the mark of the chosen feature, in millimetres. */
const MARK_MM = 2.2;

/** This function gives the frame of a map from its data. A frame with no projection uses the azimuthal equidistant projection at its center. */
export function frameFromData(data: MapFrameData): Frame {
  return {
    projection: data.projection === "web-mercator" ? WEB_MERCATOR : azimuthalEquidistant(data.center),
    center: data.center,
    scale: data.scale,
    widthMm: data.widthMm,
    heightMm: data.heightMm,
  };
}

/** This function gives the map document of the rows and the props, or `undefined` when they have no frame. */
function documentOf(rows: MapRows | null | undefined, props: MapProps | null | undefined): MapDocument | undefined {
  const frame = rows?.frame ?? props?.frame;
  if (frame === undefined || frame === null) return undefined;
  const layers = rows?.layers ?? props?.layers ?? [];
  const shown = props?.legend === false ? layers.map(({ legend: _legend, ...rest }) => rest) : layers;
  return { id: props?.id ?? "map", title: props?.label ?? "Map", frame: frameFromData(frame), layers: shown };
}

/** This function gives the size of the SVG of a map in its own units: the width and the height of its box. */
function boxOf(svg: string): { readonly width: number; readonly height: number } {
  const match = /viewBox="0 0 ([0-9.]+) ([0-9.]+)"/.exec(svg);
  return { width: Number(match?.[1] ?? 0), height: Number(match?.[2] ?? 0) };
}

/** This function sets the size of the SVG. A `screen` SVG has the width of its element. A `print` SVG keeps its size on the paper. */
function sized(svg: string, style: "screen" | "print"): string {
  return style === "print" ? svg : svg.replace(/^(<svg [^>]*?) width="[^"]*" height="[^"]*"/, '$1 width="100%"');
}

/** This function gives a text that names a feature of a layer, for the list of the data. */
function nameOf(layer: Layer, index: number): string {
  const feature = layer.features[index]!;
  const fromRule = layer.label === undefined ? undefined : labelText(layer.label, feature);
  const name = feature.properties?.["name"];
  return fromRule ?? (typeof name === "string" && name !== "" ? name : `${layer.legend ?? layer.id} ${index + 1}`);
}

/** This function gives the payload of the event `pick` for a feature. */
function pickedOf(layer: Layer, index: number): MapPicked {
  const feature = layer.features[index]!;
  return { layer: layer.id, index, id: feature.id ?? null, properties: feature.properties };
}

const NOTHING: MapPicked = { layer: null, index: null, id: null, properties: null };

/**
 * This function puts a map in an element for a host of components. `MAP_RECORD` names this function as the live component.
 * The map is an SVG that fills its element, or keeps its size on the paper.
 *
 * The attribution of each source is text below the SVG, and it is always there.
 * A list of the features gives a keyboard and a screen reader the same choice as a click. The event `pick` gives the chosen feature.
 * A map that cannot be drawn gives a warning to the logger and a text in the element. It does not throw.
 */
export function mountMap(element: MapNode, input: MapMountInput): MapMounted {
  const page = element.ownerDocument;
  // Each listener goes into this list, so `destroy` removes it.
  const removers: (() => void)[] = [];
  const listen = <E>(target: MapEvents, type: string, handler: (event: E) => void): void => {
    const listener = (event: unknown): void => handler(event as E);
    target.addEventListener(type, listener);
    removers.push(() => target.removeEventListener(type, listener));
  };
  const record = mapRenderTelemetry(input.telemetry);
  const emit = (payload: MapPicked): void => void input.emit?.("pick", payload);
  const make = (tag: string, name: string): MapNode => {
    const node = page.createElement(tag);
    node.className = name;
    return node;
  };

  const root = make("div", "cartography-map");
  const scroller = make("div", "cartography-map-scroll");
  const view = make("div", "cartography-map-view");
  const status = make("p", "cartography-map-status");
  const attribution = make("ul", "cartography-map-attribution");
  const data = make("details", "cartography-map-data");
  scroller.append(view);
  root.append(scroller, status, attribution, data);
  root.style.colorScheme = "light dark";
  status.setAttribute("role", "status");
  attribution.setAttribute("aria-label", "Sources and scale");
  element.append(root);

  let rows = input.rows;
  let props = input.props;
  let theme: "light" | "dark" = input.theme === "dark" ? "dark" : "light";
  let current: { readonly map: MapDocument; readonly svg: string; readonly box: { readonly width: number; readonly height: number } } | undefined;
  let chosen: { readonly layer: number; readonly index: number } | undefined;
  let buttons: { readonly node: MapNode; readonly layer: number; readonly index: number }[] = [];

  const paint = (): void => {
    view.style.filter = theme === "dark" && props?.style !== "print" ? "invert(1)" : "";
  };

  const show = (): void => {
    if (current === undefined) return;
    let svg = sized(current.svg, props?.style === "print" ? "print" : "screen");
    const layer = chosen === undefined ? undefined : current.map.layers[chosen.layer];
    const feature = chosen === undefined ? undefined : layer?.features[chosen.index];
    const at = feature === undefined ? undefined : featureCenter(feature, frameView(current.map.frame));
    if (at !== undefined) {
      const ring = `cx="${at.x.toFixed(2)}" cy="${at.y.toFixed(2)}" r="${MARK_MM}" fill="none"`;
      svg = svg.replace(/<\/svg>$/, () => `<g class="pick"><circle ${ring} stroke="#ffffff" stroke-width="1.2"/><circle ${ring} stroke="#000000" stroke-width="0.5"/></g></svg>`);
    }
    view.innerHTML = svg;
    for (const button of buttons) {
      if (chosen !== undefined && button.layer === chosen.layer && button.index === chosen.index) button.node.setAttribute("aria-pressed", "true");
      else button.node.setAttribute("aria-pressed", "false");
    }
    status.textContent = layer === undefined || chosen === undefined ? "" : `Chosen: ${nameOf(layer, chosen.index)}, layer ${layer.legend ?? layer.id}.`;
  };

  const choose = (next: { readonly layer: number; readonly index: number } | undefined): void => {
    if (current === undefined) return;
    chosen = next;
    show();
    const layer = next === undefined ? undefined : current.map.layers[next.layer];
    emit(layer === undefined || next === undefined ? NOTHING : pickedOf(layer, next.index));
  };

  const list = (map: MapDocument): void => {
    buttons = [];
    const summary = make("summary", "cartography-map-summary");
    summary.textContent = "Map data as text";
    const parts: MapNode[] = [summary];
    map.layers.forEach((layer, l) => {
      const heading = make("p", "cartography-map-layer");
      heading.textContent = `${layer.legend ?? layer.id}: ${layer.features.length} features. Source: ${layer.source.title}, ${layer.source.license}.`;
      const items = make("ul", "cartography-map-features");
      layer.features.slice(0, MAP_LIST_LIMIT).forEach((_feature, index) => {
        const item = make("li", "cartography-map-feature");
        const button = make("button", "cartography-map-choose");
        button.setAttribute("type", "button");
        button.setAttribute("aria-pressed", "false");
        button.textContent = nameOf(layer, index);
        listen(button, "click", () => void choose(chosen?.layer === l && chosen.index === index ? undefined : { layer: l, index }));
        item.append(button);
        items.append(item);
        buttons.push({ node: button, layer: l, index });
      });
      parts.push(heading, items);
      if (layer.features.length > MAP_LIST_LIMIT) {
        const more = make("p", "cartography-map-more");
        more.textContent = `${layer.features.length - MAP_LIST_LIMIT} more features are on the map.`;
        parts.push(more);
      }
    });
    data.replaceChildren(...parts);
  };

  const fault = (error: unknown): MapRenderFacts => {
    const code = error instanceof MapError ? error.code : "unexpected";
    const reason = error instanceof Error ? error.message : String(error);
    try {
      input.logger?.warn("The map cannot be drawn", { scope: MAP_SCOPE, "error.type": error instanceof Error ? error.name : "_OTHER", "cartography.map.code": code, "error.message": reason });
    } catch {
      // A logger that throws does not stop the map.
    }
    current = undefined;
    chosen = undefined;
    buttons = [];
    view.replaceChildren();
    attribution.replaceChildren();
    data.replaceChildren();
    status.textContent = `The map cannot be drawn: ${reason}`;
    return { state: "fault", marks: 0 };
  };

  const draw = (cause: MapRenderCause): void => {
    record(cause, () => {
      chosen = undefined;
      try {
        const map = documentOf(rows, props);
        if (map === undefined) {
          current = undefined;
          buttons = [];
          view.replaceChildren();
          attribution.replaceChildren();
          data.replaceChildren();
          status.textContent = "The map has no data.";
          return { state: "empty", marks: 0 };
        }
        checkMap(map);
        const svg = renderMap(map);
        current = { map, svg, box: boxOf(svg) };
        const print = props?.style === "print";
        view.style.width = print ? `${current.box.width}mm` : "100%";
        view.style.maxWidth = print ? "none" : "100%";
        scroller.style.overflowX = print ? "auto" : "visible";
        if (print) {
          scroller.setAttribute("role", "group");
          scroller.setAttribute("aria-label", `${map.title}: scroll to see the whole map`);
          scroller.tabIndex = 0;
        } else {
          scroller.removeAttribute("role");
          scroller.removeAttribute("aria-label");
          scroller.removeAttribute("tabindex");
        }
        attribution.replaceChildren(
          ...attributionLines(map).map((line) => {
            const item = make("li", "cartography-map-source");
            item.textContent = line;
            return item;
          }),
        );
        list(map);
        paint();
        show();
        return { state: "ready", marks: map.layers.reduce((sum, layer) => sum + layer.features.length, 0) };
      } catch (error) {
        return fault(error);
      }
    });
  };

  listen(view, "click", (event: { readonly clientX: number; readonly clientY: number }) => {
      if (current === undefined) return;
      const { clientX, clientY } = event;
      const rect = view.getBoundingClientRect();
      if (!(rect.width > 0 && current.box.width > 0)) return;
      const unit = current.box.width / rect.width;
      const hit = pickAt(current.map, { x: (clientX - rect.left) * unit, y: (clientY - rect.top) * unit }, PICK_PX * unit);
      choose(hit === undefined ? undefined : { layer: hit.layer, index: hit.index });
  });
  listen(root, "keydown", (event: { readonly key: string }) => {
    if (event.key === "Escape" && chosen !== undefined) choose(undefined);
  });
  const media = page.defaultView?.matchMedia?.("(prefers-color-scheme: dark)");
  if (media !== undefined) {
    listen(media, "change", () => {
      theme = media.matches ? "dark" : "light";
      paint();
    });
  }

  draw("create");
  return {
    update(nextRows, nextProps): void {
      rows = nextRows;
      props = nextProps;
      draw("data");
    },
    destroy(): void {
      for (const remove of removers.splice(0)) remove();
      root.remove();
    },
  };
}
