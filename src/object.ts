import { def, Model } from '@expressive/mvc';
import * as THREE from 'three';

const OBJECT = new WeakMap<object, THREE.Object3D>();
const NODE = new WeakMap<THREE.Object3D, Object3D>();
const AT = new WeakMap<Object3D, Object3D | undefined>();
const TOUCHED = new Set<Object3D>();
const WARNED = new WeakSet<Object3D>();
const USES = new WeakMap<object, number>();
const BORROWS = new WeakMap<Object3D, Map<string, Slot>>();

interface Slot {
  given: unknown;
  recount(): void;
}

/** A scene graph node, representing the three.js object `create` returns. */
abstract class Object3D<T extends THREE.Object3D = THREE.Object3D> extends Model {
  /**
   * The three.js object this node represents. Read values and mutate them per frame through members;
   * structure (`add`, `remove`, `parent`) and lifecycle (`dispose`) go through `parent` and destroying the node.
   */
  protected get _object(): T {
    const self = this.is;
    TOUCHED.add(self);
    return OBJECT.get(self) as T;
  }

  declare visible: boolean;

  /** Whether this object throws a shadow, and whether shadows land on it - with `shadows` on the Viewport. */
  declare castShadow: boolean;
  declare receiveShadow: boolean;

  /** Live vector - mutate in place to animate without dispatch; assign one to place and dispatch. */
  declare position: THREE.Vector3;
  declare rotation: THREE.Euler;
  declare scale: THREE.Vector3;

  /**
   * Node this one draws under. Unset follows ownership - the nearest owning node; `null` draws nowhere.
   * Placement never changes lifetime.
   */
  declare parent: Object3D | null | undefined;

  /** Nodes currently drawn under this one. */
  declare readonly children: readonly Object3D[];

  constructor(...args: Model.Args) {
    super(...args);

    const object = this.create();

    object.name = String(this);
    OBJECT.set(this, object);
    NODE.set(object, this);

    this.parent = placement();
    this.children = def(() => ({ get: () => [...placed(this)], set: false }));
    members(this, ['visible', 'castShadow', 'receiveShadow', 'position', 'rotation', 'scale']);
    def(this);
  }

  /** Turn to face a point in world space. */
  lookAt(target: THREE.Vector3): void;
  lookAt(x: number, y: number, z: number): void;
  lookAt(x: THREE.Vector3 | number, y?: number, z?: number) {
    const object = objectOf(this);

    if (typeof x == 'number') object.lookAt(x, y!, z!);
    else object.lookAt(x);

    this.set('rotation');
  }

  protected abstract create(): T;
}

type Base = abstract new (...args: any[]) => Object3D<any>;

/**
 * A node class for a three.js class - `keys` become members, typed from three's own declarations.
 * An object with `updateProjectionMatrix` gets it after each member write.
 */
function node<T extends THREE.Object3D, K extends keyof T & string = never, B extends Base = typeof Object3D>(
  Type: { prototype: T },
  keys: readonly K[] = [],
  base?: B
) {
  const changed =
    'updateProjectionMatrix' in Type.prototype
      ? (object: THREE.Object3D) => (object as THREE.PerspectiveCamera).updateProjectionMatrix()
      : undefined;

  abstract class Node extends ((base || Object3D) as typeof Object3D<T>) {
    constructor(...args: Model.Args) {
      super(...args);
      members(this, keys, changed);
      def(this);
    }

    protected create() {
      return new (Type as unknown as new () => T)();
    }
  }

  return Node as unknown as Pick<B, keyof B> &
    (abstract new (...args: Model.Args) => InstanceType<B> & Object3D<T> & Pick<T, K>);
}

class Group extends node(THREE.Group) {}
class Scene extends node(THREE.Scene, ['background', 'fog', 'environment']) {}
class Mesh extends node(THREE.Mesh, ['geometry', 'material']) {}

type Members = Record<string, unknown>;

function nodeOf(object: THREE.Object3D) {
  return NODE.get(object);
}

function objectOf(self: object) {
  return OBJECT.get(self)!;
}

function members(self: Object3D, keys: readonly string[], changed?: (object: THREE.Object3D) => void) {
  for (const key of keys) (self as unknown as Members)[key] = member(changed);
}

/**
 * A field stored on the three.js object. A subclass default is placed there; where a subclass
 * derives the field instead, each value is written through. Geometry and materials held by
 * members are counted - one no node holds any more is disposed.
 */
function member(changed?: (object: THREE.Object3D) => void) {
  return def((key, self: Object3D, state: Members) => {
    const read = () => membersOf(self)[key];
    const given = copy(read());
    const live = vector(given);

    if (key in state) {
      place(membersOf(self), key, state[key], live);
      delete state[key];
      changed?.(objectOf(self));
    }

    let held = read();

    const recount = () => {
      const previous = held;

      if (read() !== previous) {
        hold((held = read()));
        release(previous);
      }
    };

    hold(held);
    BORROWS.get(self)?.set(key, { given, recount });

    return {
      get: read,
      set(value: unknown) {
        try {
          return write(self, membersOf(self), key, value, live);
        } finally {
          recount();
          changed?.(objectOf(self));
        }
      },
      destroy: () => release(held)
    };
  });
}

/** Let `self` stand for objects it did not create - it stays where each is found, see `adopt`. */
function borrow(self: Object3D) {
  BORROWS.set(self, new Map());
}

/** Stand for `object` instead - members set on `self` carry over, the rest become what `object` has. */
function adopt(self: Object3D, object: THREE.Object3D) {
  const last = objectOf(self);
  const from = membersOf(self);
  const to = object as unknown as Members;
  const slots = BORROWS.get(self)!;

  for (const [key, slot] of slots) {
    const value = from[key];
    const kept = vector(value) ? !(value as THREE.Vector3).equals(slot.given as THREE.Vector3) : value !== slot.given;

    slot.given = copy(to[key]);
    if (kept) place(to, key, value, vector(value));
  }

  NODE.delete(last);
  NODE.set(object, self);
  OBJECT.set(self, object);

  for (const child of placed(self)) object.add(objectOf(child));

  for (const [key, { recount }] of slots) {
    recount();
    self.set(key);
  }
}

function resources(value: unknown) {
  return (Array.isArray(value) ? value : [value]).filter(
    (item): item is THREE.BufferGeometry | THREE.Material =>
      item instanceof THREE.BufferGeometry || item instanceof THREE.Material
  );
}

function hold(value: unknown) {
  for (const item of resources(value)) USES.set(item, (USES.get(item) || 0) + 1);
}

function release(value: unknown) {
  for (const item of resources(value)) {
    const uses = USES.get(item)! - 1;

    if (uses) USES.set(item, uses);
    else {
      USES.delete(item);
      item.dispose();
    }
  }
}

function membersOf(self: Object3D) {
  return objectOf(self) as unknown as Members;
}

function copy(value: unknown) {
  return vector(value) ? (value as THREE.Vector3).clone() : value;
}

function vector(value: unknown) {
  return value instanceof THREE.Vector3 || value instanceof THREE.Euler || value instanceof THREE.Color;
}

function place(object: Members, key: string, value: unknown, live: boolean) {
  if (live) (object[key] as THREE.Vector3).copy(value as THREE.Vector3);
  else object[key] = value;
}

function write(self: Model, object: Members, key: string, value: unknown, live: boolean) {
  if (!live) {
    object[key] = value;
    return;
  }

  const v = object[key] as THREE.Vector3;

  if (!v.equals(value as THREE.Vector3)) {
    v.copy(value as THREE.Vector3);
    if ((self as unknown as Members)[key] === v) self.set(key);
  }

  throw false;
}

const PLACED = new WeakMap<Object3D, Set<Object3D>>();

function placed(self: Object3D) {
  let set = PLACED.get(self);
  if (!set) PLACED.set(self, (set = new Set()));
  return set;
}

function owner(self: Model) {
  for (let at = self.get(Model, false); at; at = at.get(Model, false))
    if (at instanceof Object3D) return at;
}

function alive(node: Object3D | null | undefined) {
  return node && !node.get(null) ? node.is : undefined;
}

/** `parent` stays out of the store, so a node held there is not adopted; an instruction on it is left to resolve. */
function placement() {
  return def<Object3D | null | undefined>(
    (key, self: Object3D, state) => {
      let value = state[key] as Object3D | null | undefined;

      delete state[key];

      return {
        get: () => (value && value.get(null) ? undefined : value),
        set(next) {
          if (next !== value) {
            value = next;
            self.set('parent');
          }

          throw false;
        }
      };
    },
    { overridden: (_key, next) => (typeof next == 'symbol' ? false : undefined) }
  );
}

function mount(self: Object3D) {
  if (BORROWS.has(self)) return () => void NODE.delete(objectOf(self));

  const object = objectOf(self);
  let at: Object3D | undefined;
  let release: (() => void) | undefined;

  function move(target: Object3D | undefined) {
    if (target === at) return;

    if (at) {
      release!();
      if (object.parent === objectOf(at)) object.removeFromParent();
      placed(at).delete(self);
      at.set('children');
    }

    at = target;
    AT.set(self, target);

    if (target) {
      objectOf(target).add(object);
      placed(target).add(self);
      target.set('children');
      release = target.set(null, resolve);
    }
  }

  function resolve() {
    const chosen = self.parent;
    move(chosen === null ? undefined : alive(chosen) || alive(owner(self)));
  }

  const stop = self.set((key) => {
    if (key === 'parent') resolve();
  });

  resolve();

  return () => {
    stop();
    move(undefined);
    TOUCHED.delete(self);
  };
}

/**
 * Check nodes reached through `_object` since the last call - one moved there instead of through
 * `parent` warns once, and goes back where `parent` puts it unless it now sits under a foreign object.
 */
function verify() {
  for (const node of TOUCHED) {
    if (BORROWS.has(node)) continue;

    const object = objectOf(node);
    const at = AT.get(node);
    const expected = at ? objectOf(at) : null;
    const actual = object.parent;

    if (actual === expected) continue;

    if (!WARNED.has(node)) {
      WARNED.add(node);
      console.warn(`${node} was moved through _object - place it with \`parent\` instead.`);
    }

    if (actual && !NODE.has(actual)) continue;

    if (expected) expected.add(object);
    else object.removeFromParent();
  }

  TOUCHED.clear();
}

Object3D.on({ ready: mount });

export { adopt, borrow, Group, hold, Mesh, node, nodeOf, Object3D, objectOf, owner, Scene, verify };
