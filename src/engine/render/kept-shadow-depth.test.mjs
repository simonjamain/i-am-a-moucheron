// A batch's shadow programs survive its changes of colour program (office lights, sky lights),
// and Babylon's leftover light flags do not name a second program for the same lights.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { testScene } from '../../../scripts/test-scene.mjs';
import { keptShadowDepth } from './kept-shadow-depth.ts';
import { clearUnusedLightDefines } from './light-defines.ts';

test('a shadow program is found again when the material returns to its colour program', () => {
  const wrapper = keptShadowDepth(new PBRMaterial('batch', testScene), testScene);
  // This Babylon's wrapper has the private parts the keeping relies on.
  assert.ok(Object.hasOwn(wrapper, '_makeEffect'));
  assert.ok(Object.hasOwn(wrapper, '_deleteDepthWrapperEffect'));
  let released = 0;
  const subMesh = {},
    sun = {},
    // Colour programs still compiling: Babylon's own making stops there, the keeping does not.
    office = { isReady: () => false },
    sky = { isReady: () => false },
    shadow = { mainDrawWrapper: { effect: { dispose: () => released++ } } };
  // What Babylon does when the sub-mesh takes a colour program, then draws its shadow.
  const takes = (colour) => {
    wrapper._subMeshToEffect.set(subMesh, [colour, 0]);
    wrapper._deleteDepthWrapperEffect(subMesh);
    wrapper._makeEffect(subMesh, [], sun, 0);
  };
  takes(office);
  wrapper._subMeshToDepthWrapper.set(subMesh, sun, shadow);
  takes(sky);
  assert.equal(released, 0);
  assert.equal(wrapper._subMeshToDepthWrapper.get(subMesh, sun), undefined);
  takes(office);
  assert.equal(wrapper._subMeshToDepthWrapper.get(subMesh, sun), shadow);
  wrapper.dispose();
  assert.equal(released, 1);
});

test('the falloff flags of lights a mesh lost are turned off', () => {
  const defines = {
    LIGHTCOUNT: 2,
    MAXLIGHTCOUNT: 4,
    LIGHT_FALLOFF_GLTF1: true,
    LIGHT_FALLOFF_GLTF3: true,
    LIGHT_FALLOFF_STANDARD2: true,
  };
  clearUnusedLightDefines(defines);
  assert.deepEqual(defines, {
    LIGHTCOUNT: 2,
    MAXLIGHTCOUNT: 4,
    LIGHT_FALLOFF_GLTF1: true,
    LIGHT_FALLOFF_GLTF3: false,
    LIGHT_FALLOFF_STANDARD2: false,
  });
});
