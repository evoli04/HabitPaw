import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Integrity of the generated 3D cat manifest (mobile/src/assets/catManifest.js): every file it requires exists, sheets
// have the pixel size the metadata promises, accessory bboxes lie inside the 512 px cat frame and the shop has its icons.

const here = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.resolve(here, '../assets/catManifest.js');
const shopItemsPath = path.resolve(here, '../constants/shopItems.js');
const STATES = ['neutral', 'sad', 'sleepy', 'happy', 'excited', 'cheer', 'peek'];
const FRAME = 512;

/** Evaluates the generated module with a `require` that checks the file exists and returns its absolute path. */
function loadManifest() {
  const source = readFileSync(manifestPath, 'utf8')
    .replace('export const catManifest =', 'const catManifest =')
    .replace('export default catManifest;', '');
  const required = [];
  const requireStub = (relative) => {
    const file = path.resolve(path.dirname(manifestPath), relative);
    required.push(file);
    return file;
  };
  const manifest = new Function('require', `${source}\nreturn catManifest;`)(requireStub);
  return { manifest, required };
}

/** Pixel size of a WebP file from its header (VP8X, VP8 and VP8L). */
function webpSize(file) {
  const b = readFileSync(file);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF', `${file} is not a RIFF file`);
  assert.equal(b.toString('ascii', 8, 12), 'WEBP', `${file} is not a WebP file`);
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  throw new Error(`${file}: unknown WebP chunk ${kind}`);
}

const { manifest, required } = loadManifest();

test('every file the manifest requires exists', () => {
  assert.ok(required.length > 30, `only ${required.length} requires found`);
  for (const file of required) assert.ok(existsSync(file), `missing ${file}`);
});

test('every cat state has a poster and a sheet that match their metadata', () => {
  for (const state of STATES) {
    const entry = manifest.states[state];
    assert.ok(entry, `state ${state} missing`);
    assert.ok(entry.frames <= entry.cols * entry.rows, `${state}: frames do not fit the grid`);
    assert.ok(entry.fps > 0, `${state}: fps`);
    assert.ok(entry.posterFrame >= 0 && entry.posterFrame < entry.frames, `${state}: posterFrame`);
    assert.deepEqual(webpSize(entry.poster), { w: entry.cell, h: entry.cell }, `${state} poster size`);
    assert.deepEqual(
      webpSize(entry.sheet),
      { w: entry.cols * entry.cell, h: entry.rows * entry.cell },
      `${state} sheet size`,
    );
    assert.ok(entry.cols * entry.cell <= 2048 && entry.rows * entry.cell <= 2048, `${state}: 2048 px texture budget`);
  }
});

test('accessory layers: files exist, bbox lies inside the cat frame, sheet = cols x rows cells of the bbox size', () => {
  const ids = Object.keys(manifest.accessories);
  assert.deepEqual(ids.sort(), ['bow', 'gold_necklace', 'medal', 'party_hat']);
  let layers = 0;
  for (const id of ids) {
    for (const state of Object.keys(manifest.accessories[id])) {
      assert.ok(STATES.includes(state), `${id}: unknown state ${state}`);
    }
    for (const state of STATES) {
      const layer = manifest.accessories[id][state];
      assert.notEqual(layer, undefined, `${id}/${state} must be a layer or an explicit null`);
      if (layer === null) continue;
      layers += 1;
      const [x, y, w, h] = layer.bbox;
      assert.ok(w > 0 && h > 0, `${id}/${state}: empty bbox`);
      assert.ok(x >= 0 && y >= 0 && x + w <= FRAME && y + h <= FRAME, `${id}/${state}: bbox ${layer.bbox} leaves the ${FRAME} px frame`);
      assert.ok(layer.frames <= layer.cols * layer.rows, `${id}/${state}: frames do not fit the grid`);
      assert.equal(layer.frames, manifest.states[state].frames, `${id}/${state}: frame count must match the cat state`);
      assert.ok(layer.posterFrame >= 0 && layer.posterFrame < layer.frames, `${id}/${state}: posterFrame`);
      assert.equal(layer.posterFrame, manifest.states[state].posterFrame, `${id}/${state}: poster pose must match the cat poster`);
      assert.deepEqual(webpSize(layer.sheet), { w: layer.cols * w, h: layer.rows * h }, `${id}/${state} sheet size`);
      assert.deepEqual(webpSize(layer.poster), { w, h }, `${id}/${state} poster size`);
    }
  }
  assert.ok(layers >= 20, `only ${layers} accessory layers`);
});

test('the hat keeps a layer in peek and the cheer hat stays inside the frame', () => {
  assert.notEqual(manifest.accessories.party_hat.peek, null);
  const [, y] = manifest.accessories.party_hat.cheer.bbox;
  assert.ok(y >= 1, 'the hat tip must not touch the top edge of the frame');
});

test('every shop item has a 256 px 3D icon', () => {
  const ids = [...readFileSync(shopItemsPath, 'utf8').matchAll(/^\s+id: '([a-z_]+)'/gm)].map((m) => m[1]);
  assert.deepEqual([...ids].sort(), ['bow', 'gold_necklace', 'medal', 'party_hat']);
  for (const id of ids) {
    assert.ok(manifest.icons[id], `icon for ${id}`);
    assert.deepEqual(webpSize(manifest.icons[id]), { w: 256, h: 256 }, `${id} icon size`);
  }
});
