(function (scope) {
  "use strict";

  // Geometry descriptors have no CP437-specific shape table. They describe the
  // masks that are actually fitted and rendered, including a user's vocabulary.
  const BINS = 4;
  const SIDES = Object.freeze({ left: 0, right: 1, top: 2, bottom: 3 });
  const MAX_ANALYSIS_BYTES = 256 * 1024 * 1024;
  const MAX_GLYPHS = 224;
  const clamp = (value, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, value));
  const finiteInteger = (value, name, lo, hi) => {
    if (!Number.isSafeInteger(value) || value < lo || value > hi) {
      throw new Error(`${name} must be an integer between ${lo} and ${hi}`);
    }
    return value;
  };

  function geometry(config) {
    const c = config.canvas || config;
    const columns = finiteInteger(c.columns, "canvas.columns", 1, 512);
    const rows = finiteInteger(c.rows, "canvas.rows", 1, 512);
    const sw = finiteInteger(c.sample_width, "canvas.sample_width", 1, 16);
    const sh = finiteInteger(c.sample_height, "canvas.sample_height", 1, 32);
    const cw = finiteInteger(c.cell_width, "canvas.cell_width", 1, 32);
    const ch = finiteInteger(c.cell_height, "canvas.cell_height", 1, 64);
    const region = finiteInteger(config.synthesis?.region_size ?? 6, "synthesis.region_size", 2, 16);
    return { c, columns, rows, sw, sh, cw, ch, cells: columns * rows,
      pixels: columns * rows * sw * sh, region,
      regionColumns: Math.ceil(columns / region), regionRows: Math.ceil(rows / region) };
  }

  function estimate(config, glyphCount = 0) {
    const g = geometry(config);
    finiteInteger(glyphCount, "glyph count", 0, MAX_GLYPHS);
    const regions = g.regionColumns * g.regionRows;
    // Twelve raster float buffers include reusable blur scratch and the RGB
    // structure tensor;
    // 111 cell floats, one region index, region RGB sums/counts; descriptors
    // have 65 floats + three uint16 fields per glyph, plus one flood-fill queue.
    // Count aliases only once. Inputs and caller-owned masks are not included.
    const analysisBytes = 48 * g.pixels + 448 * g.cells + 16 * regions + 128 * 4 + BINS * 4;
    const descriptorBytes = glyphCount * (66 * 4 + 3 * 2) + g.cw * g.ch * 3;
    const analysisWork = g.pixels * 120 + g.cells * (16 * (g.sw + g.sh) + 200) + regions * 20;
    const descriptorWork = glyphCount * (g.cw * g.ch * 46 + g.sw * g.sh * 6 + 384);
    return { workUnits: Math.ceil(analysisWork + descriptorWork),
      memoryBytes: Math.ceil(analysisBytes + descriptorBytes), analysisBytes,
      descriptorBytes, analysisWork, descriptorWork };
  }

  function guardBytes(bytes) {
    if (bytes > MAX_ANALYSIS_BYTES) {
      throw new Error(`Structural analysis needs ${Math.ceil(bytes / 1048576)} MiB; its independent 256 MiB memory limit cannot be overridden. Reduce canvas or sampling dimensions.`);
    }
  }

  // Fractional box integration, including when a side is shorter than BINS.
  // The edge order is L, R, T, B; bins run top-to-bottom or left-to-right.
  function sideBins(width, height, side, sample, output, offset) {
    const length = side < 2 ? height : width;
    for (let bin = 0; bin < BINS; bin++) {
      const start = bin * length / BINS, end = (bin + 1) * length / BINS;
      let total = 0;
      for (let i = Math.floor(start); i < Math.ceil(end); i++) {
        const weight = Math.min(end, i + 1) - Math.max(start, i);
        const x = side === SIDES.left ? 0 : side === SIDES.right ? width - 1 : i;
        const y = side === SIDES.top ? 0 : side === SIDES.bottom ? height - 1 : i;
        total += sample(x, y, side) * weight;
      }
      output[offset + bin] = total / (end - start);
    }
  }

  function tensorDirection(xx, xy, yy) {
    const trace = xx + yy, length = Math.hypot(xx - yy, 2 * xy);
    if (trace < 1e-15 || length < 1e-15) return [0, 0, 0];
    // The dominant gradient is the normal. Negating its doubled-angle vector
    // gives the tangent, with antiparallel lines intentionally equivalent.
    return [-(xx - yy) / length, -2 * xy / length, clamp(length / trace)];
  }

  function directionBin(gx, gy) {
    const a = gy * gy - gx * gx, b = -2 * gx * gy;
    if (Math.abs(a) >= Math.abs(b)) return a >= 0 ? 0 : 1;
    return b >= 0 ? 2 : 3;
  }

  function topology(mask, width, height, visited, queue) {
    visited.fill(0);
    let components = 0, holes = 0;
    for (let seed = 0; seed < mask.length; seed++) {
      if (visited[seed]) continue;
      const ink = mask[seed] >= .35;
      let head = 0, tail = 1, touchesBoundary = false;
      queue[0] = seed; visited[seed] = 1;
      while (head < tail) {
        const p = queue[head++], x = p % width, y = Math.floor(p / width);
        if (!x || x === width - 1 || !y || y === height - 1) touchesBoundary = true;
        const visit = q => {
          if (!visited[q] && (mask[q] >= .35) === ink) {
            visited[q] = 1; queue[tail++] = q;
          }
        };
        if (x) visit(p - 1);
        if (x + 1 < width) visit(p + 1);
        if (y) visit(p - width);
        if (y + 1 < height) visit(p + width);
      }
      if (ink) components++;
      else if (!touchesBoundary) holes++;
    }
    return [components, holes];
  }

  function describeGlyphs(masks, canvas) {
    if (!masks || !Array.isArray(masks.codes) || !Array.isArray(masks.low) || !Array.isArray(masks.hi)) {
      throw new Error("Glyph descriptors require codes, low and hi mask arrays");
    }
    const count = finiteInteger(masks.codes.length, "glyph count", 1, MAX_GLYPHS);
    const c = { columns: 1, rows: 1, ...canvas };
    const g = geometry(c), width = g.cw, height = g.ch, n = g.sw * g.sh;
    guardBytes(estimate(c, count).descriptorBytes);
    if (masks.low.length !== count || masks.hi.length !== count) throw new Error("Glyph mask array counts disagree");
    const seenCodes = new Set();
    const f = length => new Float32Array(length);
    const result = { count, bins: BINS, sides: SIDES, codes: Uint16Array.from(masks.codes),
      coverage: f(count), hiCoverage: f(count), hiVariance: f(count), lowSum: f(count), energy: f(count), variance: f(count),
      complexity: f(count), orientation: f(count * 2), coherence: f(count), direction: f(count * 4),
      edges: f(count * 16), ports: f(count * 16), quadrants: f(count * 4),
      centroid: f(count * 2), moments: f(count * 3), symmetry: f(count * 2),
      components: new Uint16Array(count), holes: new Uint16Array(count) };
    result.mean = result.coverage; result.squareSum = result.energy;
    const visited = new Uint8Array(width * height), queue = new Uint16Array(width * height);
    for (let glyph = 0; glyph < count; glyph++) {
      const code = masks.codes[glyph], lo = masks.low[glyph], hi = masks.hi[glyph];
      if (!Number.isInteger(code) || code < 32 || code > 255 || seenCodes.has(code)) throw new Error("Glyph codes must be unique printable CP437 bytes");
      seenCodes.add(code);
      if (!lo || !hi || lo.length !== n || hi.length !== width * height) throw new Error("Glyph mask dimensions disagree with canvas");
      let sum = 0, square = 0;
      for (const value of lo) {
        if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error("Glyph masks must contain finite occupancy in [0,1]");
        sum += value; square += value * value;
      }
      result.lowSum[glyph] = sum; result.coverage[glyph] = sum / n;
      result.energy[glyph] = square; result.variance[glyph] = Math.max(0, square / n - (sum / n) ** 2);
      let total = 0, hiSquare = 0, mx = 0, my = 0, mxx = 0, mxy = 0, myy = 0;
      let xx = 0, xy = 0, yy = 0, variation = 0, symX = 0, symY = 0, directionTotal = 0;
      const quadrantWeights = [0, 0, 0, 0];
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const at = y * width + x, value = hi[at];
        if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error("Glyph masks must contain finite occupancy in [0,1]");
        const left = hi[y * width + Math.max(0, x - 1)], right = hi[y * width + Math.min(width - 1, x + 1)];
        const up = hi[Math.max(0, y - 1) * width + x], down = hi[Math.min(height - 1, y + 1) * width + x];
        const gx = (right - left) / (x === 0 || x === width - 1 ? 1 : 2);
        const gy = (down - up) / (y === 0 || y === height - 1 ? 1 : 2);
        xx += gx * gx; xy += gx * gy; yy += gy * gy;
        const strength = Math.hypot(gx, gy);
        result.direction[glyph * 4 + directionBin(gx, gy)] += strength; directionTotal += strength;
        if (x) variation += Math.abs(value - left);
        if (y) variation += Math.abs(value - up);
        symX += Math.abs(value - hi[y * width + width - 1 - x]);
        symY += Math.abs(value - hi[(height - 1 - y) * width + x]);
        total += value; hiSquare += value * value; mx += (x + .5) * value; my += (y + .5) * value;
        mxx += (x + .5) ** 2 * value; mxy += (x + .5) * (y + .5) * value; myy += (y + .5) ** 2 * value;
        const q = (x + .5 >= width / 2 ? 1 : 0) + (y + .5 >= height / 2 ? 2 : 0);
        result.quadrants[glyph * 4 + q] += value; quadrantWeights[q]++;
      }
      const direction = tensorDirection(xx, xy, yy);
      result.orientation[glyph * 2] = direction[0]; result.orientation[glyph * 2 + 1] = direction[1]; result.coherence[glyph] = direction[2];
      if (directionTotal) for (let i = 0; i < 4; i++) result.direction[glyph * 4 + i] /= directionTotal;
      result.hiCoverage[glyph] = total / hi.length;
      result.hiVariance[glyph] = Math.max(0, hiSquare / hi.length - (total / hi.length) ** 2);
      const [components, holes] = topology(hi, width, height, visited, queue);
      result.components[glyph] = components; result.holes[glyph] = holes;
      result.complexity[glyph] = clamp(2 * variation / hi.length + Math.max(0, components - 1) * .04 + holes * .015);
      result.symmetry[glyph * 2] = 1 - symX / hi.length; result.symmetry[glyph * 2 + 1] = 1 - symY / hi.length;
      for (let i = 0; i < 4; i++) result.quadrants[glyph * 4 + i] /= Math.max(1, quadrantWeights[i]);
      const cx = total ? mx / total : width / 2, cy = total ? my / total : height / 2;
      result.centroid[glyph * 2] = cx / width; result.centroid[glyph * 2 + 1] = cy / height;
      const scale = Math.max(width, height) ** 2;
      if (total) {
        result.moments[glyph * 3] = Math.max(0, mxx / total - cx * cx) / scale;
        result.moments[glyph * 3 + 1] = (mxy / total - cx * cy) / scale;
        result.moments[glyph * 3 + 2] = Math.max(0, myy / total - cy * cy) / scale;
      }
      for (let side = 0; side < 4; side++) {
        sideBins(width, height, side, (x, y) => hi[y * width + x], result.edges, glyph * 16 + side * 4);
        const depth = Math.max(1, Math.ceil((side < 2 ? width : height) * .25));
        sideBins(width, height, side, (x, y) => {
          let best = 0;
          for (let d = 0; d < depth; d++) {
            const xx = side === 0 ? x + d : side === 1 ? x - d : x;
            const yy = side === 2 ? y + d : side === 3 ? y - d : y;
            best = Math.max(best, hi[yy * width + xx] * (1 - .65 * d / depth));
          }
          return best;
        }, result.ports, glyph * 16 + side * 4);
      }
    }
    return result;
  }

  // Opposite faces compare in the same global axis order, not reversed.
  // Inversion supports foreground/background complements such as half blocks.
  function boundaryMismatch(descriptors, a, b, side, invertA = false, invertB = false, soft = false) {
    finiteInteger(a, "first glyph", 0, descriptors.count - 1); finiteInteger(b, "second glyph", 0, descriptors.count - 1);
    finiteInteger(side, "side", 0, 3);
    const values = soft ? descriptors.ports : descriptors.edges, opposite = side ^ 1;
    let error = 0;
    for (let i = 0; i < BINS; i++) {
      const av = values[a * 16 + side * BINS + i], bv = values[b * 16 + opposite * BINS + i];
      error += ((invertA ? 1 - av : av) - (invertB ? 1 - bv : bv)) ** 2;
    }
    return error / BINS;
  }

  function complementarity(masks, a, b) {
    finiteInteger(a, "first glyph", 0, masks.low.length - 1); finiteInteger(b, "second glyph", 0, masks.low.length - 1);
    const aa = masks.low[a], bb = masks.low[b];
    if (aa.length !== bb.length || !aa.length) throw new Error("Complement masks must have matching nonempty dimensions");
    let error = 0;
    for (let i = 0; i < aa.length; i++) error += (aa[i] + bb[i] - 1) ** 2;
    return clamp(1 - error / aa.length);
  }

  // Sliding box passes are O(pixels), independent of the physical blur radius.
  function boxBlur(input, width, height, rx, ry, temporary, output) {
    const xdiv = rx * 2 + 1, ydiv = ry * 2 + 1;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let total = input[row] * (rx + 1);
      for (let i = 1; i <= rx; i++) total += input[row + Math.min(width - 1, i)];
      for (let x = 0; x < width; x++) {
        temporary[row + x] = total / xdiv;
        total += input[row + Math.min(width - 1, x + rx + 1)] - input[row + Math.max(0, x - rx)];
      }
    }
    for (let x = 0; x < width; x++) {
      let total = temporary[x] * (ry + 1);
      for (let i = 1; i <= ry; i++) total += temporary[Math.min(height - 1, i) * width + x];
      for (let y = 0; y < height; y++) {
        output[y * width + x] = total / ydiv;
        total += temporary[Math.min(height - 1, y + ry + 1) * width + x] - temporary[Math.max(0, y - ry) * width + x];
      }
    }
  }

  function analyseStructure(source, config) {
    const g = geometry(config), w = g.columns * g.sw, h = g.rows * g.sh;
    if (!source || source.width !== w || source.height !== h || !source.pixels || source.pixels.length !== w * h * 4) {
      throw new Error("Structural source must match the configured RGBA sampling raster");
    }
    guardBytes(estimate(config).analysisBytes);
    const pixelType = Object.prototype.toString.call(source.pixels);
    if (pixelType !== "[object Uint8ClampedArray]" && pixelType !== "[object Uint8Array]") {
      throw new Error("Structural source pixels must be an unsigned RGBA byte array");
    }
    const f = length => new Float32Array(length), p = source.pixels, n = w * h;
    const luma = f(n), smooth = f(n), coarse = f(n), temporary = f(n), detail = f(n), gx = f(n), gy = f(n), edge = f(n), contour = f(n);
    const tensorXX = f(n), tensorXY = f(n), tensorYY = f(n);
    const result = { width: w, height: h, columns: g.columns, rows: g.rows, bins: BINS, sides: SIDES,
      luma, smooth, coarse, detail, gx, gy, edge, contour, tensorXX, tensorXY, tensorYY, mean: f(g.cells * 3), variance: f(g.cells),
      orientation: f(g.cells * 2), coherence: f(g.cells), salience: f(g.cells), corner: f(g.cells),
      junction: f(g.cells), texture: f(g.cells), direction: f(g.cells * 4),
      boundaries: f(g.cells * 16), boundaryGradient: f(g.cells * 16), boundaryEdge: f(g.cells * 16), boundaryRGB: f(g.cells * 48),
      regionIndex: new Uint32Array(g.cells), regionMean: f(g.regionColumns * g.regionRows * 3),
      regionColumns: g.regionColumns, regionRows: g.regionRows };
    result.means = result.mean;
    for (let i = 0; i < n; i++) luma[i] = (.2126 * p[i * 4] + .7152 * p[i * 4 + 1] + .0722 * p[i * 4 + 2]) / 255;
    const dx = g.cw / g.sw, dy = g.ch / g.sh, physical = Math.sqrt(g.cw * g.ch);
    const fineX = clamp(Math.round(physical * .12 / dx), 0, 8), fineY = clamp(Math.round(physical * .12 / dy), 0, 8);
    const coarseX = clamp(Math.round(physical * .4 / dx), 1, 16), coarseY = clamp(Math.round(physical * .4 / dy), 1, 16);
    boxBlur(luma, w, h, fineX, fineY, temporary, smooth);
    boxBlur(luma, w, h, coarseX, coarseY, temporary, coarse);
    let maxEdge = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, l = y * w + Math.max(0, x - 1), r = y * w + Math.min(w - 1, x + 1);
      const u = Math.max(0, y - 1) * w + x, d = Math.min(h - 1, y + 1) * w + x;
      const xdiv = (x === 0 || x === w - 1 ? 1 : 2) * dx, ydiv = (y === 0 || y === h - 1 ? 1 : 2) * dy;
      gx[i] = (.65 * (smooth[r] - smooth[l]) + .35 * (luma[r] - luma[l])) / xdiv;
      gy[i] = (.65 * (smooth[d] - smooth[u]) + .35 * (luma[d] - luma[u])) / ydiv;
      // Luminance alone loses isoluminant colored boundaries. Add a modest
      // RGB chromatic residual tensor; keep signed gx/gy as luminance so
      // boundary derivative semantics do not depend on a chosen color channel.
      const rawX = (luma[r] - luma[l]) / xdiv, rawY = (luma[d] - luma[u]) / ydiv;
      let cxx = 0, cxy = 0, cyy = 0;
      for (let k = 0; k < 3; k++) {
        const rx = (p[r * 4 + k] - p[l * 4 + k]) / (255 * xdiv) - rawX;
        const ry = (p[d * 4 + k] - p[u * 4 + k]) / (255 * ydiv) - rawY;
        cxx += rx * rx; cxy += rx * ry; cyy += ry * ry;
      }
      tensorXX[i] = gx[i] ** 2 + .12 * cxx;
      tensorXY[i] = gx[i] * gy[i] + .12 * cxy;
      tensorYY[i] = gy[i] ** 2 + .12 * cyy;
      edge[i] = Math.sqrt(tensorXX[i] + tensorYY[i]); maxEdge = Math.max(maxEdge, edge[i]);
      detail[i] = luma[i] - coarse[i];
    }
    // Fixed histogram estimates a robust global edge scale; a floor prevents
    // near-uniform noise being expanded to full contrast. No sorting per pixel.
    const histogram = new Uint32Array(128); let significant = 0;
    const edgeFloor = .025 / Math.max(1, Math.sqrt(dx * dy));
    if (maxEdge) for (const value of edge) if (value > edgeFloor * .2) { histogram[Math.min(127, Math.floor(value / maxEdge * 127))]++; significant++; }
    let cumulative = 0, percentile = 0;
    for (let i = 0; i < 128; i++) { cumulative += histogram[i]; if (cumulative >= significant * .85) { percentile = maxEdge * (i + .5) / 128; break; } }
    const edgeScale = 1 / Math.max(edgeFloor, percentile);
    result.edgeScale = edgeScale;
    for (let i = 0; i < n; i++) edge[i] = clamp(edge[i] * edgeScale);
    // Nonmaximum suppression creates a separate thin contour field; ordinary
    // edge strength remains available for shading and forgiving structure fits.
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, a = tensorXX[i] - tensorYY[i], b = 2 * tensorXY[i];
      let ox = 0, oy = 0;
      if (a >= Math.abs(b)) ox = 1;
      else if (-a >= Math.abs(b)) oy = 1;
      else { ox = 1; oy = b >= 0 ? 1 : -1; }
      const before = edge[clamp(y - oy, 0, h - 1) * w + clamp(x - ox, 0, w - 1)];
      const after = edge[clamp(y + oy, 0, h - 1) * w + clamp(x + ox, 0, w - 1)];
      // Asymmetric tie-breaking prevents two-pixel plateaus becoming thick ink.
      contour[i] = edge[i] > before && edge[i] >= after ? edge[i] : 0;
    }
    const regionCounts = new Uint32Array(g.regionColumns * g.regionRows), binScratch = new Float32Array(BINS);
    for (let cell = 0; cell < g.cells; cell++) {
      const cx = cell % g.columns, cy = Math.floor(cell / g.columns), x0 = cx * g.sw, y0 = cy * g.sh;
      const samples = g.sw * g.sh;
      let lum = 0, lum2 = 0, xx = 0, xy = 0, yy = 0, totalEdge = 0, fineDetail = 0, dirTotal = 0;
      for (let y = 0; y < g.sh; y++) for (let x = 0; x < g.sw; x++) {
        const i = (y0 + y) * w + x0 + x;
        lum += luma[i]; lum2 += luma[i] ** 2;
        for (let k = 0; k < 3; k++) result.mean[cell * 3 + k] += p[i * 4 + k] / (255 * samples);
        xx += tensorXX[i]; xy += tensorXY[i]; yy += tensorYY[i];
        totalEdge += edge[i]; fineDetail += Math.abs(luma[i] - smooth[i]);
        const strength = Math.sqrt(tensorXX[i] + tensorYY[i]);
        const a = tensorYY[i] - tensorXX[i], b = -2 * tensorXY[i];
        const bin = Math.abs(a) >= Math.abs(b) ? (a >= 0 ? 0 : 1) : (b >= 0 ? 2 : 3);
        result.direction[cell * 4 + bin] += strength; dirTotal += strength;
      }
      const direction = tensorDirection(xx, xy, yy), variance = Math.max(0, lum2 / samples - (lum / samples) ** 2), averageEdge = totalEdge / samples;
      result.variance[cell] = variance;
      result.orientation[cell * 2] = direction[0]; result.orientation[cell * 2 + 1] = direction[1]; result.coherence[cell] = direction[2];
      if (dirTotal) for (let i = 0; i < 4; i++) result.direction[cell * 4 + i] /= dirTotal;
      result.texture[cell] = clamp(fineDetail / samples * 6);
      result.corner[cell] = (1 - direction[2]) * clamp(Math.sqrt((xx + yy) / samples) * edgeScale);
      result.salience[cell] = clamp(averageEdge * .55 + Math.sqrt(variance) * 1.7 + result.corner[cell] * .3);
      let activeSides = 0;
      for (let side = 0; side < 4; side++) {
        const offset = cell * 16 + side * BINS, at = (x, y) => (y0 + y) * w + x0 + x;
        sideBins(g.sw, g.sh, side, (x, y) => luma[at(x, y)], result.boundaries, offset);
        sideBins(g.sw, g.sh, side, (x, y) => side < 2 ? gx[at(x, y)] : gy[at(x, y)], result.boundaryGradient, offset);
        sideBins(g.sw, g.sh, side, (x, y) => edge[at(x, y)], result.boundaryEdge, offset);
        for (let k = 0; k < 3; k++) {
          // Four reused bin values; valid even for a one-pixel sampling raster.
          sideBins(g.sw, g.sh, side, (x, y) => p[at(x, y) * 4 + k] / 255, binScratch, 0);
          for (let bin = 0; bin < BINS; bin++) result.boundaryRGB[(offset + bin) * 3 + k] = binScratch[bin];
        }
        let maximum = 0; for (let bin = 0; bin < BINS; bin++) maximum = Math.max(maximum, result.boundaryEdge[offset + bin]);
        if (maximum > .35) activeSides++;
      }
      result.junction[cell] = clamp((activeSides - 2) * .5) * result.corner[cell];
      const region = Math.floor(cy / g.region) * g.regionColumns + Math.floor(cx / g.region);
      result.regionIndex[cell] = region; regionCounts[region]++;
      for (let k = 0; k < 3; k++) result.regionMean[region * 3 + k] += result.mean[cell * 3 + k];
    }
    for (let region = 0; region < regionCounts.length; region++) for (let k = 0; k < 3; k++) result.regionMean[region * 3 + k] /= regionCounts[region];
    return result;
  }

  scope.PNG2ANSIStructure = Object.freeze({ BINS, SIDES, MAX_ANALYSIS_BYTES,
    describeGlyphs, analyseStructure, estimate, boundaryMismatch, complementarity });
})(globalThis);
