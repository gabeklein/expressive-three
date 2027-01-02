import * as THREE from 'three';

import { Mesh, node, objectOf } from './object';

const EVERYWHERE = new THREE.Sphere(new THREE.Vector3(), Infinity);
const COPY = new THREE.Mesh();

class Slot extends THREE.Object3D {
  color = new THREE.Color(0xffffff);

  raycast(raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
    const { parent } = this;

    if (!(parent instanceof Batch)) return;

    const from = hits.length;

    COPY.geometry = parent.geometry;
    COPY.material = parent.material;
    COPY.matrixWorld = this.matrixWorld;
    COPY.raycast(raycaster, hits);

    for (const hit of hits.slice(from)) hit.object = this;
  }
}

class Batch extends THREE.InstancedMesh {
  boundingSphere = EVERYWHERE;

  constructor() {
    super(undefined, undefined, 0);
    this.reserve(16);
  }

  reserve(size: number) {
    this.dispose();
    this.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(size * 16), 16);
    this.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(size * 3), 3);
  }

  updateMatrixWorld(force?: boolean) {
    super.updateMatrixWorld(force);

    const slots = this.children.filter((child): child is Slot => child instanceof Slot && child.visible);

    if (slots.length > this.instanceMatrix.count) this.reserve(slots.length * 2);

    const { instanceMatrix, instanceColor } = this;

    slots.forEach((slot, index) => {
      slot.matrix.toArray(instanceMatrix.array, index * 16);
      slot.color.toArray(instanceColor!.array, index * 3);
    });

    this.count = slots.length;
    instanceMatrix.needsUpdate = instanceColor!.needsUpdate = true;
  }

  raycast() {}
}

/**
 * One `geometry` and `material` drawn in a single call for every `Instance` placed directly under it -
 * for many alike. Never culled: it draws while any part of the scene does.
 */
class InstancedMesh extends node(Batch, [], Mesh) {}

/** One copy of the `InstancedMesh` it is placed under - `color` multiplies the material's. Draws nothing elsewhere. */
class Instance extends node(Slot, ['color']) {}

InstancedMesh.on({ ready: (self) => () => (objectOf(self) as Batch).dispose() });

export { Instance, InstancedMesh };
