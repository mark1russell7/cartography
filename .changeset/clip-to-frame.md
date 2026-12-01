---
"@mark1russell7/cartography": patch
---

`renderMap` clips each line and each area to the frame, so a part out of the frame is not in the SVG. A long route on a page of an atlas gives only its part on the page. An area with no hatch is one path, not two. The drawing does not change.
