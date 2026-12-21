/**
 * The component record of the map, for the entry `/catalog` of `@mark1russell7/splay`. It is plain data.
 * The splay registry has no shape for a map, so the record accepts no rows. The frame and the layers are props.
 * The host serves the files of the build of this package below `/shared/cartography/`. A host with a different address changes `module.href`.
 */
export const MAP_RECORD = {
  id: "map.frame",
  version: "1.0.0",
  kind: "diagram",
  places: ["page"],
  title: "Map",
  hint: "A frame on the Earth with its layers, drawn as SVG. A scale bar, a north arrow, a legend and the source of each layer are always on it.",
  icon: ["M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z", "M9 4v14", "M15 6v14"],
  layer: "map",
  order: 10,
  accepts: [],
  props: {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    additionalProperties: false,
    properties: {
      label: { type: "string", minLength: 1, description: "The name of the map for a person who does not see it. The default is the title of the map." },
      style: { type: "string", enum: ["screen", "print"], description: "With screen, the map fills the width of its element and follows the color scheme. With print, it keeps its size on the paper, black on white. The default is screen." },
      legend: { type: "boolean", description: "With false, the map has no legend. The default is true." },
      id: { type: "string", pattern: "^[a-z][a-z0-9-]*$", description: "The identifier of the map: lower case letters, digits and hyphens that start with a letter. It starts each identifier in the SVG. The default is map." },
      frame: {
        type: "object",
        additionalProperties: false,
        required: ["center", "scale", "widthMm", "heightMm"],
        properties: {
          projection: { type: "string", enum: ["azimuthal-equidistant", "web-mercator"], description: "The projection. The default is azimuthal-equidistant at the center, for a map of a small area." },
          center: {
            type: "object",
            additionalProperties: false,
            required: ["lat", "lon"],
            properties: { lat: { type: "number", minimum: -90, maximum: 90 }, lon: { type: "number", minimum: -180, maximum: 180 } },
            description: "The point on the Earth at the middle of the map, as WGS84 degrees.",
          },
          scale: { type: "number", exclusiveMinimum: 0, description: "The denominator of the scale at the center: 24000 for the scale 1:24,000." },
          widthMm: { type: "number", exclusiveMinimum: 0, description: "The width of the map on the paper, in millimetres." },
          heightMm: { type: "number", exclusiveMinimum: 0, description: "The height of the map on the paper, in millimetres." },
        },
        description: "The frame of the map: the part of the Earth that it shows, its scale and its size on the paper.",
      },
      layers: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "features", "style", "source"],
          properties: {
            id: { type: "string", pattern: "^[a-z][a-z0-9-]*$" },
            features: {
              type: "array",
              items: { type: "object", required: ["type", "geometry"], properties: { type: { const: "Feature" } } },
              description: "GeoJSON features. Their positions are [lon, lat] on WGS84.",
            },
            style: { type: "object", description: "The black and white style of the layer: a stroke, a fill, or a point symbol." },
            source: {
              type: "object",
              additionalProperties: false,
              required: ["title", "license"],
              properties: {
                title: { type: "string", minLength: 1 },
                license: { type: "string", minLength: 1 },
                url: { type: "string" },
                date: { type: "string" },
              },
              description: "The source of the features. The attribution of the map names it.",
            },
            filter: { type: "object", description: "The filter of the features. No filter keeps each feature." },
            legend: { type: "string", minLength: 1, description: "The text of the layer in the legend." },
            simplifyMm: { type: "number", exclusiveMinimum: 0 },
            label: { type: "object", description: "The rule of the labels of the features." },
          },
        },
        description: "The layers, from the bottom to the top. Each layer has a source with a title and a license.",
      },
    },
  },
  actions: [
    {
      event: "pick",
      payload: {
        type: "object",
        additionalProperties: false,
        required: ["layer", "index"],
        properties: {
          layer: { type: ["string", "null"] },
          index: { type: ["integer", "null"] },
          id: { type: ["string", "number", "null"] },
          properties: { type: ["object", "null"] },
        },
      },
      says: "A person chose a feature on the map or in its list, or left it. The payload names the layer and the place of the feature in it.",
    },
  ],
  module: { href: "/shared/cartography/catalog.js", export: "mountMap" },
  fits: [
    { words: ["map", "place", "region", "area", "route", "location"], weight: 3 },
    { words: ["shelter", "evacuation", "road", "scale", "print", "atlas", "geography"], weight: 2 },
  ],
  preview: {
    props: {
      label: "A park with a path and a shelter",
      frame: { center: { lat: 45, lon: 10 }, scale: 5000, widthMm: 120, heightMm: 80 },
      layers: [
        {
          id: "park",
          features: [
            {
              type: "Feature",
              properties: { name: "Park" },
              geometry: {
                type: "Polygon",
                coordinates: [
                  [
                    [9.997, 44.9985],
                    [10.003, 44.9985],
                    [10.003, 45.0015],
                    [9.997, 45.0015],
                    [9.997, 44.9985],
                  ],
                ],
              },
            },
          ],
          style: { fill: { gray: 0.88 }, stroke: { widthMm: 0.3 } },
          source: { title: "© Example mapmakers", license: "CC0 1.0" },
          legend: "Park",
        },
        {
          id: "path",
          features: [{ type: "Feature", properties: { name: "Main path" }, geometry: { type: "LineString", coordinates: [[9.998, 44.999], [10, 45], [10.002, 45.001]] } }],
          style: { stroke: { widthMm: 0.6, dashMm: [2, 1] } },
          source: { title: "© Example mapmakers", license: "CC0 1.0" },
          legend: "Path",
        },
        {
          id: "shelter",
          features: [{ type: "Feature", properties: { name: "Shelter" }, geometry: { type: "Point", coordinates: [10, 45] } }],
          style: { point: { symbol: "triangle", sizeMm: 3 } },
          source: { title: "© Example mapmakers", license: "CC0 1.0" },
          legend: "Shelter",
        },
      ],
    },
  },
  tests: {
    fit: [
      {
        props: {
          frame: { center: { lat: 45, lon: 10 }, scale: 24000, widthMm: 100, heightMm: 100 },
          layers: [{ id: "points", features: [{ type: "Feature", properties: null, geometry: { type: "Point", coordinates: [10, 45] } }], style: { point: { symbol: "circle", sizeMm: 2 } }, source: { title: "A source", license: "CC0 1.0" } }],
        },
      },
      { props: {} },
      {
        props: {
          label: "A web map",
          style: "print",
          legend: false,
          id: "town",
          frame: { projection: "web-mercator", center: { lat: 0, lon: 0 }, scale: 1000000, widthMm: 180, heightMm: 120 },
          layers: [],
        },
      },
    ],
    misfit: [
      { props: { style: "poster" }, field: "/props/style" },
      { props: { colour: "red" }, field: "/props/colour" },
      { props: { frame: { center: { lat: 45, lon: 10 }, scale: -1, widthMm: 100, heightMm: 100 } }, field: "/props/frame/scale" },
      {
        props: { layers: [{ id: "roads", features: [], style: { stroke: { widthMm: 0.5 } }, source: { title: "Roads", license: "" } }] },
        field: "/props/layers/0/source/license",
      },
      { props: {}, rows: { places: [] }, field: "/rows" },
    ],
  },
} as const;
