// the shaders go into the build without their comments (vite.config.js, bareShader): they must still be the same program
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bareShader } from '../../vite.config.js';

test('a shader without its comments keeps its code and its preprocessor lines', () => {
  assert.equal(bareShader('x = a - -b;'), 'x=a - -b;');
  const src = '// the sky\n#ifdef DIR_PASS\nuniform float a; // how much\n/* a\n block */ float b(){ return a*2.; }\n#endif\n';
  assert.equal(bareShader(src), '#ifdef DIR_PASS\nuniform float a;\nfloat b(){return a*2.;}\n#endif');
});
