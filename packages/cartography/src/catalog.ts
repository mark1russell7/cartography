/**
 * The component record of the map and its mount, for a host of components that follows the entry `/catalog` of `@mark1russell7/splay`.
 * The record is data. The function `mountMap` is the live component that the record names.
 *
 * @packageDocumentation
 */

import { MAP_RECORD } from "./catalog-record.ts";

export { MAP_RECORD } from "./catalog-record.ts";
export {
  frameFromData,
  MAP_LIST_LIMIT,
  mountMap,
  type MapFrameData,
  type MapLogger,
  type MapChild,
  type MapEvents,
  type MapMedia,
  type MapMountInput,
  type MapMounted,
  type MapNode,
  type MapPage,
  type MapPicked,
  type MapProps,
  type MapRows,
} from "./catalog-mount.ts";
export { pickAt, type MapPick } from "./catalog-pick.ts";
export {
  MAP_METRICS,
  MAP_RENDER_ATTRIBUTES,
  MAP_RENDER_SPAN,
  MAP_SCOPE,
  type MapRenderCause,
  type MapRenderFacts,
  type MapTelemetry,
} from "./catalog-telemetry.ts";

/** The component records of this package, one for each visual part. A host lists them, and the contract test goes over them. */
export const CATALOG: readonly (typeof MAP_RECORD)[] = [MAP_RECORD];
