"""Independent metric invariants; run with python tests/artwork_metrics_test.py."""
import importlib.util
from pathlib import Path
import unittest

import numpy as np

FILE = Path(__file__).resolve().parents[1] / "scripts/qualification/analyze_artwork.py"
SPEC = importlib.util.spec_from_file_location("artwork_metrics", FILE)
metrics = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(metrics)


class CoverageTests(unittest.TestCase):
    def test_invisible_attributes_do_not_use_palette_area(self):
        cells = dict(codes=np.full((4, 4), 32), fg=np.arange(16).reshape(4, 4), bg=np.zeros((4, 4), int))
        values = metrics.coverage_metrics(cells, {32: np.zeros((8, 4))})
        self.assertLess(values["attributePaletteConcentration4"], .7)
        self.assertEqual(values["paletteCoverageConcentration4"], 1)
        self.assertEqual(values["paletteCoverageHistogram"], {"0": 1})
        self.assertEqual(values["paletteCoverageEffectiveColors"], 1)

    def test_complement_and_swapped_colors_preserve_contributions(self):
        cells = dict(codes=np.array([[219, 220]]), fg=np.array([[15, 1]]), bg=np.array([[4, 2]]))
        masks = {219: np.full(4, .8), 220: np.full(4, .35)}
        first = metrics.coverage_metrics(cells, masks)
        swapped = dict(codes=cells["codes"], fg=cells["bg"], bg=cells["fg"])
        second = metrics.coverage_metrics(swapped, {k: 1 - v for k, v in masks.items()})
        for key in ("paletteCoverageConcentration4", "paletteCoverageEntropyBits", "paletteCoverageEffectiveColors"):
            self.assertAlmostEqual(first[key], second[key], places=12)
        self.assertAlmostEqual(sum(first["paletteCoverageHistogram"].values()), 1)

    def test_missing_or_invalid_mask_is_rejected(self):
        cells = dict(codes=np.array([[32]]), fg=np.array([[7]]), bg=np.array([[0]]))
        for masks in ({}, {32: np.array([np.nan])}, {32: np.array([1.1])}):
            with self.assertRaises(ValueError):
                metrics.coverage_metrics(cells, masks)


class ContinuityTests(unittest.TestCase):
    @staticmethod
    def line(y=24):
        image = np.zeros((64, 64, 3), np.uint8)
        image[y:y + 4, :, :] = 220
        return image

    def test_connected_and_shifted_edges_retain_support(self):
        source = self.line()
        exact = metrics.edge_continuity_metrics(source, source, 16, 16)
        shifted = metrics.edge_continuity_metrics(source, self.line(25), 16, 16)
        self.assertGreater(exact["sourceEdgeCrossingPairs"], 0)
        self.assertAlmostEqual(exact["sourceEdgeContinuitySupport"], 1, places=6)
        self.assertGreater(shifted["sourceEdgeContinuitySupport"], .99)

    def test_gap_at_boundary_loses_support_without_rewarding_blankness(self):
        source = self.line()
        broken = source.copy()
        for x in (16, 32, 48):
            broken[:, x - 3:x + 3] = 0
        values = metrics.edge_continuity_metrics(source, broken, 16, 16)
        blank = metrics.edge_continuity_metrics(source, np.zeros_like(source), 16, 16)
        self.assertLess(values["sourceEdgeContinuitySupport"], .2)
        self.assertEqual(blank["sourceEdgeContinuitySupport"], 0)

    def test_independent_endpoints_do_not_imply_a_connection(self):
        source = self.line()
        displaced = np.zeros_like(source)
        for cell in range(4):
            y = 24 + (-4 if cell % 2 else 4)
            displaced[y:y + 4, cell * 16:(cell + 1) * 16] = 220
        values = metrics.edge_continuity_metrics(source, displaced, 16, 16, radius=4)
        self.assertGreater(values["sourceEdgeIndependentEndpointSupport"], .7)
        self.assertLess(values["sourceEdgeContinuitySupport"], .3)
        self.assertGreater(values["sourceEdgeDisconnectedSupportGap"], .4)

    def test_transposed_geometry_and_one_pixel_images_are_finite(self):
        source = self.line()
        horizontal = metrics.edge_continuity_metrics(source, source, 8, 16)
        rotated = np.transpose(source, (1, 0, 2))
        vertical = metrics.edge_continuity_metrics(rotated, rotated, 16, 8)
        self.assertEqual(horizontal["sourceEdgeCrossingPairs"], vertical["sourceEdgeCrossingPairs"])
        self.assertAlmostEqual(vertical["sourceEdgeContinuitySupport"], 1, places=6)
        tiny = metrics.edge_continuity_metrics(np.zeros((1, 1, 3)), np.zeros((1, 1, 3)), 1, 1)
        self.assertEqual(tiny["sourceEdgeCrossingPairs"], 0)
        self.assertIsNone(tiny["sourceEdgeContinuitySupport"])

    def test_complex_chromatic_source_identity_is_calibrated(self):
        rng = np.random.default_rng(437002)
        source = rng.integers(0, 256, (64, 64, 3), dtype=np.uint8)
        values = metrics.edge_continuity_metrics(source, source, 8, 16)
        self.assertGreater(values["sourceEdgeCrossingPairs"], 20)
        self.assertAlmostEqual(values["sourceEdgeContinuitySupport"], 1, places=6)
        self.assertAlmostEqual(values["sourceEdgeIndependentEndpointSupport"], 1, places=6)

    def test_parallel_seam_edge_and_constant_source_have_no_crossing(self):
        source = np.zeros((64, 64, 3), np.uint8)
        source[:, 16:] = 220
        parallel = metrics.edge_continuity_metrics(source, source, 16, 64)
        empty = metrics.edge_continuity_metrics(np.zeros_like(source), source, 16, 16)
        for values in (parallel, empty):
            self.assertEqual(values["sourceEdgeCrossingPairs"], 0)
            self.assertIsNone(values["sourceEdgeContinuitySupport"])

    def test_chromatic_edge_and_reversed_polarity_are_measurable(self):
        source = np.zeros((64, 64, 3), np.uint8)
        source[:24] = [170, 0, 0]
        source[24:] = [0, 50, 0]
        values = metrics.edge_continuity_metrics(source, source, 16, 16)
        self.assertGreater(values["sourceEdgeCrossingPairs"], 0)
        self.assertGreater(values["sourceEdgeContinuitySupport"], .999)
        inverse = metrics.edge_continuity_metrics(self.line(), 255 - self.line(), 16, 16)
        self.assertGreater(inverse["sourceEdgeContinuitySupport"], .999)

    def test_wrong_direction_and_invalid_inputs(self):
        source = self.line()
        wrong = np.transpose(source, (1, 0, 2))
        values = metrics.edge_continuity_metrics(source, wrong, 16, 16)
        self.assertLess(values["sourceEdgeContinuitySupport"], .2)
        with self.assertRaises(ValueError):
            metrics.edge_continuity_metrics(source, wrong, 15, 16)
        with self.assertRaises(ValueError):
            metrics.edge_continuity_metrics(source, wrong, 16, 16, radius=9)


if __name__ == "__main__":
    unittest.main()
