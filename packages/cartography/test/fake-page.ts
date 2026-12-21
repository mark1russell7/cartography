// The fake page of the tests of the mount. No entry of the package imports this file.
import type { MapChild, MapMedia, MapNode, MapPage } from "../src/catalog.ts";

type Listener = (event: unknown) => void;

/** An element of a page for a test. It has no layout: its box has the width that the page gives. */
export class FakeNode implements MapNode {
  readonly tag: string;
  readonly ownerDocument: FakePage;
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, Set<Listener>>();
  readonly style = { filter: "", colorScheme: "", overflowX: "", width: "", maxWidth: "" };
  children: (FakeNode | string)[] = [];
  parent: FakeNode | undefined;
  className = "";
  innerHTML = "";
  tabIndex = -1;
  private own = "";

  constructor(page: FakePage, tag: string) {
    this.ownerDocument = page;
    this.tag = tag;
    page.created.push(this);
  }

  get textContent(): string {
    return this.own + this.children.map((child) => (typeof child === "string" ? child : child.textContent)).join("");
  }
  set textContent(text: string | null) {
    this.children = [];
    this.own = text ?? "";
  }
  append(...items: (MapChild | string)[]): void {
    for (const item of items) if (typeof item !== "string") (item as FakeNode).parent = this;
    this.children.push(...(items as (FakeNode | string)[]));
  }
  replaceChildren(...items: (MapChild | string)[]): void {
    for (const child of this.children) if (typeof child !== "string") child.parent = undefined;
    this.children = [];
    this.own = "";
    this.append(...items);
  }
  remove(): void {
    if (this.parent !== undefined) this.parent.children = this.parent.children.filter((child) => child !== this);
    this.parent = undefined;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
    // A browser gives the default back to the property that the attribute sets.
    if (name === "tabindex") this.tabIndex = -1;
  }
  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }
  /** This function starts the listeners of an event, as a browser does. */
  dispatch(type: string, event: object = {}): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(event);
  }
  getBoundingClientRect(): { readonly left: number; readonly top: number; readonly width: number } {
    return { left: 10, top: 20, width: this.ownerDocument.width };
  }
  /** This function gives the count of the listeners of the element. */
  listenerCount(): number {
    return [...this.listeners.values()].reduce((sum, set) => sum + set.size, 0);
  }
  /** This function gives each element below this element that has a class. */
  all(name: string): FakeNode[] {
    const below = this.children.filter((child): child is FakeNode => typeof child !== "string");
    return below.flatMap((child) => [...(child.className.split(" ").includes(name) ? [child] : []), ...child.all(name)]);
  }
}

/** A list of media query of a test: it has one answer, and a test changes it. */
export class FakeMedia implements MapMedia {
  matches: boolean;
  readonly listeners = new Set<Listener>();
  constructor(matches: boolean) {
    this.matches = matches;
  }
  addEventListener(_type: string, listener: Listener): void {
    this.listeners.add(listener);
  }
  removeEventListener(_type: string, listener: Listener): void {
    this.listeners.delete(listener);
  }
  /** This function changes the answer, and starts the listeners of the change. */
  change(matches: boolean): void {
    this.matches = matches;
    for (const listener of [...this.listeners]) listener({});
  }
}

/** A page for a test. It keeps each element that it made, so a test can count the listeners that stay. */
export class FakePage implements MapPage {
  readonly created: FakeNode[] = [];
  readonly width: number;
  readonly media: FakeMedia;
  readonly defaultView: { matchMedia(query: string): FakeMedia };
  constructor(width: number, dark: boolean) {
    this.width = width;
    this.media = new FakeMedia(dark);
    this.defaultView = { matchMedia: () => this.media };
  }
  createElement(tag: string): FakeNode {
    return new FakeNode(this, tag);
  }
  /** This function gives the count of the listeners that the page has, on its elements and on its media query list. */
  listenerCount(): number {
    return this.created.reduce((sum, node) => sum + node.listenerCount(), 0) + this.media.listeners.size;
  }
}

/** This function makes a page and its host element. The element has the width `width`, in CSS pixels. */
export function fakeHost(width = 390, dark = false): { readonly page: FakePage; readonly host: FakeNode } {
  const page = new FakePage(width, dark);
  return { page, host: page.createElement("div") };
}
