#!/usr/bin/env python3
"""Bake front-surface relief from the local FINE STLs, without loading meshes in-browser.

Offline requirements: numpy, numba, scipy, Pillow. Run from the repository root:
  python scripts/build-texture-maps.py
The source STLs stay local; only the PNGs and measured provenance are checked in.
"""

import argparse
import hashlib
import json
import os
import struct
import tempfile
from pathlib import Path

import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter


PITCH_MM = 70
GAP_MM = 5
PIXELS_PER_MM = 8
STL_FACE = np.dtype(
    [("normal", "<f4", (3,)), ("vertices", "<f4", (3, 3)), ("attribute", "<u2")]
)
TEXTURES = {
    "HEXAGONS": "hexagons",
    "HEXAGON": "hexagon",
    "DOTS": "dots",
    "CARBON FIBER": "carbon-fiber",
    "BRICK": "brick",
    "ISOGRID": "isogrid",
    "VORONOI": "voronoi",
    "WEAVE-1": "weave-1",
    "WEAVE-2": "weave-2",
}
SIZES = {"1x1": (1, 1), "2x1": (2, 1), "2x2": (2, 2), "3x1": (3, 1)}


@njit
def rasterize_front(triangles, width, height, width_mm, height_mm):
    """Orthographic +Y z-buffer; barycentric interpolation retains the actual relief."""
    surface = np.full((height, width), -np.inf, dtype=np.float32)
    for triangle in triangles:
        # Projected points are (right, down, toward-viewer), in millimeters.
        x0, y0, z0 = triangle[0]
        x1, y1, z1 = triangle[1]
        x2, y2, z2 = triangle[2]
        denominator = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(denominator) < 1e-12:
            continue
        left = max(0, int(np.floor(min(x0, x1, x2) / width_mm * width - 0.5)))
        right = min(width - 1, int(np.ceil(max(x0, x1, x2) / width_mm * width - 0.5)))
        top = max(0, int(np.floor(min(y0, y1, y2) / height_mm * height - 0.5)))
        bottom = min(height - 1, int(np.ceil(max(y0, y1, y2) / height_mm * height - 0.5)))
        for row in range(top, bottom + 1):
            y = (row + 0.5) * height_mm / height
            for column in range(left, right + 1):
                x = (column + 0.5) * width_mm / width
                a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / denominator
                b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / denominator
                c = 1 - a - b
                if a >= -1e-6 and b >= -1e-6 and c >= -1e-6:
                    depth = a * z0 + b * z1 + c * z2
                    if depth > surface[row, column]:
                        surface[row, column] = depth
    return surface


def read_front(path, size):
    with path.open("rb") as source:
        source.seek(80)
        count_bytes = source.read(4)
        if len(count_bytes) != 4:
            raise ValueError(f"Truncated STL: {path}")
        count = struct.unpack("<I", count_bytes)[0]
        expected_size = 84 + count * STL_FACE.itemsize
        if not 1 <= count <= 10_000_000 or os.fstat(source.fileno()).st_size != expected_size:
            raise ValueError(f"Unexpected binary STL size: {path}")
        faces = np.memmap(source, dtype=STL_FACE, mode="r", offset=84, shape=(count,))
    vertices = faces["vertices"]
    if not np.isfinite(vertices).all():
        raise ValueError(f"Nonfinite STL coordinates: {path}")
    # The authored surface is +Y, from approximately +2.7 to +4.3 mm.
    # This excludes the mounting hardware and back plane before projection.
    front = vertices[np.min(vertices[:, :, 1], axis=1) >= 2.65]
    low = vertices.min(axis=(0, 1))
    high = vertices.max(axis=(0, 1))
    projected = np.empty_like(front)
    if size == "3x1":
        # Stored portrait: rotate the *whole* front view clockwise, motif included.
        projected[:, :, 0] = front[:, :, 2] - low[2]
        projected[:, :, 1] = high[0] - front[:, :, 0]
        measured_width, measured_height = high[2] - low[2], high[0] - low[0]
    else:
        # Looking toward the exterior +Y face: right=-X and up=+Z.
        projected[:, :, 0] = high[0] - front[:, :, 0]
        projected[:, :, 1] = high[2] - front[:, :, 2]
        measured_width, measured_height = high[0] - low[0], high[2] - low[2]
    projected[:, :, 2] = front[:, :, 1]
    units = SIZES[size]
    width_mm, height_mm = (n * PITCH_MM - GAP_MM for n in units)
    if max(abs(measured_width - width_mm), abs(measured_height - height_mm)) > 0.01:
        raise ValueError(f"Unexpected physical extent in {path}")
    # Remove only STL float-rounding epsilon; the physical scale stays 70 mm/unit.
    projected[:, :, 0] *= width_mm / measured_width
    projected[:, :, 1] *= height_mm / measured_height
    surface = rasterize_front(
        projected, width_mm * PIXELS_PER_MM, height_mm * PIXELS_PER_MM,
        width_mm, height_mm,
    )
    missing = ~np.isfinite(surface)
    if missing.mean() > 0.03:
        raise ValueError(f"Front surface has unexpected gaps in {path}: {missing.mean():.3%}")
    # Only tiny bevel/corner gaps are filled. No invented pattern geometry is added.
    if missing.any():
        nearest = distance_transform_edt(missing, return_distances=False, return_indices=True)
        surface[missing] = surface[tuple(nearest[:, missing])]
    return surface, {
        "widthMm": float(measured_width),
        "heightMm": float(measured_height),
        "reliefMinMm": float(front[:, :, 1].min()),
        "reliefMaxMm": float(front[:, :, 1].max()),
        "frontCoverage": float(1 - missing.mean()),
        "triangleCount": count,
    }


def relief_image(surface):
    # Sub-pixel filtering suppresses triangle raster aliasing, not surface features.
    height = gaussian_filter(surface, sigma=0.6)
    dy, dx = np.gradient(height, 1 / PIXELS_PER_MM)
    light = np.array([-0.45, -0.55, 0.9])
    light /= np.linalg.norm(light)
    normal_length = np.sqrt(dx * dx + dy * dy + 1)
    illumination = (-dx * light[0] - dy * light[1] + light[2]) / normal_length
    delta = illumination - light[2]
    # Neutral transparent relief preserves all five base colors. Highlights remain
    # visible on black; shadows remain visible on white. Lighting is illustrative.
    highlight = delta > 0
    alpha = np.where(highlight, np.minimum(delta * 1.25, 0.5), np.minimum(-delta * 0.85, 0.6))
    rgba = np.zeros((*surface.shape, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.where(highlight[:, :, None], 255, 0)
    rgba[:, :, 3] = np.round(alpha * 255).astype(np.uint8)
    rgba[rgba[:, :, 3] == 0] = 0
    # A bounded neutral palette keeps the authored geometry practical to ship.
    # Quantization affects lighting alpha only, never texture position or scale.
    return Image.fromarray(rgba).quantize(
        colors=64, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE
    )


def sha256(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def find_sources(input_dir):
    for directory, texture in TEXTURES.items():
        sources = sorted((input_dir / directory).glob("*.stl"))
        for size in SIZES:
            matches = [p for p in sources if size in p.name.lower()]
            if len(matches) != 1:
                raise ValueError(f"Expected one {directory}/{size} source, found {len(matches)}")
            yield texture, size, matches[0]


def bake_maps(input_dir, output_dir, manifest_path):
    sources = list(find_sources(input_dir))
    output_dir.mkdir(parents=True, exist_ok=True)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)

    # Finish validating and rendering the entire pack before replacing any outputs.
    with (
        tempfile.TemporaryDirectory(dir=output_dir.parent) as temp_output,
        tempfile.TemporaryDirectory(dir=manifest_path.parent) as temp_manifest,
    ):
        stage = Path(temp_output)
        manifest = []
        for texture, size, source in sources:
            width_units, height_units = SIZES[size]
            surface, metadata = read_front(source, size)
            filename = f"{texture}-{size}.png"
            destination = stage / filename
            relief_image(surface).save(destination, optimize=True)
            manifest.append({
                "key": f"{texture}-{size}", "texture": texture,
                "widthUnits": width_units, "heightUnits": height_units,
                "pixelWidth": surface.shape[1], "pixelHeight": surface.shape[0],
                "source": source.relative_to(input_dir).as_posix(),
                "sourceSha256": sha256(source), "mapSha256": sha256(destination),
                **metadata,
            })
            print(
                f"Baked {filename}: {surface.shape[1]}×{surface.shape[0]}, "
                f"{destination.stat().st_size:,} bytes",
                flush=True,
            )
        staged_manifest = Path(temp_manifest) / manifest_path.name
        staged_manifest.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        for entry in manifest:
            filename = f"{entry['key']}.png"
            (stage / filename).replace(output_dir / filename)
        staged_manifest.replace(manifest_path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=Path("references/textures"))
    parser.add_argument("--output", type=Path, default=Path("src/assets/textures"))
    parser.add_argument("--manifest", type=Path, default=Path("src/lib/texture-map-manifest.json"))
    args = parser.parse_args()
    bake_maps(args.input, args.output, args.manifest)


if __name__ == "__main__":
    main()
