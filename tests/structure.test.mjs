import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

const context = { console }; context.globalThis = context;
vm.runInNewContext(await readFile(new URL("../src/structure.js", import.meta.url), "utf8"), context, { filename: "structure.js" });
const api = context.PNG2ANSIStructure;
const canvas = { columns: 4, rows: 4, cell_width: 8, cell_height: 8, sample_width: 8, sample_height: 8 };
const config = c => ({ canvas: { ...canvas, ...c }, synthesis: { region_size: 2 } });
function masks(functions, c = canvas, codes = functions.map((_, i) => 32 + i)) {
  const hi = functions.map(fn => Float32Array.from({ length: c.cell_width * c.cell_height }, (_, i) => fn(i % c.cell_width, Math.floor(i / c.cell_width), c.cell_width, c.cell_height)));
  const low = functions.map(fn => Float32Array.from({ length: c.sample_width * c.sample_height }, (_, i) => fn(i % c.sample_width, Math.floor(i / c.sample_width), c.sample_width, c.sample_height)));
  return { codes, hi, low };
}
function source(fn, c = canvas) {
  const width = c.columns * c.sample_width, height = c.rows * c.sample_height;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const value = fn(x, y, width, height), rgb = Array.isArray(value) ? value : [value, value, value];
    pixels.set([...rgb, 255], (y * width + x) * 4);
  }
  return { width, height, pixels };
}
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} differs from ${b}`);
const plain = value => JSON.parse(JSON.stringify(value));

// The byte names are intentionally unrelated to shapes: descriptors must not
// rely on a fixed box-drawing table or special-case a CP437 code.
test("mask descriptors discover actual shape orientation, coverage and topology", () => {
  const m = masks([
    () => 0, () => 1, (x, y) => +(y === 3), (x, y) => +(x === 3),
    (x, y) => +(x === y), (x, y) => +(x + y === 7),
    (x, y) => +((x === 2 || x === 5) && y >= 2 && y <= 5 || (y === 2 || y === 5) && x >= 2 && x <= 5),
    (x, y) => +((x + y) % 2 === 0)
  ], canvas, [201, 65, 47, 92, 196, 179, 32, 219]);
  const d = api.describeGlyphs(m, canvas);
  near(d.mean[0], 0); near(d.mean[1], 1); near(d.energy[1], 64);
  near(d.orientation[2 * 2], 1); near(d.orientation[3 * 2], -1);
  assert.ok(d.orientation[4 * 2 + 1] > .9); assert.ok(d.orientation[5 * 2 + 1] < -.9);
  assert.equal(d.components[0], 0); assert.equal(d.components[1], 1); assert.equal(d.holes[6], 1);
  assert.ok(d.complexity[7] > d.complexity[2]);
  assert.strictEqual(d.mean, d.coverage); assert.strictEqual(d.squareSum, d.energy);
  for (const field of ["edges", "ports", "direction", "quadrants", "centroid", "moments", "symmetry"]) {
    for (const value of d[field]) assert.ok(Number.isFinite(value), `${field} must remain finite`);
  }
});

test("boundary occupancy joins actual line masks and respects complements", () => {
  const m = masks([(x, y) => +(y === 3), (x, y) => +(y === 1), (x, y) => +(x < 4), (x, y) => +(x >= 4)]);
  const d = api.describeGlyphs(m, canvas);
  near(api.boundaryMismatch(d, 0, 0, api.SIDES.right), 0);
  assert.ok(api.boundaryMismatch(d, 0, 1, api.SIDES.right) > 0);
  near(api.complementarity(m, 2, 3), 1);
  near(api.boundaryMismatch(d, 2, 3, api.SIDES.top, false, true), 0);
  assert.ok(api.complementarity(m, 2, 2) < 1);
  assert.throws(() => api.boundaryMismatch(d, 20, 0, 0), /glyph/);
});

test("actual mask subsets and code permutation do not change geometric descriptors", () => {
  const m = masks([(x, y) => +(x < 4), (x, y) => +(y < 4), (x, y) => +(x === y)]), d = api.describeGlyphs(m, canvas);
  const subset = { codes: [255, 33], hi: [m.hi[2], m.hi[0]], low: [m.low[2], m.low[0]] };
  const ds = api.describeGlyphs(subset, canvas);
  assert.deepEqual(Array.from(ds.codes), [255, 33]);
  for (const [field, stride] of [["mean", 1], ["complexity", 1], ["orientation", 2], ["edges", 16], ["ports", 16]]) {
    assert.deepEqual(Array.from(ds[field].slice(0, stride)), Array.from(d[field].slice(stride * 2, stride * 3)));
    assert.deepEqual(Array.from(ds[field].slice(stride, stride * 2)), Array.from(d[field].slice(0, stride)));
  }
});

test("constant and minimal sources have zero structure and finite colour regions", () => {
  for (const c of [canvas, { ...canvas, columns: 1, rows: 1, sample_width: 1, sample_height: 1 }]) {
    const a = api.analyseStructure(source(() => [73, 117, 203], c), config(c));
    for (const field of ["edge", "contour", "detail", "salience", "corner", "junction", "texture", "boundaryGradient"]) {
      for (const value of a[field]) near(value, 0, 2e-6);
    }
    for (const field of ["mean", "boundaryRGB", "regionMean", "orientation", "coherence"]) for (const value of a[field]) assert.ok(Number.isFinite(value));
    near(a.mean[0], 73 / 255); near(a.mean[1], 117 / 255); near(a.mean[2], 203 / 255);
  }
});

test("source gradient orientation uses physical cell aspect rather than sample aspect", () => {
  // Both rasters sample the same physical diagonal linear field. The second
  // has 2× wider sample spacing, so raw uncorrected gx would wrongly dominate.
  const square = { ...canvas, columns: 2, rows: 2, cell_width: 8, cell_height: 8, sample_width: 8, sample_height: 8 };
  const wide = { ...square, cell_width: 16 };
  const a = api.analyseStructure(source((x, y) => 50 + 3 * (x + y), square), config(square));
  const b = api.analyseStructure(source((x, y) => 50 + 3 * (2 * x + y), wide), config(wide));
  for (let cell = 0; cell < 4; cell++) {
    near(a.orientation[cell * 2], b.orientation[cell * 2], .025);
    near(a.orientation[cell * 2 + 1], b.orientation[cell * 2 + 1], .025);
    assert.ok(a.orientation[cell * 2 + 1] < -.97);
  }
});

test("corners and junctions are distinct from straight edge and quiet regions", () => {
  const c = { ...canvas, columns: 1, rows: 1, cell_width: 16, cell_height: 16, sample_width: 16, sample_height: 16 };
  const straight = api.analyseStructure(source((x, y) => y === 7 || y === 8 ? 255 : 0, c), config(c));
  const cross = api.analyseStructure(source((x, y) => x === 7 || x === 8 || y === 7 || y === 8 ? 255 : 0, c), config(c));
  const corner = api.analyseStructure(source((x, y) => x >= 7 && y >= 7 ? 255 : 0, c), config(c));
  assert.ok(straight.coherence[0] > .99);
  assert.ok(cross.corner[0] > straight.corner[0] + .2);
  assert.ok(cross.junction[0] > straight.junction[0] + .1);
  assert.ok(corner.corner[0] > straight.corner[0] + .1);
  assert.ok(cross.salience[0] > .5);
  assert.ok(cross.contour.reduce((a, b) => a + b, 0) < cross.edge.reduce((a, b) => a + b, 0));
});

test("signed source boundaries preserve real colour transitions and regional means", () => {
  const c = { ...canvas, columns: 4, rows: 2 };
  const a = api.analyseStructure(source((x, y, w) => x < w / 2 ? [0, 40, 60] : [255, 180, 20], c), config(c));
  const left = 1, right = 2;
  near(a.boundaryRGB[(left * 16 + api.SIDES.right * 4) * 3], 0);
  near(a.boundaryRGB[(right * 16 + api.SIDES.left * 4) * 3], 1);
  assert.ok(a.boundaryGradient[left * 16 + api.SIDES.right * 4] > 0);
  assert.ok(a.boundaryGradient[right * 16 + api.SIDES.left * 4] > 0);
  assert.equal(a.regionColumns, 2); assert.equal(a.regionRows, 1);
  near(a.regionMean[0], 0); near(a.regionMean[3], 1);
});

test("repeated analysis is deterministic without source mutation or stale cache", () => {
  const s = source((x, y) => [(x * 37 + y * 7) % 256, (y * 19) % 256, (x * y) % 256]);
  const before = new Uint8ClampedArray(s.pixels);
  const a = api.analyseStructure(s, config()), b = api.analyseStructure(s, config());
  assert.deepEqual(s.pixels, before);
  for (const key of Object.keys(a)) if (ArrayBuffer.isView(a[key])) assert.deepEqual(Array.from(a[key]), Array.from(b[key]), key);
  const m = masks([(x, y) => +(x === y)]);
  const first = api.describeGlyphs(m, canvas); m.hi[0].fill(1); m.low[0].fill(1);
  const second = api.describeGlyphs(m, canvas);
  assert.notEqual(first.mean[0], second.mean[0]);
});

test("work and memory bounds scale with actual raster, glyph, and region sizes", () => {
  const ordinary = config({ columns: 80, rows: 40, cell_width: 8, cell_height: 16, sample_width: 4, sample_height: 8 });
  const e = api.estimate(ordinary, 224);
  assert.ok(e.workUnits < 16000000); assert.ok(e.memoryBytes < 10000000);
  const larger = config({ columns: 160, rows: 80, cell_width: 8, cell_height: 16, sample_width: 4, sample_height: 8 });
  const large = api.estimate(larger, 224);
  assert.ok(large.workUnits > e.workUnits * 3); assert.ok(large.memoryBytes > e.memoryBytes * 3);
  const measured = api.analyseStructure(source(() => 80), config());
  const buffers = new Set(Object.values(measured).filter(ArrayBuffer.isView).map(a => a.buffer));
  const returnedBytes = Array.from(buffers).reduce((sum, buffer) => sum + buffer.byteLength, 0);
  const scratchBytes = measured.width * measured.height * 4 + measured.regionColumns * measured.regionRows * 4 + 128 * 4 + api.BINS * 4;
  assert.equal(api.estimate(config()).analysisBytes, returnedBytes + scratchBytes);
  const excessive = config({ columns: 512, rows: 512, sample_width: 16, sample_height: 32 });
  // A fake array advertises length only; rejection occurs before allocating or
  // reading it, not after a memory-hungry raster has already been created.
  const width = 512 * 16, height = 512 * 32;
  assert.throws(() => api.analyseStructure({ width, height, pixels: { length: width * height * 4 } }, excessive), /independent 256 MiB memory limit/);
  assert.throws(() => api.describeGlyphs(masks([() => NaN]), canvas), /finite occupancy/);
  assert.throws(() => api.describeGlyphs(masks([() => 0, () => 1], canvas, [32, 32]), canvas), /unique printable CP437/);
  assert.throws(() => api.analyseStructure({ width: 1, height: 1, pixels: [] }, config()), /configured RGBA/);
  const invalidSource = source(() => 0); invalidSource.pixels = new Float32Array(invalidSource.pixels.length).fill(NaN);
  assert.throws(() => api.analyseStructure(invalidSource, config()), /unsigned RGBA byte array/);
});


test("isoluminant colored structure retains direction and boundary salience", () => {
  const c = { ...canvas, columns: 2, rows: 2 };
  const a = api.analyseStructure(source((x, y, w) => x < w / 2 ? [255, 0, 0] : [0, 76, 0], c), config(c));
  const border = 7;
  assert.ok(Math.abs(a.gx[border]) < .002, "luminance gradient is nearly absent");
  assert.ok(a.edge[border] > .9, "chromatic edge must remain salient");
  for (let cell = 0; cell < 4; cell++) {
    near(a.orientation[cell * 2], -1); near(a.orientation[cell * 2 + 1], 0);
    assert.ok(a.coherence[cell] > .99);
  }
  assert.ok(a.boundaryEdge[api.SIDES.right * 4] > .9);
});


test("native raster variance survives coarse flat masks and complements", () => {
  const c = { ...canvas, sample_width: 1, sample_height: 1 };
  const checker = Float32Array.from({ length: 64 }, (_, i) => +((i % 8 + Math.floor(i / 8)) % 2 === 0));
  const antialiased = Float32Array.from(checker, v => .25 + v * .5);
  const m = { codes: [32, 219, 176, 177], low: [Float32Array.of(0), Float32Array.of(1), Float32Array.of(.5), Float32Array.of(.5)],
    hi: [new Float32Array(64), new Float32Array(64).fill(1), checker, antialiased] };
  const d = api.describeGlyphs(m, c);
  near(d.hiVariance[0], 0); near(d.hiVariance[1], 0);
  near(d.variance[2], 0); near(d.hiVariance[2], .25);
  near(d.variance[3], 0); near(d.hiVariance[3], .0625);
  const inverted = api.describeGlyphs({ codes: m.codes, low: m.low.map(a => Float32Array.from(a, v => 1 - v)), hi: m.hi.map(a => Float32Array.from(a, v => 1 - v)) }, c);
  for (let g = 0; g < m.codes.length; g++) near(d.hiVariance[g], inverted.hiVariance[g]);
  assert.equal(api.estimate({ canvas: c }, 4).descriptorBytes, 4 * 270 + 8 * 8 * 3);
});
