# @expressive/three

Agreed scope and shape - update this file in the PR that changes either.

## Goal

A three.js scene graph built as an addressable `Model` tree. Nodes are classes, behavior lives in their fields and methods, and values reach the three.js object through field writes - no render pass, no prop channel. The Model tree's main value is the address space - scenes are found, referenced and composed by class; reactivity serves discrete state, and animation opts out.

## Agreed shape

- **Nodes are `Model`s**, not `Component`s - only `Viewport` renders. JSX is at most sugar for props and children - not designed around.
- **Placement defaults to ownership.** Ownership (`get(Model)`) is lifetime; placement is where a node draws. Unplaced, a node attaches under the nearest owning `Object3D`, past owners which are not nodes. References (`get()`) and guests (already-active instances) do not attach. `parent` places explicitly - a node, `null` for nowhere, or an instruction (`parent = get(World)`); it stays out of the store, so the node held there is not adopted. `children` is the read view, one parent at a time. Placement never touches lifetime - pools spawn by placing and despawn by unplacing; a destroyed parent returns its placed nodes to their owner. Only edges between our nodes are managed; three never writes back.
- **Existence is the ownership lifecycle** - field assignment, pool add/delete, destroy. Gating is state, not conditional rendering.
- **GPU resources are reference-counted.** Geometry and materials held by members (each entry of a material list) are counted across nodes - assignment holds, replacement and destroy release, the last release disposes. No markers: sharing is common (three's `clone()` shares, loaded models share) and an over-eager dispose only costs a re-upload on next use. `FinalizationRegistry` does not fit - GPU memory is invisible to the collector. Resources attached through `_object` are not counted.
- **Scenes are addressable.** Compose with fields (`turret = new Turret()`) and pools (`enemies = has((e: Mob | Boss) => e)`) on the owning class. A separate manager class only when the population has state of its own (an aggro table). Order is not significant - three sorts draws; `renderOrder` is explicit.
- **Primitives declare a fixed member contract** - instructions claimed with `def(this)`; the three.js object is the storage. Transforms (`position`, `rotation`, `scale`) read as the live three.js vector and follow expressive's in-place rule - assigning a vector copies it in and dispatches if changed, mutating in place is silent, `set('position')` announces. Assign to place, mutate to animate. Vectors only - no tuple form. A `THREE.Color` member (`color`, `groundColor`) follows the same rule. A subclass default reaches the object as the member's starting value. A subclass may derive a member with an instruction (`geometry = set((self) => …)`, or an async factory) - each value is written through once updates batch. A derived transform reads as the value returned, not the live vector, so mutating it in place does not move the object.
- **The catalogue is generated.** Each primitive is one line - `class Mesh extends node(THREE.Mesh, ['geometry', 'material']) {}` - members typed from three's own declarations, an optional base for shared members (`node(THREE.PointLight, ['distance', 'decay'], Light)`), projection updated for any object with `updateProjectionMatrix`. The key list is the contract - what is reactive - and stays explicit. `node()` is internal; `Object3D` subclassing (`create()` returning any three object) is the public escape hatch for classes we do not ship.
- **Internals are protected** - `_object`, `create()`. `_object` is a getter over a module-private store; reaching it marks the node, and `draw()` checks marked nodes' structure - a node moved there instead of through `parent` warns once and goes back, unless it now sits under a foreign object (a loaded bone). Values in frame handlers go through members; structure and lifecycle never go through `_object`. The base is generic (`Object3D<T>`), so `_object` is typed per subclass.
- **Per-frame work is imperative** - `Frame.each` mutating live vectors (`this.rotation.y += …`), dispatching nothing. A dispatch costs ~1.7µs per write against ~9ns in place, so continuous motion mutates. Reactive state describes what exists; the clock drives what it does.
- **Listeners end with their scope** - `frame.each` and `focus.select/hold/drag` register as effects, so each ends with the effect, `new()`, hold or drag it was added in, when its source is destroyed, or on the function returned. Not joined after an `await`. A `select` has no duration, so what it adds stays until stopped.
- **One host-facing root** - `Viewport` owns the renderer and a `Frame`; a subclass supplies `scene` and `camera`. It is a `Component` whose `render()` is one `<canvas>`, created through the host-neutral `@expressive/jsx`, so `<Game className="stage" />` works in dom and React and the package carries no host code. Props which are not its members reach the canvas; they are typed `any` until mvc has host-mapped intrinsics. Outside a tree, a host hands it a surface - `attach(canvas | gl)`, or its own `<canvas ref={viewport.canvas} />`. A WebGL context attaches the same way; React Native's `GLView` is untested (see Bullpen). Its frame hook is `draw()` - `render()` is the host's. Drawing is continuous while attached.

## Status

Built: `Object3D`, `Group`, `Scene`, `Mesh`; member contract for `visible`, `geometry`, `material`, and live-vector transforms; `lookAt()`; placement (`parent`, `children`) defaulting to ownership; lifecycle; `Frame`, `loop()` (step capped at 0.1s); `Viewport<R>` refitting any assigned camera, perspective and orthographic cameras, lights, `Scene` `background`/`fog`/`environment`; guarded `_object`. 100% coverage against real `THREE.Scene` graphs; drawing verified in Chrome by `three-probe.ts`.

## MVP

- [x] Placement - `parent` and `children` (see Agreed shape).
- [x] Guarded `_object` (see Agreed shape).
- [x] Viewport root - renderer, resize, loop, `draw()`.
- [x] Camera and light nodes - `PerspectiveCamera`, `OrthographicCamera` (a Viewport keeps its vertical extent and fits the width); `Light` (`color`, `intensity`) with `AmbientLight`, `HemisphereLight`, `DirectionalLight`, `PointLight`, `SpotLight`.
- [x] Asset node - `Asset` loads a glTF `url` once per URL and clones its scene under the node. Loading holds `ready` (a setup handler's promise), so an owner is ready once every asset under it has loaded. `url` reassigns to swap content - the old content stays until the new lands, and only the newest assignment loads; unset shows none. `loaded` is read-only. `clip` plays a named animation on the nearest `Frame` and unsetting it fades to the rest pose; `part(name)` reaches a loaded object for per-frame values. A failed first load reports to `catch` and destroys the node; a failed swap reports and keeps the old content. A failed URL leaves the cache, so the next instance retries. Placement runs at `ready`, so a group owning an asset is placed once the load lands - subtrees appear complete. Shared geometry belongs to the cache and is not disposed per instance.
- [x] Asset parts - `Part` is a `Mesh` node over a named object in the nearest owning `Asset`. It stands for the loaded object itself, not a copy, so clips, bones and placement in the file keep working; `parent` has no effect. A member set on the node is kept and carried over when `url` swaps - told apart from the file's by comparing with what the file gave. The file's own geometry and materials belong to the cache and are never disposed by a part. A name the file lacks warns and draws nothing. A glTF mesh with several materials loads as a group of meshes - name one of those to give it a `material`.
- [x] Instancing - `InstancedMesh` draws every `Instance` directly under it in one call. Instances are ordinary nodes, so ownership, placement, pools and pointer targets work unchanged; transforms mutate silently, so matrices and colors are copied from them whenever world matrices update (~1.3ms per 10,000). Buffers start at 16, grow by doubling and are released on growth and destroy. No culling - bounds would have to be recomputed over every instance each frame. An `Instance` costs ~70µs to create; past tens of thousands, a hand-written `Object3D` over three's own class is the tool.
- [x] Shadows - `castShadow` and `receiveShadow` on every node; `shadow` live on lights which throw them; `shadows` on the Viewport enables PCF shadow maps (three r185 deprecates the soft variant) and recompiles the scene's materials on a change, which three does not do itself.
- [x] Textures - `texture(url, settings?)` loads once per URL and shares; an `.hdr` loads through `HDRLoader` mapped equirectangular, with an empty image until it lands so three does not bake its environment from the 1×1 placeholder (it does once, and keeps it). Textures are not counted for disposal - cached for the page.
- [x] Orbit controls - `orbit(settings?)` on a Viewport installs three's `OrbitControls` from an effect on `surface` (now read-only state) and `camera`, updated each frame, disposed on detach.
- [x] Real-browser verification - `bun .github/scripts/three-probe.ts` draws in Chrome and reads back pixels.
- [x] Pointer - `pointer(handlers?)` is an instruction making a node a target; its field (conventionally `focus`) reads `{ point, sources }` while any `Pointer` aims at the node or something drawn under it, else `undefined`. A fresh object dispatches when aim arrives, leaves or a source joins; `point` is live and silent, like the transform vectors. `sources` lists each aiming `Pointer`, whose own `point` is where it meets this node - enough for two-handed XR manipulation. Handlers classify gestures in one place: `select` (pressed and released on the node, before a hold and without a drag), `hold` (still past 0.5s on the frame clock) and `drag` (moved past 4px; a live `move` on a camera-facing plane through the grab point). `hold` and `drag` may return a function run when the gesture ends; per-frame work stays in `frame.each`. A function alone is `select`. The field is one object per stretch of aim, updated in place as sources come and go; its `select`, `hold` and `drag` methods add listeners for that stretch, counted in classification like declared handlers and dropped when aim leaves. Added in an effect, one makes a gesture conditional on the node's state or a mode it reads with `get()` - a declared handler can't, since its presence alone changes classification. `get(Pointer)` is for what isn't about one node: readouts, cursors, reticles. Only the node a hit resolves to handles it - no bubbling. A `Pointer` is one source of aim with `hit`, `point` and `pressed` as read-only state; a `Viewport` owns one for its canvas - pointer events cover mouse, touch and pen, raycast every frame after drawing and immediately on press and release, so a tap needs no aim first. A WebGL context gets no source.

## Prerequisites in mvc

- **Public ownership** - done (gabeklein/expressive-mvc#460). The owner walk uses `get(Model, false)`; the build imports only `@expressive/mvc`.
- **Field `get()` of a distant ancestor** - done (gabeklein/expressive-mvc#466). `parent = get(World)` resolves in a host-less scene.
- **A sibling-owned instance from a host-less tree** - open. `Asset` finds its `Frame` by walking owners and the children held in their fields (`nearest()`), as a `get(Frame)` field would, except it does not look inside collections; core could resolve this for a lookup at `ready`.

## Open decisions

None.

## Bullpen

- A native camera controller - `OrbitControls` works, but fights nothing yet; one mutating `camera.position` per frame from a reactive `target` would fit the conventions better.
- Texture disposal counting and decoders (DRACO, KTX2, Meshopt) for `Asset`; `.exr`.
- Shadow map type and `shadow.radius` as Viewport settings.
- More sources - XR gaze (camera forward) and controllers (their pose) as `Pointer` subclasses differing only in the ray they produce; a WebGL context's host (React Native) feeding positions. Needs a public seam for producing the ray.
- A tab walk - a `Pointer` source choosing `hit` from an ordered list instead of a ray, for keyboard selection. Targets would follow unchanged.
- Multi-touch - one `Pointer` per active pointer id, rather than one per canvas.
- Tunable hold time and drag distance - fixed until something needs them.

- An asset's `Frame` is found once at `ready`; a node moved under another viewport keeps the first clock.
- An asset cache as a `Model` read through `get(Assets, url)` (core's overridable static `get`), for per-context caches and eviction.

- Warning when a subclass field shares a name with a three.js property it does not reach (`power` on `PointLight`) - considered and set aside: three objects carry common names (`name`, `type`, `id`), so it would fire on legitimate fields.
- A cheap "is this node drawn" check for frame handlers on unplaced nodes.

- `node()` public, as r3f's `extend` - once a real case needs reactive members on a class we do not ship, and the internal form has settled.

- Pausing - tabled until realistic scene structures exist. Few interactive scenes want to stop between interactions (idle animations, fidgets, particles), so a user-driven pause likely beats automatic invalidation. Silent transform mutation leaves no trace; any automatic scheme would rest on frame handlers implying continuous drawing.
- Dev warning when a node's transform is assigned on many consecutive frames - animate by mutating in place.
- Light targets - directional and spot lights aim at the world origin (three's default target). Aiming elsewhere wants a node as `target`, which three needs in the scene graph or updated by hand.
- Texture disposal - `material.dispose()` leaves textures; counting them means walking a material's texture slots. A pin for resources too large to re-upload, if that cost shows up.
- Shadows - `castShadow`/`receiveShadow` members and a Viewport switch for the renderer's shadow map.
- React Native entry or recipe - `GLView` context, `endFrameEXP()` after each draw, resize and frame pacing without `ResizeObserver`.
- Tuple form for transforms (`position = [0, 1, 0]`) - needs mvc's `Model.Assign` to honour setter types (new public type), or stays out.
- World-preserving reparent (three's `attach`) as a node method; pooling helpers.
- Lazy matrices - `matrixAutoUpdate` off; recompute only subtrees a setter moved.
- Batching static subtrees - merged geometry, `BatchedMesh`.
- JSX - host-rendered placement as a second attachment source (host-rendered instances have no owner, so no conflict), or reading the element tree directly.

## Non-goals

- An r3f-style intrinsic catalogue, prop-driven updates, a second React renderer or context bridge.
