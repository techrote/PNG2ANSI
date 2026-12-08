#!/usr/bin/env python3
"""Independent, source-conditioned ANSI artwork diagnostics.

These measurements are not artistic scores.  Palette mass is weighted by the
actual raster glyph coverage.  Continuity measures compatible output edge
endpoints across cell seams where a source edge crosses that seam; it does not
reward a blank image merely for having no visible seams.

The optional CLI reads an existing campaign without modifying its report.  It
requires Pillow and numpy, and uses the campaign's independent ANSI parser.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np


RGB_WEIGHTS = np.array([.26, .55, .19], dtype=np.float32)
MAX_METRIC_PIXELS = 4_194_304


def coverage_metrics(cells, masks):
    """Return palette diagnostics from a decoded cell grid and real hi masks.

    ``cells`` contains equally shaped 2-D integer ``codes``, ``fg`` and ``bg``
    arrays. ``masks`` maps CP437 byte values to actual [0,1] raster occupancy.
    A foreground contributes the mean mask coverage, its background the
    complement. Invisible attributes therefore contribute no palette mass.
    """
    arrays = [np.asarray(cells[key]) for key in ("codes", "fg", "bg")]
    codes, fg, bg = arrays
    if codes.ndim != 2 or not codes.size or any(a.shape != codes.shape for a in arrays):
        raise ValueError("Cell grids must be nonempty, equally shaped 2-D arrays")
    if any(not np.issubdtype(a.dtype, np.integer) for a in arrays):
        raise ValueError("Cell codes and palette indices must be integers")
    if codes.min() < 32 or codes.max() > 255 or min(fg.min(), bg.min()) < 0 or max(fg.max(), bg.max()) > 15:
        raise ValueError("Invalid printable CP437 code or classic palette index")
    coverage = np.full(256, np.nan, dtype=np.float64)
    for code in np.unique(codes):
        raw = masks.get(int(code), masks.get(str(int(code))))
        if raw is None:
            raise ValueError(f"Missing actual raster mask for CP437 byte {int(code)}")
        mask = np.asarray(raw, dtype=np.float64)
        if not mask.size or mask.ndim not in (1, 2) or not np.isfinite(mask).all() or mask.min() < 0 or mask.max() > 1:
            raise ValueError(f"Invalid raster occupancy for CP437 byte {int(code)}")
        coverage[code] = mask.mean()
    alpha = coverage[codes]
    mass = (np.bincount(fg.ravel(), weights=alpha.ravel(), minlength=16)
            + np.bincount(bg.ravel(), weights=(1 - alpha).ravel(), minlength=16))
    p = mass / mass.sum()
    used = p[p > 0]
    entropy = float(-(used * np.log2(used)).sum())
    attributes = np.bincount(np.concatenate([fg.ravel(), bg.ravel()]), minlength=16)
    return dict(
        attributePaletteConcentration4=float(np.sort(attributes)[-4:].sum() / attributes.sum()),
        paletteCoverageConcentration4=float(np.sort(p)[-4:].sum()),
        paletteCoverageEntropyBits=entropy,
        paletteCoverageEffectiveColors=float(2 ** entropy),
        paletteCoverageHistogram={str(i): float(v) for i, v in enumerate(p) if v > 0},
    )


def _rgb(value):
    a = np.asarray(value)
    if a.ndim != 3 or a.shape[2] != 3 or min(a.shape[:2]) < 1:
        raise ValueError("Expected a nonempty H x W x 3 RGB array in 0..255")
    if a.shape[0] * a.shape[1] > MAX_METRIC_PIXELS:
        raise ValueError(f"Offline edge diagnostic is limited to {MAX_METRIC_PIXELS:,} pixels")
    if not np.issubdtype(a.dtype, np.number) or not np.isfinite(a).all() or a.min() < 0 or a.max() > 255:
        raise ValueError("RGB values must be finite and in 0..255")
    return np.asarray(a, dtype=np.float32)


def _edges(rgb):
    """Independent color tensor, after separable [1,2,1]/4 smoothing.

    Return contrast magnitude, doubled normal orientation and anisotropy.
    Using a weighted RGB tensor preserves isoluminant chromatic structure.
    All derivatives are in output-image pixels; no fitted glyph descriptors
    or application analysis fields are consumed.
    """
    p = np.pad(rgb, ((0, 0), (1, 1), (0, 0)), mode="edge")
    smooth = (p[:, :-2] + 2 * p[:, 1:-1] + p[:, 2:]) * .25
    p = np.pad(smooth, ((1, 1), (0, 0), (0, 0)), mode="edge")
    smooth = (p[:-2] + 2 * p[1:-1] + p[2:]) * .25
    dx = np.zeros_like(smooth)
    dy = np.zeros_like(smooth)
    if smooth.shape[1] > 1:
        dx[:, 1:-1] = (smooth[:, 2:] - smooth[:, :-2]) * .5
        dx[:, 0] = smooth[:, 1] - smooth[:, 0]
        dx[:, -1] = smooth[:, -1] - smooth[:, -2]
    if smooth.shape[0] > 1:
        dy[1:-1] = (smooth[2:] - smooth[:-2]) * .5
        dy[0] = smooth[1] - smooth[0]
        dy[-1] = smooth[-1] - smooth[-2]
    xx = np.sum(dx * dx * RGB_WEIGHTS, axis=2)
    xy = np.sum(dx * dy * RGB_WEIGHTS, axis=2)
    yy = np.sum(dy * dy * RGB_WEIGHTS, axis=2)
    trace = xx + yy
    discr = np.hypot(xx - yy, 2 * xy)
    divisor = np.maximum(discr, 1e-12)
    return (np.sqrt(np.maximum((trace + discr) * .5, 0)),
            (xx - yy) / divisor, 2 * xy / divisor,
            discr / np.maximum(trace, 1e-12))


def _seam_values(fields, seam, vertical):
    if vertical:
        return tuple((f[:, seam - 1], f[:, seam]) for f in fields)
    return tuple((f[seam - 1], f[seam]) for f in fields)


def edge_continuity_metrics(refRGB, outRGB, cellw, cellh, *, radius=2, threshold=8):
    """Measure source-supported cross-cell edge endpoint compatibility.

    A source pair lies on the two directly adjacent pixels of a cell seam.
    Both endpoints must exceed the *source* contrast threshold, have tensor
    anisotropy >= .35, agree within 30 degrees, and have a tangent crossing
    the seam at >=30 degrees to it. Nonmax suppression along the seam avoids
    counting every pixel of a thick gradient band as a separate crossing.

    For each such pair, search +/- ``radius`` pixels *along* the same seam.
    Output endpoints must be adjacent (along-seam offset difference <=1).
    Support is the weaker endpoint's capped source-relative contrast times
    source orientation agreement, source-relative pair agreement and
    source-relative anisotropy. A separate endpoint score exposes
    cases where both sides exist but do not connect compatibly.

    Gradients are unsigned: reversed contrast is compatible topology. These
    scores do not establish semantics, lighting, intentional abstraction,
    global connectivity, or artistic quality. No source crossings => None.
    """
    ref, out = _rgb(refRGB), _rgb(outRGB)
    if ref.shape != out.shape:
        raise ValueError("Source and output RGB arrays must have identical dimensions")
    if (isinstance(cellw, bool) or isinstance(cellh, bool)
            or not isinstance(cellw, (int, np.integer)) or not isinstance(cellh, (int, np.integer))
            or cellw < 1 or cellh < 1 or ref.shape[1] % cellw or ref.shape[0] % cellh):
        raise ValueError("Positive integer cell dimensions must divide the image dimensions")
    if not isinstance(radius, (int, np.integer)) or isinstance(radius, bool) or radius < 0 or radius > 8:
        raise ValueError("Edge tolerance radius must be an integer in 0..8")
    if not np.isfinite(threshold) or threshold <= 0:
        raise ValueError("Source contrast threshold must be finite and positive")
    source, output = _edges(ref), _edges(out)
    sums = dict(pairs=0, verticalPairs=0, horizontalPairs=0, support=0., endpoints=0., matched=0)
    for vertical, step, extent in ((True, cellw, ref.shape[1]), (False, cellh, ref.shape[0])):
        for seam in range(step, extent, step):
            (sl, sr), (sxl, sxr), (syl, syr), (scl, scr) = _seam_values(source, seam, vertical)
            strength = np.minimum(sl, sr)
            normalx, normaly = sxl + sxr, syl + syr
            normalnorm = np.maximum(np.hypot(normalx, normaly), 1e-12)
            normalx, normaly = normalx / normalnorm, normaly / normalnorm
            # cos(2*normal angle)=-1 means a horizontal edge/tangent.
            crossing_squared = (1 - normalx) * .5 if vertical else (1 + normalx) * .5
            eligible = ((strength >= threshold) & (np.minimum(scl, scr) >= .35)
                        & ((sxl * sxr + syl * syr) >= .5) & (crossing_squared >= .25))
            previous = np.concatenate([[-np.inf], strength[:-1]])
            following = np.concatenate([strength[1:], [-np.inf]])
            eligible &= (strength >= previous) & (strength > following)
            anchor = np.flatnonzero(eligible)
            if not anchor.size:
                continue
            (ol, or_), (oxl, oxr), (oyl, oyr), (ocl, ocr) = _seam_values(output, seam, vertical)
            offsets = np.arange(-radius, radius + 1)
            index = anchor[:, None] + offsets[None, :]
            valid = (index >= 0) & (index < len(strength))
            index = np.clip(index, 0, len(strength) - 1)
            alignl = np.clip((1 + oxl[index] * sxl[anchor, None] + oyl[index] * syl[anchor, None]) * .5, 0, 1)
            alignr = np.clip((1 + oxr[index] * sxr[anchor, None] + oyr[index] * syr[anchor, None]) * .5, 0, 1)
            # A perfect source copy must score 1 even for chromatic corners.
            # Source eligibility keeps anisotropy >=.35 and pair agreement
            # >=.75, so these relative confidence terms remain well bounded.
            relcohl = np.minimum(ocl[index] / scl[anchor, None], 1)
            relcohr = np.minimum(ocr[index] / scr[anchor, None], 1)
            left = np.minimum(ol[index] / sl[anchor, None], 1) * alignl * relcohl * valid
            right = np.minimum(or_[index] / sr[anchor, None], 1) * alignr * relcohr * valid
            source_agreement = np.clip((1 + sxl[anchor] * sxr[anchor] + syl[anchor] * syr[anchor]) * .5, .75, 1)
            endpoints = np.minimum(left.max(axis=1), right.max(axis=1))
            joint = np.zeros(anchor.size, dtype=np.float32)
            for a in range(len(offsets)):
                for b in range(max(0, a - 1), min(len(offsets), a + 2)):
                    agreement = np.clip((1 + oxl[index[:, a]] * oxr[index[:, b]] + oyl[index[:, a]] * oyr[index[:, b]]) * .5 / source_agreement, 0, 1)
                    joint = np.maximum(joint, np.minimum(left[:, a], right[:, b]) * agreement)
            sums["pairs"] += int(anchor.size)
            sums["verticalPairs" if vertical else "horizontalPairs"] += int(anchor.size)
            sums["support"] += float(joint.sum())
            sums["endpoints"] += float(endpoints.sum())
            sums["matched"] += int((joint >= .5).sum())
    n = sums["pairs"]
    return dict(
        sourceEdgeCrossingPairs=n,
        sourceEdgeVerticalSeamPairs=sums["verticalPairs"],
        sourceEdgeHorizontalSeamPairs=sums["horizontalPairs"],
        sourceEdgeContinuitySupport=sums["support"] / n if n else None,
        sourceEdgeIndependentEndpointSupport=sums["endpoints"] / n if n else None,
        sourceEdgeDisconnectedSupportGap=max(0., (sums["endpoints"] - sums["support"]) / n) if n else None,
        sourceEdgeSupportedPairFraction=sums["matched"] / n if n else None,
        sourceEdgeTolerancePixels=int(radius),
        sourceEdgeContrastThreshold=float(threshold),
    )


def diagnostic_notes(values):
    """Transparent diagnostic flags, without declaring an artistic verdict."""
    notes = []
    if values.get("sourceEdgeCrossingPairs") == 0:
        notes.append("No source-supported crossing pairs meet the fixed threshold; continuity is unavailable, not perfect.")
    elif values.get("sourceEdgeCrossingPairs", 0) > 0:
        if values["sourceEdgeContinuitySupport"] < .35:
            notes.append("Low source-relative crossing-edge support at this tolerance; intentional abstraction or contrast reduction can also cause this result.")
        if values["sourceEdgeDisconnectedSupportGap"] > .1:
            notes.append("Edge support exists on both sides of some seams but cannot form nearby, orientation-compatible endpoint pairs.")
    return notes


def main():
    from PIL import Image
    from ansi_format import parse_classic, independent_render

    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    parser.add_argument("--manifest", type=Path, default=root / "tests/fixtures/structural/manifest.json")
    parser.add_argument("--root", type=Path, default=root)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--radius", type=int, default=2)
    args = parser.parse_args()
    report = json.loads(args.report.read_text())
    fixtures = {f["id"]: f for f in json.loads(args.manifest.read_text())["fixtures"]}
    records = []
    for rec in report["records"]:
        stem = args.report.parent / rec["id"]
        config = json.loads(stem.with_suffix(".json").read_text())
        c = config["canvas"]
        ansi, png = stem.with_suffix(".ans").read_bytes(), stem.with_suffix(".png").read_bytes()
        for field, raw in (("ansiSHA256", ansi), ("pngSHA256", png)):
            if rec.get(field) and hashlib.sha256(raw).hexdigest() != rec[field]:
                raise ValueError(f"Stored {field} mismatch for {rec['id']}")
        cells = parse_classic(ansi, c["columns"], c["rows"])
        preview = Image.open(stem.with_suffix(".png")).convert("RGB")
        source_path = args.root / fixtures[rec["fixture"]]["path"]
        source_bytes = source_path.read_bytes()
        if hashlib.sha256(source_bytes).hexdigest() != rec["sourceSHA256"]:
            raise ValueError(f"Source hash mismatch for {rec['id']}")
        reference = Image.open(source_path).convert("RGB").resize(preview.size, Image.Resampling.LANCZOS)
        values = edge_continuity_metrics(np.asarray(reference), np.asarray(preview), c["cell_width"], c["cell_height"], radius=args.radius)
        notes = diagnostic_notes(values)
        bank_name = rec.get("maskBank")
        agreement = None
        if bank_name:
            with np.load(args.report.parent / bank_name, allow_pickle=False) as bank:
                if (int(bank["cell_width"]) != c["cell_width"] or int(bank["cell_height"]) != c["cell_height"]
                        or float(bank["font_size"]) != c["font_size"]):
                    raise ValueError(f"Mask geometry does not match profile for {rec['id']}")
                expected_shape = (len(bank["codes"]), c["cell_height"], c["cell_width"])
                if bank["masks"].shape != expected_shape or len(np.unique(bank["codes"])) != len(bank["codes"]):
                    raise ValueError(f"Invalid mask bank for {rec['id']}")
                masks = {int(code): mask for code, mask in zip(bank["codes"], bank["masks"])}
                # Validation occurs before coverage calculation, including when
                # a current mask bank is used to qualify an older baseline.
                rendered = independent_render(cells, masks, c["cell_width"], c["cell_height"])
                if not np.array_equal(rendered, np.asarray(preview)):
                    raise ValueError(f"Stored PNG does not match independent mask rendering for {rec['id']}")
                agreement = True
                values.update(coverage_metrics(cells, masks))
        else:
            notes.append("No actual mask bank recorded; coverage-weighted palette metrics are unavailable.")
        records.append(dict(id=rec["id"], additionalMetrics=values, diagnosticNotes=notes, independentlyVerifiedPreview=agreement))
    result = dict(schemaVersion=1, sourceReport=str(args.report), records=records,
                  notes=["Original campaign metrics are preserved in the source report.",
                         "These are independent diagnostics, not artistic scores. Source-edge support is unsigned, local and source-contrast conditioned.",
                         "Coverage weights use actual antialiased mask occupancy; they are palette contributions, not counts of distinct RGB pixels."])
    output = args.output or args.report.with_name("artwork-analysis.json")
    output.write_text(json.dumps(result, indent=2) + "\n")
    print(f"Saved {len(records)} independent artwork analyses to {output}")


if __name__ == "__main__":
    main()
