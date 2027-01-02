import { Asset, get, Part, pointer, set } from '@expressive/three';
import { Color, MeshStandardMaterial } from 'three';

export interface Finish {
  name: string;
  price: number;
  color: string;
  material: MeshStandardMaterial;
}

const finish = (name: string, price: number, color: string, roughness: number): Finish => ({
  name,
  price,
  color,
  material: new MeshStandardMaterial({ color: new Color(color), roughness })
});

const FABRICS = [
  finish('Linen', 0, '#d9d2c3', 0.95),
  finish('Rust', 40, '#b4472a', 0.95),
  finish('Ink', 40, '#27405e', 0.95),
  finish('Leather', 90, '#5b3420', 0.45)
];

const WOODS = [finish('Oak', 0, '#b58a58', 0.6), finish('Walnut', 60, '#4d3222', 0.5)];

export const MODELS = [
  { name: 'Chair', price: 480, url: '/models/chair.glb' },
  { name: 'Sofa', price: 1150, url: '/models/sofa.glb' }
];

export class Piece extends Part {
  furniture = get(Furniture);

  finishes = FABRICS;
  finish = FABRICS[0];
  material = set((self: Piece) => self.finish.material);

  castShadow = true;
  receiveShadow = true;

  focus = pointer(() => {
    this.furniture.chosen = this.name;
  });
}

export class Furniture extends Asset {
  model = MODELS[0];
  url = set((self: Furniture) => self.model.url);

  seat = new Piece({ name: 'Seat' });
  back = new Piece({ name: 'Back' });
  arms = new Piece({ name: 'Arms' });
  legs = new Piece({ name: 'Legs', finishes: WOODS, finish: WOODS[0] });

  chosen = 'Seat';

  get pieces() {
    return [this.seat, this.back, this.arms, this.legs];
  }

  get piece() {
    return this.pieces.find((piece) => piece.name == this.chosen)!;
  }
}
