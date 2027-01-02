import { DirectionalLight, HemisphereLight, Mesh, orbit, PerspectiveCamera, Scene, Viewport } from '@expressive/three';
import { CircleGeometry, Color, Euler, MeshStandardMaterial, Vector3 } from 'three';

import { Furniture, MODELS } from './Furniture';

export default () => (
  <div className="container">
    <h1>Configurator</h1>
    <p>
      A product page. <code>Furniture</code> is an <code>Asset</code>, and each <code>Part</code> it owns is a named
      object in the loaded file - a node with its own fields, <code>material</code> and <code>pointer()</code>. Click a
      piece to choose it, then pick a finish; drag to look around.
    </p>
    <p>
      What is set on a part stays when the file changes: switch between chair and sofa and every finish carries over. The
      price is read from the same fields the scene draws, and the camera settles on the chosen piece by easing its{' '}
      <code>orbit()</code> target in <code>frame.each</code>.
    </p>
    <Showroom />
  </div>
);

class Floor extends Mesh {
  geometry = new CircleGeometry(4, 64);
  material = new MeshStandardMaterial({ color: new Color('#8b8f99'), roughness: 1 });
  rotation = new Euler(-Math.PI / 2, 0, 0);
  receiveShadow = true;
}

class Sun extends DirectionalLight {
  intensity = 2.5;
  position = new Vector3(2, 4, 3);
  castShadow = true;

  protected new() {
    this.shadow.mapSize.set(1024, 1024);
    this.shadow.normalBias = 0.03;
  }
}

class Room extends Scene {
  background = new Color('#1c1f27');
  furniture = new Furniture();
  floor = new Floor();
  sky = new HemisphereLight({ intensity: 1.5 });
  sun = new Sun();
}

class Eye extends PerspectiveCamera {
  position = new Vector3(1.8, 1.7, 3.2);
  fov = 40;
}

class Showroom extends Viewport {
  scene = new Room();
  camera = new Eye();
  shadows = true;

  controls = orbit({
    enableDamping: true,
    enablePan: false,
    target: new Vector3(0, 0.6, 0),
    maxPolarAngle: Math.PI / 2 - 0.05,
    minDistance: 2,
    maxDistance: 6
  });

  protected new() {
    const { furniture } = this.scene;

    this.frame.each((delta) => {
      this.controls?.target.lerp(furniture.piece.position, 1 - Math.exp(-5 * delta));
    });
  }

  render() {
    const { furniture } = this.scene;
    const { model, pieces, piece: chosen } = furniture;
    const price = pieces.reduce((sum, piece) => sum + (piece.visible ? piece.finish.price : 0), model.price);

    return (
      <>
        {super.render({ className: 'stage' })}
        <div className="controls">
          {MODELS.map((each) => (
            <button key={each.name} aria-pressed={each == model} onClick={() => (furniture.model = each)}>
              {each.name}
            </button>
          ))}
          <button onClick={() => (furniture.arms.visible = !furniture.arms.visible)}>
            {furniture.arms.visible ? 'Remove arms' : 'Add arms'}
          </button>
          <strong className="price">${price}</strong>
        </div>
        <div className="controls">
          <span className="chosen">{chosen.name}</span>
          {chosen.finishes.map((finish) => (
            <button
              key={finish.name}
              aria-pressed={finish == chosen.finish}
              style={{ borderLeft: `12px solid ${finish.color}` }}
              onClick={() => (chosen.finish = finish)}>
              {finish.name}
            </button>
          ))}
        </div>
      </>
    );
  }
}
