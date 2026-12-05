import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, mkdir, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO } from '@gltf-transform/core';

const io = new NodeIO();
const root = await mkdtemp(path.join(tmpdir(),'moucheron-assets-'));
const bin = fileURLToPath(new URL('./cli.mjs',import.meta.url));
const run = (...args) => spawnSync(process.execPath,[bin,...args],{encoding:'utf8'});
const original=path.join(root,'original.glb'),result=path.join(root,'optimized.glb');
try {
  const document = new Document();
  const buffer = document.createBuffer('fixture');
  const scene = document.createScene('fixture');
  const texture = document.createTexture('Atlas').setMimeType('image/png').setImage(Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64'
  ));
  const material = document.createMaterial('paint').setBaseColorTexture(texture);
  const rows = 12, vertices=[], uv=[], indices=[];
  for(let y=0;y<=rows;y++)for(let x=0;x<=rows;x++){
    vertices.push(x/rows,y/rows,0);
    uv.push(x/rows,y/rows);
  }
  for(let y=0;y<rows;y++)for(let x=0;x<rows;x++){
    const corner=y*(rows+1)+x; indices.push(corner,corner+1,corner+rows+1,corner+1,corner+rows+2,corner+rows+1);
  }
  const body = document.createMesh('fuselage').addPrimitive(document.createPrimitive()
    .setMaterial(material)
    .setAttribute('POSITION',document.createAccessor().setBuffer(buffer).setType('VEC3').setArray(new Float32Array(vertices)))
    .setAttribute('TEXCOORD_0',document.createAccessor().setBuffer(buffer).setType('VEC2').setArray(new Float32Array(uv)))
    .setIndices(document.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(new Uint16Array(indices))));
  const turret = document.createMesh('turret').addPrimitive(document.createPrimitive()
    .setMaterial(material)
    .setAttribute('POSITION',document.createAccessor().setBuffer(buffer).setType('VEC3').setArray(new Float32Array([0,0,1,1,0,1,0,1,1])))
    .setAttribute('TEXCOORD_0',document.createAccessor().setBuffer(buffer).setType('VEC2').setArray(new Float32Array([0,0,1,0,0,1])))
    .setIndices(document.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(new Uint16Array([0,1,2]))));
  scene.addChild(document.createNode('body').setMesh(body));
  scene.addChild(document.createNode('turret mount').setMesh(turret));
  await io.write(original,document);
  // A Meshy-style single-mesh asset may be reduced only with protected zones.
  const mono=new Document(), bufferMono=mono.createBuffer('buffer');
  const texMono=mono.createTexture('Atlas').setMimeType('image/png').setImage(Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64'));
  const matMono=mono.createMaterial('paint').setBaseColorTexture(texMono);
  const meshMono=mono.createMesh('body').addPrimitive(mono.createPrimitive().setMaterial(matMono)
    .setAttribute('POSITION',mono.createAccessor().setBuffer(bufferMono).setType('VEC3').setArray(new Float32Array(vertices)))
    .setAttribute('TEXCOORD_0',mono.createAccessor().setBuffer(bufferMono).setType('VEC2').setArray(new Float32Array(uv)))
    .setIndices(mono.createAccessor().setBuffer(bufferMono).setType('SCALAR').setArray(new Uint16Array(indices))));
  mono.createScene('test').addChild(mono.createNode('main').setMesh(meshMono));
  const monoInput=path.join(root,'single.glb'),monoOut=path.join(root,'single-opt.glb');
  const boxes=path.join(root,'boxes.json');
  await io.write(monoInput,mono);
  await writeFile(boxes, JSON.stringify({regions:[{name:'critical corner',mesh:'body',min:[0,0,-0.1],max:[0.24,0.24,0.1]}]}));
  assert.equal(run('optimize',monoInput,monoOut).status,1,'monobloc is blocked without boxes');
  const guarded=run('optimize',monoInput,monoOut,'--regions',boxes,'--ratio','0.25','--error','1');
  assert.equal(guarded.status,0,guarded.stderr);
  assert.equal(run('validate',monoInput,monoOut,'--regions',boxes).status,0,'critical region intact');
  const monoReport=JSON.parse(await readFile(monoOut+'.report.json','utf8'));
  assert.ok(monoReport.modifiedMeshes[0].lockedTriangles>0,'critical faces kept');
  assert.ok(monoReport.after.triangles<monoReport.before.triangles,'reduction outside critical region');
  const optimized=run('optimize',original,result,'--ratio','0.25','--error','1');
  assert.equal(optimized.status,0,optimized.stderr);
  const validated=run('validate',original,result);
  assert.equal(validated.status,0,validated.stderr);
  const report=JSON.parse(await readFile(result+'.report.json','utf8'));
  assert.ok(report.after.triangles < report.before.triangles, 'body triangles reduced');
  assert.equal(report.preservedMeshes[0], 'turret');
  assert.equal(report.validation.sourceTriangles, report.before.triangles);
  assert.equal(run('optimize',original,result).status,1, 'no accidental overwrite');
  assert.equal(run('optimize',original,original).status,1, 'input is immutable');
  const bad=path.join(root,'broken.glb');
  await writeFile(bad,Buffer.from('not glb'));
  assert.equal(run('inspect',bad).status,1,'reject invalid GLB');
  const exportIndex = process.argv.indexOf('--export-fixture');
  if (exportIndex >= 0) {
    const destination = process.argv[exportIndex + 1];
    if (!destination || destination.startsWith('--')) throw Error('Missing fixture output path');
    await mkdir(path.dirname(destination), { recursive: true });
    await copyFile(original, destination);
  }
  console.log('PASS: GLB UV/atlas, named turret, monobloc protected zones, reduced triangles and immutability');
} finally { await rm(root,{recursive:true,force:true}); }
