/**
 * The telemetry of the render of the map: one span and two metric points for each render.
 * The page gives the tracer and the meter. An OpenTelemetry tracer and meter fit the types below.
 * With no tracer and no meter, a render records nothing.
 */

/** The scope of the tracer, the meter and the logger of the map. */
export const MAP_SCOPE = "@mark1russell7/cartography/catalog";

/** The name of the span of one render of the map. */
export const MAP_RENDER_SPAN = "cartography.map.render";

/** The names of the metrics of the render of the map. */
export const MAP_METRICS = {
  /** The count of the renders, by cause, state and type of error. */
  renders: "cartography.map.renders",
  /** The time of one render in seconds, by cause, state and type of error. */
  duration: "cartography.map.render.duration",
} as const;

/** The names of the attributes of the span and the metric points of a render. */
export const MAP_RENDER_ATTRIBUTES = {
  /** The cause of the render: `create` or `data`. */
  cause: "cartography.map.cause",
  /** The state of the map after the render: `ready`, `empty` or `fault`. */
  state: "cartography.map.state",
  /** The count of the features that the map draws. Only the span has it. */
  marks: "cartography.map.features",
  /** The type of the error of a render that throws. */
  error: "error.type",
} as const;

/** The cause of a render: the first render, or new data or props. */
export type MapRenderCause = "create" | "data";

/** The attributes of a span or a metric point. */
export type MapAttributes = Readonly<Record<string, string | number>>;

/** The part of an OpenTelemetry span that the map uses. */
export interface MapSpan {
  setAttributes(attributes: MapAttributes): unknown;
  setStatus(status: { readonly code: number; readonly message?: string }): unknown;
  recordException(exception: Error | string): unknown;
  end(): void;
}

/** The part of an OpenTelemetry tracer that the map uses. */
export interface MapTracer {
  startSpan(name: string, options?: { readonly attributes?: MapAttributes }): MapSpan;
}

/** The part of an OpenTelemetry counter that the map uses. */
export interface MapCounter {
  add(value: number, attributes?: MapAttributes): void;
}

/** The part of an OpenTelemetry histogram that the map uses. */
export interface MapHistogram {
  record(value: number, attributes?: MapAttributes): void;
}

/** The description of a metric. */
export interface MapMetricOptions {
  readonly unit?: string;
  readonly description?: string;
  readonly advice?: { readonly explicitBucketBoundaries?: number[] };
}

/** The part of an OpenTelemetry meter that the map uses. */
export interface MapMeter {
  createCounter(name: string, options?: MapMetricOptions): MapCounter;
  createHistogram(name: string, options?: MapMetricOptions): MapHistogram;
}

/** The tracer and the meter of the page. */
export interface MapTelemetry {
  readonly tracer?: MapTracer | undefined;
  readonly meter?: MapMeter | undefined;
}

/** The facts of a render that the mount gives at its end. */
export interface MapRenderFacts {
  readonly state: "ready" | "empty" | "fault";
  readonly marks: number;
}

/** This function records one render around `run`. An error of `run` goes to the caller after its record. */
export type MapRender = (cause: MapRenderCause, run: () => MapRenderFacts) => void;

/** The clock of the page and of Node. The source has no DOM types and no Node types. */
declare const performance: { now(): number };

/** The code of the status of a span with an error, as `SpanStatusCode.ERROR` of OpenTelemetry. */
const STATUS_ERROR = 2;

/** The limits of the buckets of the time of a render, in seconds: from 0.1 ms to 1 s. */
const RENDER_BUCKETS = [0.0001, 0.0005, 0.001, 0.0025, 0.005, 0.01, 0.0167, 0.025, 0.05, 0.1, 0.25, 0.5, 1];

/** This function starts `step`, and an error of the telemetry does not stop the map. */
function safe<T>(step: () => T): T | undefined {
  try {
    return step();
  } catch {
    return undefined;
  }
}

interface Instruments {
  readonly renders: MapCounter;
  readonly duration: MapHistogram;
}

/** The instruments of a meter. A meter gets its instruments one time. */
const made = new WeakMap<MapMeter, Instruments>();

function instrumentsOf(meter: MapMeter): Instruments {
  let instruments = made.get(meter);
  if (instruments === undefined) {
    instruments = {
      renders: meter.createCounter(MAP_METRICS.renders, { unit: "{render}", description: "The renders of the map, by cause, state and type of error" }),
      duration: meter.createHistogram(MAP_METRICS.duration, {
        unit: "s",
        description: "The time of one render of the map, by cause, state and type of error",
        advice: { explicitBucketBoundaries: RENDER_BUCKETS },
      }),
    };
    made.set(meter, instruments);
  }
  return instruments;
}

/** This function gives the low-cardinality type of an error: the name of an `Error`, or `_OTHER`. */
const errorType = (error: unknown): string => (error instanceof Error ? error.name : "_OTHER");

/**
 * This function gives the function that records each render of one map.
 * Each render gets one span and one point of each metric. The span has the count of the features. No signal has the title of the map or a value of its data.
 */
export function mapRenderTelemetry(telemetry: MapTelemetry | undefined): MapRender {
  const { tracer, meter } = telemetry ?? {};
  if (tracer === undefined && meter === undefined) return (_cause, run) => void run();
  const instruments = meter === undefined ? undefined : safe(() => instrumentsOf(meter));
  return (cause, run) => {
    const start: MapAttributes = { [MAP_RENDER_ATTRIBUTES.cause]: cause };
    const span = safe(() => tracer?.startSpan(MAP_RENDER_SPAN, { attributes: start }));
    const started = performance.now();
    let point: MapAttributes = start;
    try {
      const facts = run();
      point = { ...start, [MAP_RENDER_ATTRIBUTES.state]: facts.state };
      safe(() => span?.setAttributes({ [MAP_RENDER_ATTRIBUTES.state]: facts.state, [MAP_RENDER_ATTRIBUTES.marks]: facts.marks }));
    } catch (error) {
      point = { ...start, [MAP_RENDER_ATTRIBUTES.error]: errorType(error) };
      safe(() => {
        span?.recordException(error instanceof Error ? error : String(error));
        span?.setStatus({ code: STATUS_ERROR, message: error instanceof Error ? error.message : String(error) });
        span?.setAttributes({ [MAP_RENDER_ATTRIBUTES.error]: errorType(error) });
      });
      throw error;
    } finally {
      const seconds = (performance.now() - started) / 1000;
      safe(() => instruments?.renders.add(1, point));
      safe(() => instruments?.duration.record(seconds, point));
      safe(() => span?.end());
    }
  };
}
