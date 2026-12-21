/// <reference lib="dom" />
import { describe, expect, it } from "vitest";
import type { SplayMount } from "../test/mount-contract.ts";
import { mountMap, type MapNode, type MapProps, type MapRows } from "./catalog.ts";

// These assignments are checks of the types. A browser element and a browser document fit the parts of the DOM that the map uses,
// and the mount fits the contract of splay.
const element: MapNode = null as unknown as HTMLElement;
const live: SplayMount<MapProps, MapRows, HTMLElement> = mountMap;

describe("the types of the mount", () => {
  it("fit the browser DOM and the mount contract of splay", () => {
    expect(typeof element).toBe("object");
    expect(live).toBe(mountMap);
  });
});
