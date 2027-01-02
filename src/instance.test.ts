import { describe, expect, it, vi } from 'vitest';
import { has } from '@expressive/mvc';
import * as THREE from 'three';

import { PerspectiveCamera } from './camera';
import { Instance, InstancedMesh } from './instance';
import { Group, objectOf, Scene } from './object';
import { cast, Pointer, pointer, track } from './pointer';

class Mob extends Instance {}

class Crowd extends InstancedMesh {
  geometry = new THREE.BoxGeometry();
  material = new THREE.MeshBasicMaterial();
  mobs = has(Mob);
}

class Arena extends Scene {
  crowd = new Crowd();
}

function update(crowd: InstancedMesh) {
  const object = objectOf(crowd) as THREE.InstancedMesh;

  object.updateMatrixWorld();

  return object;
}

function at(object: THREE.InstancedMesh, index: number) {
  const matrix = new THREE.Matrix4();

  object.getMatrixAt(index, matrix);

  return new THREE.Vector3().setFromMatrixPosition(matrix).toArray();
}

describe('InstancedMesh', () => {
  it('will draw each instance where it is, including moves in place', () => {
    const { crowd } = Arena.new();
    const mob = crowd.mobs.add({ position: new THREE.Vector3(1, 0, 0) });

    crowd.mobs.add({ position: new THREE.Vector3(2, 0, 0) });

    const object = update(crowd);

    expect(object.count).toBe(2);
    expect(at(object, 0)).toEqual([1, 0, 0]);
    expect(at(object, 1)).toEqual([2, 0, 0]);

    mob.position.y = 5;
    update(crowd);

    expect(at(object, 0)).toEqual([1, 5, 0]);
  });

  it('will leave out instances hidden, destroyed or placed elsewhere', () => {
    const { crowd } = Arena.new();
    const [hidden, gone, away] = [1, 2, 3, 4].map((x) => crowd.mobs.add({ position: new THREE.Vector3(x, 0, 0) }));

    hidden.visible = false;
    gone.set(null);
    away.parent = null;

    const object = update(crowd);

    expect(object.count).toBe(1);
    expect(at(object, 0)).toEqual([4, 0, 0]);
  });

  it('will not count other nodes placed under it', () => {
    class Mixed extends Crowd {
      group = new Group();
    }

    expect(update(Mixed.new()).count).toBe(0);
  });

  it('will grow past its first buffers, releasing them', () => {
    const { crowd } = Arena.new();
    const object = update(crowd);
    const { instanceMatrix } = object;
    const disposed = vi.fn();

    object.addEventListener('dispose', disposed);

    for (let x = 0; x < 20; x++) crowd.mobs.add({ position: new THREE.Vector3(x, 0, 0) });

    update(crowd);

    expect(disposed).toHaveBeenCalledTimes(1);
    expect(object.instanceMatrix).not.toBe(instanceMatrix);
    expect(object.count).toBe(20);
    expect(at(object, 19)).toEqual([19, 0, 0]);

    update(crowd);

    expect(disposed).toHaveBeenCalledTimes(1);
  });

  it('will color each instance, white unless given', () => {
    const { crowd } = Arena.new();
    const color = new THREE.Color();

    crowd.mobs.add({ color: new THREE.Color('red') });
    crowd.mobs.add();

    const object = update(crowd);

    object.getColorAt(0, color);
    expect(color.getHexString()).toBe('ff0000');
    object.getColorAt(1, color);
    expect(color.getHexString()).toBe('ffffff');
  });

  it('will release its buffers when destroyed', () => {
    const { crowd } = Arena.new();
    const disposed = vi.fn();

    objectOf(crowd).addEventListener('dispose' as never, disposed);
    crowd.set(null);

    expect(disposed).toHaveBeenCalledTimes(1);
  });
});

describe('Instance', () => {
  function aim(scene: Scene) {
    const camera = PerspectiveCamera.new({ position: new THREE.Vector3(0, 0, 5) });
    const source = Pointer.new();
    const canvas = Object.assign(new EventTarget(), {
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 })
    }) as unknown as HTMLCanvasElement;
    const look = () => cast(source, objectOf(scene), objectOf(camera) as THREE.Camera);

    track(source, canvas, look);
    canvas.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: 50, clientY: 50 }));
    look();

    return source;
  }

  it('will be a pointer target of its own', () => {
    class Target extends Instance {
      focus = pointer();
    }

    class Targets extends InstancedMesh {
      geometry = new THREE.BoxGeometry();
      material = new THREE.MeshBasicMaterial();
      side = new Target({ position: new THREE.Vector3(3, 0, 0) });
      front = new Target();
    }

    class Yard extends Scene {
      targets = new Targets();
    }

    const yard = Yard.new();
    const source = aim(yard);

    expect(source.hit).toBe(yard.targets.front);
    expect(source.point!.z).toBeCloseTo(0.5);
    expect(yard.targets.side.focus).toBeUndefined();
  });

  it('will aim at the InstancedMesh where only it is a target', () => {
    class Targets extends Crowd {
      focus = pointer();
      front = new Mob();
    }

    class Yard extends Scene {
      targets = new Targets();
    }

    const yard = Yard.new();

    expect(aim(yard).hit).toBe(yard.targets);
  });

  it('will not be hit outside an InstancedMesh', () => {
    class Yard extends Scene {
      focus = pointer();
      stray = new Instance();
    }

    expect(aim(Yard.new()).hit).toBeUndefined();
  });
});
