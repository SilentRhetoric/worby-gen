# WORBY Wall Composer

A client-only React and TypeScript app for generating, editing, and exporting modular WORBY wall designs. Built with Vite; no backend or account is needed.

## Run locally

Use Node.js 22.12 or newer.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Your current design and settings are saved in this browser's local storage.

```sh
npm test           # Generator and export checks
npm run typecheck  # Strict TypeScript checks
npm run build      # Type-check and produce static files in dist/
npm run preview    # Preview the production build
```

## Design rules

- Set the wall width and height from 1 to 20 units.
- Use white, black, red, blue, and yellow. Each color has a minimum and maximum share of the total wall area. Percentages first round up to whole grid units, then overfull minimums are balanced by repeatedly lowering the largest count until they fit. Ties follow palette order. A fixed rule (equal minimum and maximum) stays fixed at its adjusted count: 70% white and 30% black on 256 units becomes 179 white and 77 black.
- Exactly 0% stays 0 units; positive bounds retain at least 1 unit. Maximums are also balanced when their percentage total is at most 100%, while totals above 100% keep their flexible ranges. Adjusted maximums never fall below their minimums. If the grid cannot provide one unit per positive minimum, or the maximums cannot fill the grid, the explanation shows the conflicting unit counts.
- Set **Component size → Max width / Max height** independently from 1 to 5 grid units, then select **Generate** to apply them. Defaults are 4 × 4, matching the original component sizes. Smaller limits create more pieces; larger limits allow larger pieces where the layout and color budgets permit. Width is horizontal and height is vertical on the canvas, so a 2 × 5 limit also excludes 5 × 2 pieces. Limits may exceed the canvas dimensions; components always stay inside the wall.
- Choose **Balanced** to spread colors across varied rectangles with fewer same-color neighbors, or **Mondrian** for asymmetric rectangular fields, long black divisions, and concentrated primary-color accents. Mondrian partitions the wall before dividing its fields into printable components; the black divisions use real black components and count toward the black area rule. Both modes preserve the selected color limits and component sizes, including when those limits leave little room for their visual preferences. Changing modes does not change your rules.
- A seed reproduces a generated arrangement with the same settings and mode. Existing saved designs use Balanced.
- Turn on **Component size → Textures**, then **Generate** to assign each component one of ten finishes with equal probability: Smooth, Hexagons, Hexagon, Dots, Carbon fiber, Brick, Isogrid, Voronoi, Weave 1, or Weave 2. Textures are independent of the five colors (50 combinations), color-area rules, and component sizes. Both generation modes use a separate seeded texture sequence, so enabling textures keeps the same geometry and colors for a given seed. Small designs need not contain every finish.
- Turning textures off immediately makes every component smooth; Undo restores the previous textures. With a textured design selected, use the component editor's **Texture** selector to change its finish independently of its color. Manual texture edits, transforms, undo, browser saves, and both image export formats preserve the component finishes. Older saved designs remain smooth.
- Use Tab to reach the preview, arrow keys to move between components, and Enter or Space to open the component editor. Escape closes the editor and returns focus to the canvas. Export and help also support keyboard navigation.
- Select a component in the preview to change its color. Manual edits can move the design outside the generation rules; the area breakdown updates to reflect the actual design.
- Use the toolbar to flip the canvas horizontally or vertically, or rotate it 90° clockwise or counterclockwise. Rotations swap the canvas dimensions and component width/height limits. These actions preserve component colors and rotate or reflect the surface texture with each component. They can be undone; saved designs and exports include the new orientation.
- Show or hide the unit grid and download the design as PNG or SVG. Exports keep component seams and follow the grid setting.
- The preview automatically fits the available width and height, preserves square grid units, and stays fully visible as the window, wall dimensions, or selection controls change. Zoom out for a smaller preview; Fit or the percentage button restores the largest fully visible size. The app has no scrollbars. On narrow or short windows, use Rules to open the settings panel.

The app makes composition plans. Custom components and manufacturing files must be created separately.

References: [WORBY on MakerWorld](https://makerworld.com/en/models/2659800-worby-wall-organizer-with-red-blue-and-yellow#profileId-2943677) and [WORBY Studio](https://theworby.com).

## Texture geometry and scale

The texture catalogue and relief maps come from [Smilios's WORBY FINE Texture Pack](https://makerworld.com/en/models/2751300-worby-fine-texture-pack-all-sizes). All 36 supplied STL surfaces are projected from their actual front geometry into transparent light/shadow maps. Their measured face dimensions establish a **70 mm grid pitch and 5 mm gap**: a component spanning `n` units has a face of `70n − 5` mm. Canvas seams, texture mapping, swatches, and exports use this same scale.

The 1×1, 2×1, 2×2, and 3×1 shapes use their matching source map; portrait versions rotate the complete map. The 3×1 source files are stored vertically and are normalized to horizontal, including the motif's orientation. Other sizes repeat a mirrored interior crop of the 2×2 surface at its original millimeter scale. This extends the measured texture without stretching it or repeating the part's perimeter frame. Those larger surfaces are extrapolations, not matching manufacturing files.

The maps sample the mesh at 8 pixels/mm; illustrative lighting and a compact transparent palette keep relief visible on all five colors. Texture positions and spacing come from geometry. Maps load from the app only when displayed; exports embed the required PNG data so SVG and PNG downloads remain self-contained. Raw STLs stay local and are not shipped to the browser. Surface maps use a fixed front-view orientation until the component is rotated or flipped.

### Rebuilding the maps

Keep the downloaded pack's folder names and STL filenames under `references/textures/` (ignored by Git). In a Python environment, install the offline tooling and run:

```sh
python -m pip install -r scripts/requirements-textures.txt
python -m unittest discover -s scripts -p 'test_*.py'
python scripts/build-texture-maps.py
```

The script validates the binary meshes, projects the +Y surface in the X/Z plane, rasterizes the frontmost triangle heights, and derives neutral relief lighting. It writes 36 PNGs to `src/assets/textures/` and records physical bounds, resolution, front coverage, and source/map SHA-256 hashes in `src/lib/texture-map-manifest.json`. These generated assets are checked in; Python and the source models are not needed to build or run the app.

The Mondrian mode takes its composition cues from the [Philadelphia Museum of Art's description of _Composition with Blue_](https://www.philamuseum.org/objects/53955) and [MoMA's Mondrian collection catalogue](https://www.moma.org/documents/moma_catalogue_2445_300297548.pdf): horizontal and vertical divisions, unequal rectangular fields, white space, and primary colors.
