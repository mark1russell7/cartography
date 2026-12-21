import { checkCatalog, checkRecord, checkRecordTests, rank, validate, type ComponentRecord } from "@mark1russell7/splay/catalog";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fakeHost, type FakeNode } from "../test/fake-page.ts";
import type { SplayMount } from "../test/mount-contract.ts";
import * as entry from "./catalog.ts";
import { CATALOG, type MapNode } from "./catalog.ts";
import type { MapSpan, MapTelemetry } from "./catalog-telemetry.ts";

// The assignment is a check of the types: each record has each field of a component record.
const RECORDS: readonly ComponentRecord[] = CATALOG;

/** The mount functions of the entry: each export of the entry that starts with `mount`. */
const MOUNTS = Object.keys(entry).filter((name) => name.startsWith("mount"));

type Live = SplayMount<unknown, unknown, MapNode>;

/** This function gives the live component that a record names. */
const liveOf = (record: ComponentRecord): Live => (entry as unknown as Record<string, Live>)[record.module.export]!;

/** The count of the nodes and the listeners that a host has, below it and on the page. */
function leftIn(host: FakeNode, count: () => number): { readonly children: number; readonly listeners: number } {
  return { children: host.children.length, listeners: count() };
}

describe("the component records of the package", () => {
  it("has a record for each mount function of the entry, and no record for a function that is not there", () => {
    expect(MOUNTS.length).toBeGreaterThan(0);
    const named = RECORDS.map((record) => record.module.export).sort();
    expect([...MOUNTS].sort()).toEqual(named);
  });

  it("has records with different ids, and the catalog check of splay passes", () => {
    expect(new Set(RECORDS.map((record) => record.id)).size).toBe(RECORDS.length);
    expect(checkCatalog(RECORDS)).toMatchObject({ tag: "ok" });
  });

  describe.each(RECORDS.map((record) => [record.id, record] as const))("%s", (_id, record) => {
    it("passes the check of the record and validate of splay, for its preview too", () => {
      expect(checkRecord(record)).toMatchObject({ tag: "ok" });
      expect(validate(RECORDS, record.id, record.preview.props, record.preview.rows)).toEqual([]);
    });

    it("has fit fixtures that pass, and misfit fixtures that name their field", () => {
      expect(record.tests.fit.length).toBeGreaterThanOrEqual(2);
      expect(record.tests.misfit.length).toBeGreaterThanOrEqual(2);
      expect(checkRecordTests(record)).toEqual([]);
      for (const misfit of record.tests.misfit) {
        const pointers = validate(RECORDS, record.id, misfit.props, misfit.rows).map((problem) => problem.pointer);
        expect(pointers).toContain(misfit.field);
      }
    });

    it("names an export of the entry that is a function, and its file in the package", () => {
      expect(typeof liveOf(record)).toBe("function");
      expect(record.module.href).toMatch(/^\/shared\/cartography\/catalog\.js$/);
      const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { exports: Record<string, unknown>; publishConfig: { exports: Record<string, unknown> } };
      expect(manifest.exports).toHaveProperty("./catalog");
      expect(manifest.publishConfig.exports).toHaveProperty("./catalog");
    });

    it("is found by its own words, and not found for a shape that it does not accept", () => {
      expect(rank(RECORDS, { words: record.fits[0]!.words }).map((ranked) => ranked.id)).toContain(record.id);
      expect(rank([record], { shapes: ["categories"] })).toEqual([]);
    });

    it("mounts each fixture, gives a span and a metric for its render, and gives no warning for a fit fixture", () => {
      for (const fixture of [record.preview, ...record.tests.fit]) {
        const { host } = fakeHost();
        const spans: { ended: boolean }[] = [];
        let renders = 0;
        let times = 0;
        const telemetry: MapTelemetry = {
          tracer: {
            startSpan: () => {
              const span: { ended: boolean } = { ended: false };
              spans.push(span);
              return { setAttributes: () => undefined, setStatus: () => undefined, recordException: () => undefined, end: () => void (span.ended = true) } satisfies MapSpan;
            },
          },
          meter: { createCounter: () => ({ add: () => void renders++ }), createHistogram: () => ({ record: () => void times++ }) },
        };
        const warnings: string[] = [];
        liveOf(record)(host, { props: fixture.props, rows: fixture.rows, emit: () => undefined, theme: "light", telemetry, logger: { warn: (message) => void warnings.push(message) } });
        expect(spans).toHaveLength(1);
        expect(spans[0]!.ended).toBe(true);
        expect([renders, times]).toEqual([1, 1]);
        expect(warnings).toEqual([]);
      }
    });

    it("removes each node and each listener at destroy, also after an update and a wrong row", () => {
      const { host, page } = fakeHost();
      const before = leftIn(host, () => page.listenerCount());
      const mounted = liveOf(record)(host, { props: record.preview.props, rows: record.preview.rows, emit: () => undefined, theme: "dark" });
      expect(leftIn(host, () => page.listenerCount())).not.toEqual(before);
      mounted.update(record.preview.rows, record.preview.props);
      mounted.update(undefined, { colour: "red", layers: [null] });
      mounted.update(record.preview.rows, record.preview.props);
      mounted.destroy();
      expect(leftIn(host, () => page.listenerCount())).toEqual(before);
      expect(host.all("cartography-map")).toEqual([]);
    });
  });
});
