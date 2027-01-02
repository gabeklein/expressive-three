---
'@expressive/three': minor
---

`Viewport` is a `Component` - `<Game className="stage" />` renders its `<canvas>` in dom and React trees, and unmounting destroys it. Fields are props, other props reach the canvas, and a subclass puts controls around `super.render(props)`. Adds `@expressive/jsx` as a dependency.
