import * as THREE from 'three';
import {
  Asset,
  DirectionalLight,
  Instance,
  InstancedMesh,
  Mesh,
  OrthographicCamera,
  Part,
  PerspectiveCamera,
  Scene,
  Viewport
} from '../../src/index';

const lines: string[] = [];

function check(name: string, pass: boolean, detail: string) {
  lines.push(`${pass ? 'PASS' : 'FAIL'} ${name} - ${detail}`);
}

class Box extends Mesh {
  geometry = new THREE.BoxGeometry(2, 2, 2);
  material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
}

class Arena extends Scene {
  box = new Box();
}

class Eye extends PerspectiveCamera {
  position = new THREE.Vector3(0, 0, 5);
}

type Pixel = [number, number, number];

const red = (p: Pixel) => p[0] > 200 && p[1] < 40 && p[2] < 40;
const dark = (p: Pixel) => p[0] < 40 && p[1] < 40 && p[2] < 40;

abstract class Reader extends Viewport {
  protected schedule(step: (time: number) => void) {
    setTimeout(() => step(performance.now()));
  }

  _frames: { center: Pixel; corner: Pixel }[] = [];
  _steps: (() => void)[] = [];
  _done!: () => void;

  protected draw() {
    super.draw();

    const gl = (this._renderer as unknown as THREE.WebGLRenderer).getContext();
    const read = (x: number, y: number): Pixel => {
      const pixel = new Uint8Array(4);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [pixel[0], pixel[1], pixel[2]];
    };

    this._frames.push({ center: read(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1), corner: read(1, 1) });

    const next = this._steps.shift();
    if (next) next();
    else this._done();
  }
}

class Probe extends Reader {
  scene = new Arena();
  camera = new Eye();
}

const element = document.createElement('canvas');
element.style.cssText = 'width: 64px; height: 64px; display: block';
document.body.append(element);

const probe = Probe.new();
const { box } = probe.scene;
const boxGeometry = box.geometry;

probe._steps.push(
  () => (box.position = new THREE.Vector3(10, 0, 0)),
  () => (box.position.x = 0),
  () => (box.parent = null),
  () => (box.parent = undefined),
  () => (box.geometry = new THREE.SphereGeometry(0.01)),
  () => (box.geometry = boxGeometry)
);

await new Promise<void>((resolve) => {
  probe._done = resolve;
  probe.attach(element);
});

probe.set(null);

const [first, moved, mutated, unplaced, restored, swapped, reused] = probe._frames;
const show = (p: Pixel) => `rgb(${p.join(', ')})`;

check('draws the scene through its camera', red(first.center), `center ${show(first.center)}`);
check('clears around it', dark(first.corner), `corner ${show(first.corner)}`);
check('assignment moves the box', dark(moved.center), `center ${show(moved.center)}`);
check('in-place mutation still draws', red(mutated.center), `center ${show(mutated.center)}`);
check('parent = null stops drawing it', dark(unplaced.center), `center ${show(unplaced.center)}`);
check('unset parent draws it under its owner again', red(restored.center), `center ${show(restored.center)}`);
check('a replaced geometry is gone', dark(swapped.center), `center ${show(swapped.center)}`);
check('a disposed geometry assigned again draws again', red(reused.center), `center ${show(reused.center)}`);

class Lit extends Box {
  material = new THREE.MeshStandardMaterial({ color: 0xffffff });
}

class Sun extends DirectionalLight {
  position = new THREE.Vector3(0, 0, 5);
  intensity = 3;
}

class Lighting extends Scene {
  box = new Lit();
  sun = new Sun();
}

class Flat extends OrthographicCamera {
  position = new THREE.Vector3(0, 0, 5);
  top = 2;
  bottom = -2;
}

class LitProbe extends Reader {
  scene = new Lighting();
  camera = new Flat();
}

const second = document.createElement('canvas');
second.style.cssText = 'width: 128px; height: 64px; display: block';
document.body.append(second);

const lit = LitProbe.new();
const { sun } = lit.scene;

lit._steps.push(
  () => (sun.intensity = 0),
  () => (sun.color = new THREE.Color(0x0000ff)),
  () => (sun.intensity = 3)
);

await new Promise<void>((resolve) => {
  lit._done = resolve;
  lit.attach(second);
});

lit.set(null);

class Crowd extends InstancedMesh {
  geometry = new THREE.BoxGeometry(2, 2, 2);
  material = new THREE.MeshBasicMaterial();
  one = new Instance({ color: new THREE.Color(0xff0000) });
}

class Crowded extends Scene {
  crowd = new Crowd();
}

class CrowdProbe extends Reader {
  scene = new Crowded();
  camera = new Eye();
}

const third = document.createElement('canvas');
third.style.cssText = element.style.cssText;
document.body.append(third);

const many = CrowdProbe.new();
const { crowd } = many.scene;
const extra: Instance[] = [];

many._steps.push(
  () => (crowd.one.position.x = 10),
  () => {
    for (let i = 0; i < 40; i++)
      extra.push(Instance.new({ parent: crowd, color: new THREE.Color(0xff0000), position: new THREE.Vector3(i - 39, 0, 0) }));
  },
  () => extra.forEach((each) => (each.visible = false))
);

await new Promise<void>((resolve) => {
  many._done = resolve;
  many.attach(third);
});

many.set(null);

const [alone, aside, grown, hidden] = many._frames;

check('an instance draws in its color', red(alone.center), `center ${show(alone.center)}`);
check('an instance moved in place is gone', dark(aside.center), `center ${show(aside.center)}`);
check('instances past the first buffers draw', red(grown.center), `center ${show(grown.center)}`);
check('hidden instances do not draw', dark(hidden.center), `center ${show(hidden.center)}`);

const stock = new THREE.MeshBasicMaterial({ color: 0x0000ff });

class Crate extends Asset {
  url = 'small';
  side = new Part({ name: 'Side' });

  protected async load(url: string) {
    const scene = new THREE.Group();
    const side = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), stock);

    side.name = 'Side';
    side.position.x = url == 'away' ? 10 : 0;
    scene.add(side);

    return { scene, animations: [] } as unknown as Awaited<ReturnType<Asset['load']>>;
  }
}

class Store extends Scene {
  crate = new Crate();
}

class PartProbe extends Reader {
  scene = new Store();
  camera = new Eye();
}

const fourth = element.cloneNode() as HTMLCanvasElement;
document.body.append(fourth);

const parted = PartProbe.new();
const { crate } = parted.scene;
const turn = () => new Promise((resolve) => setTimeout(resolve, 50));

await turn();

parted._steps.push(
  () => (crate.side.material = new THREE.MeshBasicMaterial({ color: 0xff0000 })),
  () => (crate.side.visible = false)
);

const run = () =>
  new Promise<void>((resolve) => {
    parted._done = resolve;
  });

parted.attach(fourth);
await run();

const [asFiled, refinished, removed] = parted._frames;

crate.side.visible = true;
crate.url = 'away';
await turn();
await run();

const away = parted._frames.at(-1)!;

crate.url = 'small';
await turn();
await run();

const back = parted._frames.at(-1)!;

parted.set(null);

const filed = (p: Pixel) => p[2] > 200 && p[0] < 40;

check('a part draws as its file has it', filed(asFiled.center), `center ${show(asFiled.center)}`);
check('a material set on a part draws', red(refinished.center), `center ${show(refinished.center)}`);
check('a hidden part does not draw', dark(removed.center), `center ${show(removed.center)}`);
check('a part moves where swapped content puts it', dark(away.center), `center ${show(away.center)}`);
check('a part keeps its material across swaps', red(back.center), `center ${show(back.center)}`);

const [shone, dimmed, , blue] = lit._frames;
const blueish = (p: Pixel) => p[2] > 120 && p[0] < 40 && p[1] < 40;
const flat = lit.camera;

check('a directional light shows a lit material', !dark(shone.center), `center ${show(shone.center)}`);
check('intensity 0 leaves it unlit', dark(dimmed.center), `center ${show(dimmed.center)}`);
check('an assigned light color tints it', blueish(blue.center), `center ${show(blue.center)}`);
check('an orthographic camera fits a 2:1 canvas', flat.left === -4 && flat.right === 4, `left ${flat.left}, right ${flat.right}`);

const pre = document.createElement('pre');
pre.id = 'out';
pre.textContent = lines.join('\n');
document.body.append(pre);
