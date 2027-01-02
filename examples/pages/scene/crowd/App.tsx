import {
  DirectionalLight,
  Frame,
  get,
  has,
  HemisphereLight,
  Instance,
  InstancedMesh,
  PerspectiveCamera,
  pointer,
  Scene,
  Viewport
} from '@expressive/three';
import { BoxGeometry, Color, MeshLambertMaterial, Vector3 } from 'three';

const ROW = 40;
const STEP = 250;

export default () => (
  <div className="container">
    <h1>Crowd</h1>
    <p>
      An <code>InstancedMesh</code> draws one geometry and material for every <code>Instance</code> under
      it, in a single draw call however many there are. Each instance is still a node - with its own
      transforms, <code>color</code>, fields and handlers - so the crowd sways by mutating positions in
      place, and selecting a block paints that one red.
    </p>
    <Swaying />
  </div>
);

class Block extends Instance {
  painted = false;
  color = new Color('lime');

  focus = pointer(() => {
    this.painted = !this.painted;
    this.color = new Color(this.painted ? 'red' : 'lime');
  });
}

class Crowd extends InstancedMesh {
  frame = get(Frame);

  geometry = new BoxGeometry(0.8, 0.8, 0.8);
  material = new MeshLambertMaterial();
  blocks = has(Block);

  grow() {
    for (let i = 0; i < STEP; i++) {
      const at = this.blocks.size;

      this.blocks.add({ position: new Vector3((at % ROW) - ROW / 2 + 0.5, 0, -Math.floor(at / ROW)) });
    }
  }

  protected new() {
    this.grow();

    this.frame.each((_, elapsed) => {
      for (const { position } of this.blocks)
        position.y = Math.sin(elapsed * 2 + position.x * 0.3 + position.z * 0.3) * 0.3;
    });
  }
}

class Field extends Scene {
  crowd = new Crowd();
  sky = new HemisphereLight({ intensity: 2 });
  sun = new DirectionalLight({ intensity: 2, position: new Vector3(3, 6, 4) });
}

class Eye extends PerspectiveCamera {
  position = new Vector3(0, 14, 8);

  protected new() {
    this.lookAt(0, 0, -6);
  }
}

class Swaying extends Viewport {
  scene = new Field();
  camera = new Eye();

  calls = 0;

  protected draw() {
    super.draw();
    this.calls = this._renderer!.info.render.calls;
  }

  render() {
    const { crowd } = this.scene;

    return (
      <>
        {super.render({ className: 'stage' })}
        <div className="controls">
          <button onClick={() => crowd.grow()}>Add {STEP}</button>
          <span className="blocks">{crowd.blocks.size} blocks</span>
          <span className="calls">{this.calls} draw call</span>
        </div>
      </>
    );
  }
}
