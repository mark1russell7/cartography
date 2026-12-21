// The mount contract of splay (the types Mount, MountInput and Mounted of its entry /catalog), as a copy for the checks of this package.
// The installed splay has no such types yet. A later version of splay replaces this file by an import.
import type { MapTelemetry } from "../src/catalog.ts";

/** The mount contract of splay, as the entry `/catalog` of splay later writes it. The types here are a copy for the check of the fit. */
export type SplayMount<Props, Rows, El> = (
  el: El,
  input: {
    readonly props?: Props | null | undefined;
    readonly rows?: Rows | null | undefined;
    readonly emit: (event: string, payload?: unknown) => void;
    readonly theme: "light" | "dark";
    readonly logger?: { warn(message: string, attributes: Readonly<Record<string, string>>): void } | undefined;
    readonly telemetry?: MapTelemetry | undefined;
  },
) => { update(rows: Rows | null | undefined, props?: Props | null): void; destroy(): void };
