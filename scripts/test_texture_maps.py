"""Small geometry checks for the offline baker; no downloaded STLs are required."""

import importlib.util
import struct
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np


spec = importlib.util.spec_from_file_location(
    "texture_baker", Path(__file__).with_name("build-texture-maps.py")
)
baker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(baker)


def write_stl(path, vertices):
    with path.open("wb") as target:
        target.write(bytes(80))
        target.write(struct.pack("<I", len(vertices)))
        for triangle in vertices:
            target.write(struct.pack("<12fH", 0, 0, 0, *triangle.flatten(), 0))


class TextureGeometryTests(unittest.TestCase):
    def test_barycentric_pixel_centers_winding_and_frontmost_depth(self):
        # Known plane: depth = 2 + x + 2*y, split along its diagonal.
        corners = np.array([[0, 0, 2], [1, 0, 3], [1, 1, 5], [0, 1, 4]], dtype=np.float32)
        triangles = corners[[[0, 1, 2], [0, 2, 3]]]
        expected = [[2.75, 3.25], [3.75, 4.25]]
        np.testing.assert_allclose(baker.rasterize_front(triangles, 2, 2, 1, 1), expected)
        np.testing.assert_allclose(baker.rasterize_front(triangles[:, ::-1], 2, 2, 1, 1), expected)
        behind = triangles.copy()
        behind[:, :, 2] -= 10
        np.testing.assert_allclose(
            baker.rasterize_front(np.concatenate([triangles, behind]), 2, 2, 1, 1), expected
        )

    def test_front_projection_uses_physical_extent_and_correct_view_direction(self):
        # A source +Y face rises toward +X, so its front-view right edge is lower.
        corners = np.array([
            [-32.5, 2.7, -32.5], [32.5, 4.3, -32.5],
            [32.5, 4.3, 32.5], [-32.5, 2.7, 32.5],
        ], dtype=np.float32)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "plane.stl"
            write_stl(path, corners[[[0, 1, 2], [0, 2, 3]]])
            surface, metadata = baker.read_front(path, "1x1")
        self.assertEqual(surface.shape, (520, 520))
        self.assertEqual(metadata["widthMm"], 65)
        self.assertEqual(metadata["heightMm"], 65)
        self.assertGreater(surface[200, 0], surface[200, -1])
        self.assertAlmostEqual(float(surface[200, 0]), 4.3 - 1.6 * 0.0625 / 65, places=5)

    def test_portrait_three_by_one_rotates_the_whole_surface_clockwise(self):
        corners = np.array([
            [-32.5, 2.7, -102.5], [32.5, 2.7, -102.5],
            [32.5, 4.3, 102.5], [-32.5, 4.3, 102.5],
        ], dtype=np.float32)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "portrait.stl"
            write_stl(path, corners[[[0, 1, 2], [0, 2, 3]]])
            surface, metadata = baker.read_front(path, "3x1")
        self.assertEqual(surface.shape, (520, 1640))
        self.assertEqual(metadata["widthMm"], 205)
        self.assertEqual(metadata["heightMm"], 65)
        self.assertLess(surface[200, 0], surface[200, -1])
        self.assertAlmostEqual(float(surface[200, 0]), 2.7 + 1.6 * 0.0625 / 205, places=5)

    def test_flat_surface_has_no_relief_ink(self):
        image = baker.relief_image(np.full((16, 16), 2.7, dtype=np.float32)).convert("RGBA")
        self.assertEqual(np.array(image)[:, :, 3].max(), 0)

    def test_truncated_mesh_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "truncated.stl"
            path.write_bytes(bytes(80) + struct.pack("<I", 1))
            with self.assertRaisesRegex(ValueError, "Unexpected binary STL size"):
                baker.read_front(path, "1x1")

    def test_late_mesh_failure_leaves_previous_maps_and_manifest_intact(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / "input" / "DOTS"
            source.mkdir(parents=True)
            (source / "dots-1x1.stl").write_bytes(b"fixture")
            (source / "dots-2x1.stl").write_bytes(b"fixture")
            output = root / "output"
            output.mkdir()
            previous_map = output / "dots-1x1.png"
            previous_map.write_bytes(b"previous map")
            manifest = root / "manifest.json"
            manifest.write_text("previous manifest", encoding="utf-8")

            surface = np.full((2, 2), 2.7, dtype=np.float32)
            with (
                patch.object(baker, "TEXTURES", {"DOTS": "dots"}),
                patch.object(baker, "SIZES", {"1x1": (1, 1), "2x1": (2, 1)}),
                patch.object(baker, "read_front", side_effect=[(surface, {}), ValueError("Invalid mesh")]),
                self.assertRaisesRegex(ValueError, "Invalid mesh"),
            ):
                baker.bake_maps(root / "input", output, manifest)

            self.assertEqual(previous_map.read_bytes(), b"previous map")
            self.assertEqual(list(output.iterdir()), [previous_map])
            self.assertEqual(manifest.read_text(encoding="utf-8"), "previous manifest")


if __name__ == "__main__":
    unittest.main()
