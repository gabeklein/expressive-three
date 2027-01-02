import { describe, expect, it } from 'vitest';

import * as api from './index';

describe('public surface', () => {
  it('will export scene entries alongside re-exported mvc', () => {
    expect(Object.keys(api).sort()).toEqual([
      'AmbientLight',
      'Asset',
      'Context',
      'DirectionalLight',
      'Frame',
      'Group',
      'HemisphereLight',
      'Instance',
      'InstancedMesh',
      'Light',
      'Mesh',
      'Model',
      'Object3D',
      'OrthographicCamera',
      'Part',
      'PerspectiveCamera',
      'PointLight',
      'Pointer',
      'Scene',
      'SpotLight',
      'Viewport',
      'def',
      'default',
      'get',
      'has',
      'loop',
      'map',
      'orbit',
      'pointer',
      'ref',
      'set',
      'texture'
    ]);
  });
});
