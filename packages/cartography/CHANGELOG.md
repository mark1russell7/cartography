# Changelog

## 0.2.15

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).

## 0.2.14

### Patch Changes

- 9c29292: The range of each package of this repository in `dependencies` is a caret range (`^`), and not one exact version. An app that installs two packages of this repository can then get one copy of a shared package.
  
  A replacement text comes from a function, so a value with a pattern such as `$&` stays as it is.

## 0.2.13

### Patch Changes

- Release the files that the current dependencies build. The shipped files differed from npm at the same version, and no code of the package changed (a dependency or tool update).

## 0.2.12

### Patch Changes

- 331aaea: The new entry `@mark1russell7/cartography/catalog` makes the map a component of a page. It has the component record `MAP_RECORD` for the catalog of splay, the live component `mountMap`, the list `CATALOG` of the records, and `pickAt` for the choice of a feature. The map shows the attribution of each source as text, has a text list of its features, gives the event `pick`, and records a span and metrics for each render.

## 0.2.11

### Patch Changes

- 56f4cb5: The release train: the ranges of @mark1russell7/text change to a version outside the old range.

## 0.2.10

### Patch Changes

- 8c32345: The release train: the ranges of @mark1russell7/text change to a version outside the old range.

## 0.2.9

### Patch Changes

- 0877e5f: The release train: the ranges of @mark1russell7/text change to a version outside the old range.

## 0.2.8

### Patch Changes

- e41cb0c: The release train: the ranges of @mark1russell7/text change to a version outside the old range.

## 0.2.7

### Patch Changes

- bee7177: The release train: the ranges of @mark1russell7/text change to a version outside the old range.

## 0.2.6

### Patch Changes

- f153fbd: The release train: the ranges of @mark1russell7/text change to a version outside the old range.

## 0.2.5

### Patch Changes

- 1e399aa: The release train: the ranges of @mark1russell7/text change to a version outside the old range.

## 0.2.4

### Patch Changes

- 7df80c6: The path option `merge` puts the lines of each layer in one path. The drawing is the same, and each feature does not repeat the style text. The areas and the points do not change.

## 0.2.3

### Patch Changes

- 59a24d1: The option `paths` of `renderMap` and the option `relative` of `geometryPath` give the short relative form of the path data. Each point after the first is a step from the point before it, after the rounding, so the drawing is the same. A step of zero is not in the data. The default form does not change.

## 0.2.2

### Patch Changes

- e09a8f4: `renderMap` clips each line and each area to the frame, so a part out of the frame is not in the SVG. A long route on a page of an atlas gives only its part on the page. An area with no hatch is one path, not two. The drawing does not change.
- 74f50e1: An automated dependency update changes the shipped files, so this PATCH ships them.
- cdb9d9f: The release train: the ranges of @mark1russell7/text change to a version outside the old range.

## 0.2.1

The release train changes the range of `@mark1russell7/text` to a version outside the old range. The public types do not name @mark1russell7/text.

## 0.2.0

- The region of `atlasRegionPages` can be a union of regions (`AtlasUnion`, kind `union`). The atlas keeps each page that shows a part of one of the regions. A region of a union can also be a union.
- The type `AtlasRegion` has the new kind `union`. A `switch` over all the kinds of `AtlasRegion` needs a case for it, so the version is a MINOR before 1.0.0.
- A circle, a corridor and a polygon alone give the same pages as before.

## 0.1.10

- `atlasRegionPages` gives the pages of an atlas of a region: a circle, a corridor along a line, or a polygon with holes. The atlas keeps only the pages that show a part of the region.
- The new types `AtlasRegion`, `AtlasCircle`, `AtlasCorridor`, `AtlasPolygon`, `AtlasRegionPlan` and `RegionAtlas` give the region, the plan and the atlas.
- `atlasOutlines` and `atlasIndexFrame` also take an atlas of a region. `checkFrame` reads only the scale and the size of a frame.
- `atlasPages` gives the same pages as before.
- `@mark1russell7/layout-contract` is a dependency. The plane geometry of the pages comes from it.

## 0.1.9

The release train changes the range of `@mark1russell7/text` to a version outside the old range. The public types do not name @mark1russell7/text.

## 0.1.8

The release train changes the range of `@mark1russell7/text` to a version outside the old range. The public types do not name @mark1russell7/text.

## 0.1.7

The release train changes the range of `@mark1russell7/text` to a version outside the old range. The public types do not name @mark1russell7/text.

## 0.1.6

- `scaleBarSvg` and `northArrowSvg` take an optional paint: the ink and the paper colors of the mark. A screen map can give `currentColor`, so the CSS of its page sets the colors. With no paint, the marks do not change.
- `frameAttribution` gives the lines of an attribution block for a frame and a list of sources. `attributionLines` uses it. A map that a page draws itself with `geometryPath` can name its sources and their licenses. The option `scale: false` leaves out the scale, which is not true on a screen.
- The new type `AttributionOptions` has the option `scale`.
- The new type `MarkPaint` has the two colors.

## 0.1.5

- `simplifyMm` of a layer also simplifies its LineStrings and MultiLineStrings, with `simplifyLines` of geo 0.5.11. The lines of one layer that meet at a position still meet there. A map of roads at a small scale gets a smaller SVG.

## 0.1.4

- The option `heightMm` of `frameAround` is optional. With no height, the scale fits the width, and the height follows from the points.
- `geometryPath` gives the SVG path data of a line or an area on the paper of a frame. `renderMap` uses the same path data.
- The new type `PathOptions` has the count of decimals of the path data. The default is 2.

## 0.1.3

- `frameAround` gives the frame with the largest scale that shows a list of points inside a margin. The center is the middle of their box, or a given point.
- `niceScale` rounds a scale up to a round value of `NICE_SCALE_STEPS`, for example 1:1,500,000. `frameAround` uses it by default.

## 0.1.2

- `atlasPages` gives the pages of an atlas: a grid of frames at one scale on one plane that shows a circle on the Earth.
- Neighbor pages share a strip at their common edge. Each page has a name, for example `B3`, and the names of its neighbor pages.
- `atlasOutlines` gives the outline of each page as a polygon feature, for a layer of an index map.
- `atlasIndexFrame` gives the frame of an index map that shows all the pages.
- The field `edges` of a map puts a text at the middle of an edge of the frame, in a white box with an arrow. No label covers the box.
- An obstacle of `placeLabels` can have a half height `halfHeight` that is not its half width.
- The new code `atlas` of `MapError` tells that the radius or the overlap of an atlas is not correct.

## 0.1.1

- The field `legendPlace` of a map puts the scale bars and the legend below the frame (the default) or in a column at the right side.
- `mapMargins` gives the space of the SVG around the frame. The size of the frame does not change it.
- `fitFrame` gives the frame with the largest area in one of a list of spaces, and the place of the legend. A list can have a paper upright and in landscape.

## 0.1.0

- The first version.
- A map is data: a frame, layers with filters and black and white styles, and the source of each layer.
- `renderMap` gives an SVG in millimetres, with the scale bars, the legend, the north arrow and the attribution block.
