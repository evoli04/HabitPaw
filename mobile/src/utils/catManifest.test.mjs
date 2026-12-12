import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Integrity of the generated 3D cat manifest (mobile/src/assets/catManifest.js): every file it requires exists, every
// sheet page has the pixel size the metadata promises, accessory bboxes lie inside the 512 px cat frame and the shop has
// its icons. A state's frames are spread over `pages` (4 x 4 cells each; 32 frames = 2 pages), no old one-sheet files remain.

const here = path.dirname(fileURLToPath(import.meta.url));
const manifestPath = path.resolve(here, '../assets/catManifest.js');
const assetsRoot = path.resolve(here, '../../assets/cat3d');
const shopItemsPath = path.resolve(here, '../constants/shopItems.js');
const STATES = ['neutral', 'sad', 'sleepy', 'happy', 'excited', 'cheer', 'peek'];
const FRAME = 512;
const FRAMES = 32;
const PAGE_CELLS = 16;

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

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

test('every file the manifest requires exists', () => {
  assert.ok(required.length > 30, `only ${required.length} requires found`);
  for (const file of required) assert.ok(existsSync(file), `missing ${file}`);
});

test('no file in mobile/assets/cat3d is unused (the old one-sheet files are gone)', () => {
  const used = new Set(required);
  const stale = filesUnder(assetsRoot).filter((file) => !used.has(file));
  assert.deepEqual(stale, [], 'files the manifest does not require');
  for (const state of STATES) assert.equal(existsSync(path.join(assetsRoot, 'sheets', `${state}.webp`)), false, `${state}.webp`);
});

test('every cat state has a poster and sheet pages that match their metadata', () => {
  for (const state of STATES) {
    const entry = manifest.states[state];
    assert.ok(entry, `state ${state} missing`);
    assert.equal(entry.sheet, undefined, `${state}: the one-sheet field is replaced by pages`);
    assert.equal(entry.frames, FRAMES, `${state}: frames`);
    assert.ok(entry.fps > 0, `${state}: fps`);
    assert.equal(entry.cols * entry.rows, PAGE_CELLS, `${state}: cells per page`);
    assert.ok(Array.isArray(entry.pages), `${state}: pages`);
    assert.equal(entry.pages.length, Math.ceil(entry.frames / (entry.cols * entry.rows)), `${state}: page count`);
    assert.ok(entry.frames <= entry.cols * entry.rows * entry.pages.length, `${state}: frames do not fit the pages`);
    assert.ok(entry.posterFrame >= 0 && entry.posterFrame < entry.frames, `${state}: posterFrame`);
    assert.deepEqual(webpSize(entry.poster), { w: entry.cell, h: entry.cell }, `${state} poster size`);
    entry.pages.forEach((page, i) => {
      assert.deepEqual(
        webpSize(page),
        { w: entry.cols * entry.cell, h: entry.rows * entry.cell },
        `${state} page ${i} size`,
      );
    });
    assert.ok(entry.cols * entry.cell <= 2048 && entry.rows * entry.cell <= 2048, `${state}: 2048 px texture budget`);
  }
});

test('frame rates and loop modes: 32 frames at 20 fps (excited and cheer 24), only cheer plays once', () => {
  for (const state of STATES) {
    const { fps, loop, frames } = manifest.states[state];
    assert.equal(fps, state === 'excited' || state === 'cheer' ? 24 : 20, `${state} fps`);
    assert.equal(loop, state !== 'cheer', `${state} loop`);
    assert.ok(Math.abs((frames / fps) * 1000 - (fps === 20 ? 1600 : 1333)) < 2, `${state} keeps its loop length`);
  }
  assert.ok(manifest.states.cheer.posterFrame >= 8 && manifest.states.cheer.posterFrame <= 16, 'cheer poster is the peak of the jump');
});

test('accessory layers: files exist, bbox lies inside the cat frame, every page = cols x rows cells of the bbox size', () => {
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
      assert.equal(layer.sheet, undefined, `${id}/${state}: the one-sheet field is replaced by pages`);
      assert.equal(layer.frames, manifest.states[state].frames, `${id}/${state}: frame count must match the cat state`);
      assert.equal(layer.cols * layer.rows, manifest.states[state].cols * manifest.states[state].rows, `${id}/${state}: page grid`);
      assert.equal(layer.pages.length, manifest.states[state].pages.length, `${id}/${state}: page count must match the cat state`);
      assert.ok(layer.frames <= layer.cols * layer.rows * layer.pages.length, `${id}/${state}: frames do not fit the pages`);
      assert.ok(layer.posterFrame >= 0 && layer.posterFrame < layer.frames, `${id}/${state}: posterFrame`);
      assert.equal(layer.posterFrame, manifest.states[state].posterFrame, `${id}/${state}: poster pose must match the cat poster`);
      layer.pages.forEach((page, i) => {
        assert.deepEqual(webpSize(page), { w: layer.cols * w, h: layer.rows * h }, `${id}/${state} page ${i} size`);
      });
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
