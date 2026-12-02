---
"@mark1russell7/cartography": patch
---

The option `paths` of `renderMap` and the option `relative` of `geometryPath` give the short relative form of the path data. Each point after the first is a step from the point before it, after the rounding, so the drawing is the same. A step of zero is not in the data. The default form does not change.
