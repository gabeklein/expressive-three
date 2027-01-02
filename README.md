# @expressive/three

A three.js scene graph built from Expressive MVC `Model` classes. Unreleased -
scope, decisions and status live in [FEATURE.md](FEATURE.md).

```ts
class Spinner extends Mesh {
  frame = get(Frame);
  speed = 2;

  geometry = new THREE.BoxGeometry();
  material = new THREE.MeshStandardMaterial({ color: 'tomato' });

  boost(by: number) {
    this.speed += by;
  }

  protected new() {
    this.frame.each((delta) => {
      this.rotation.y += this.speed * delta; // in place - no dispatch
    });
  }
}

class Arena extends Scene {
  ground = new Mesh();
  spinner = new Spinner({ position: new THREE.Vector3(0, 1, 0) });
}

class Eye extends PerspectiveCamera {
  position = new THREE.Vector3(0, 2, 6);
}

class Game extends Viewport {
  scene = new Arena();
  camera = new Eye();
}

const game = Game.new();
const arena = game.scene;

// in a host's tree: <Game className="stage" /> - or game.attach(canvas | gl)

arena.spinner.position = new THREE.Vector3(0, 2, 0); // copied into the object, dispatched
arena.spinner.position.y += 1; // in place, silent - `set('position')` to announce
arena.spinner.boost(1);
```

- **Nodes** - `Object3D`, `Group`, `Scene`, `Mesh`, `PerspectiveCamera`,
  `OrthographicCamera`, and `AmbientLight`, `HemisphereLight`,
  `DirectionalLight`, `PointLight`, `SpotLight` (all `Light`). Each represents
  one three.js object, made once by `create()` and held as protected `_object`.
  For a class not listed, extend `Object3D` and return it from `create()`.
- **Members** - `visible`, plus `geometry` and `material` on `Mesh`, are
  reactive fields stored on the three.js object. Cameras and lights add their
  own (`fov`, `zoom`, `intensity`, ...); projection updates as they change. `position`, `rotation` and
  `scale` read as the object's live vectors: assign one to place (copied in,
  dispatched if changed), mutate in place to animate (silent). Light colors work
  the same way. A subclass sets defaults as plain fields; constructor arguments
  override them.
- **Placement** - unset, a node draws under the nearest `Object3D` owning it,
  through a field or a `has()` pool, past owners which are not nodes. A `get()`
  reference or an already-active instance does not attach. Assign `parent` to
  draw elsewhere (`null` for nowhere, or `parent = get(World)`); `children` lists
  what draws under a node. Placement never changes lifetime - destroying a node
  detaches it, destroying its parent returns it to its owner.
- **`Asset`** - a loaded glTF model. `url` names the file, loaded once per URL
  and cloned per instance; loading holds `ready`, so an owner is ready once its
  assets are. `clip` plays a named animation; `part(name)` reaches a loaded
  object for per-frame values.
- **`Part`** - a named object in the `Asset` owning it, as a node:
  `seat = new Part({ name: 'Seat' })`. It stays where the file put it and reads as the
  file has it; a member set on it (`material`, `visible`, `position`) replaces the
  file's and carries over when `url` swaps. Assign a `material` rather than mutating the
  file's, which every copy shares. Takes `pointer()`, and nodes placed under it follow.
- **Disposal** - geometry and materials are counted across the nodes holding
  them and disposed when the last one replaces them or is destroyed. Sharing
  needs no marking.
- **`Viewport`** - the one host-facing root. Owns the renderer and a `Frame`; a
  subclass supplies `scene` and `camera`. A `Component` - `<Game className="stage" />`
  renders its canvas in a dom or React tree, fields are props, and the rest reach the
  canvas. Override `render()` to put controls beside `super.render(props)`. Draws every frame while attached to a
  canvas or WebGL context, sizing renderer and camera to it - including a camera
  assigned later. `draw()` is protected - override to wrap it; `_renderer` is a
  `WebGLRenderer` unless `createRenderer()` returns another (`Viewport<R>`).
- **`InstancedMesh`** - one `geometry` and `material` drawn in a single call for every
  `Instance` placed directly under it. An instance is a node: live transforms,
  `visible`, `color` (multiplies the material's), and `pointer()`. Hold them in a pool -
  `mobs = has(Mob)`. Never culled.
- **Shadows** - `shadows = true` on the Viewport turns on shadow maps. A node
  marks itself `castShadow` or `receiveShadow`; a light that throws shadows
  exposes `shadow` live - size its map and camera bounds in place, then
  `shadow.camera.updateProjectionMatrix()`.
- **`texture(url, settings?)`** - a texture loaded once per URL and shared, so
  settings are shared too; three fills it in when the file lands. A color map
  needs `colorSpace: SRGBColorSpace`. An `.hdr` maps equirectangular, so
  `environment = texture('/sky.hdr')` lights a scene and `background` shows it.
- **`controls = orbit(settings?)`** - three's `OrbitControls` on a Viewport's
  camera while attached to a canvas, following a camera switch; the field reads
  the controls, or `undefined` while detached. They move the camera in place.
- **Pointer** - `focus = pointer(handlers?)` makes a node a pointer target: hits
  on it or anything drawn under it resolve to it. The field reads
  `{ point, sources }` while any source aims there, else `undefined`; `point` is
  live and moves without dispatch. Handlers take gestures - a function alone is
  `select`; `{ select, hold, drag }` for more. `hold` and `drag` may return a
  function run when the gesture ends (release, drop), and listeners added inside end
  with it; `drag(move)` gets a live `move.point`/`move.delta` on a plane facing the
  camera, read it in a frame handler. While aimed at, `focus.select/hold/drag(fn)` add listeners for that
  stretch of aim, each returning a function to stop, all dropped when aim leaves -
  add one in an effect to make a gesture conditional on the node's state or a
  mode it reads: `if (focus && moving) focus.drag(…)`. A Viewport's `pointer` is one source - mouse, touch or pen over its
  canvas - read with `get(Pointer)`: `hit`, `point` and `pressed` are read-only
  state.
- **`Frame`** - per-frame callbacks via `each()`, mutating vectors in place. One ends
  with the effect, `new()`, hold or drag it was added in; outside those, or after an
  `await`, call the function returned to stop it. `loop()` drives
  one from `requestAnimationFrame`, capping a step at 0.1s.

## Notes

- **Swappable resources** - a default narrows a member's type: `geometry = BOX` makes it
  `BoxGeometry`. Write `geometry: BufferGeometry = BOX` to swap shapes later.
- **Switching cameras** - give each camera its own field and point `camera` at one. Replacing
  the only reference destroys the old camera; separate fields keep each alive with its settings.
- **Light toggles** - prefer `intensity = 0` to `visible = false` for quick toggles: changing the
  number of visible lights makes three recompile every material's shader.
- **Typed containers** - a container narrows what it holds with
  `declare readonly children: readonly Mob[]`, so a control reading it back needs no cast.
- **The world** - a node's `get(Scene)` resolves the nearest `Scene` above it, so
  `parent = get(Scene)` places into the root without declaring a `World` class.
- **Orthographic extent** - three's default is ±1 unit vertically; set `top` and `bottom` for the
  scene's scale. The Viewport fits the width.
