# WORBY Wall Composer

A client-only React and TypeScript app for generating, editing, and exporting modular WORBY wall designs. Built with Vite; no backend or account is needed.

## Run locally

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Your current design and settings are saved in this browser's local storage.

```sh
npm test           # Generator and export checks
npm run typecheck  # Strict TypeScript checks
npm run build      # Type-check and produce static files in dist/
npm run format:check
npm run preview    # Preview the production build
```

The production HTML includes a Content Security Policy for static hosting. It permits scripts, styles, fonts, and texture requests from the app's origin, plus embedded and object-URL images for export. If your hosting service supplies the policy as an HTTP header, configure `frame-ancestors` there when you need to restrict embedding.

## Design rules

- Set the wall width and height from 1 to 20 units.
- In Balanced and Mondrian, expand **Colors → Color area limits** to set the minimum and maximum share of the total wall area for white, black, red, blue, and yellow. Percentages first round up to whole grid units, then overfull minimums are balanced by repeatedly lowering the largest count until they fit. Ties follow palette order. A fixed rule (equal minimum and maximum) stays fixed at its adjusted count: 70% white and 30% black on 256 units becomes 179 white and 77 black.
- Exactly 0% stays 0 units; positive bounds retain at least 1 unit. Maximums are also balanced when their percentage total is at most 100%, while totals above 100% keep their flexible ranges. Adjusted maximums never fall below their minimums. If the grid cannot provide one unit per positive minimum, or the maximums cannot fill the grid, the explanation shows the conflicting unit counts.
- In Balanced and Mondrian, set **Component size → Max width / Max height** independently from 1 to 5 grid units, then select **Generate** to apply them. Defaults are 4 × 4, matching the original component sizes. Smaller limits create more pieces; larger limits allow larger pieces where the layout and color budgets permit. Width is horizontal and height is vertical on the canvas, so a 2 × 5 limit also excludes 5 × 2 pieces. Limits may exceed the canvas dimensions; components always stay inside the wall.
- Choose **Balanced** for varied printable rectangles, or **Mondrian** for asymmetric rectangular fields, long black divisions, and concentrated primary-color accents. Mondrian partitions the wall before dividing its fields into printable components; the black divisions use real black components and count toward the black area rule. Both modes preserve the selected color limits and component sizes, including when those limits leave little room for their visual preferences. The app remembers these rules when you switch modes.
- Choose **Kit** and select White, Black, Red, Blue, or Yellow under **Tile kit** (on small screens, open **Tiles**). Enter exact quantities for the selected color, then switch colors to enter the rest. Each swatch shows its tile count. The sizes are 4×4, 4×3, 3×3, 4×2, 3×2, 4×1, 2×2, 3×1, 2×1, and 1×1. Each rectangle can turn 90°. For example, use ten 4×3 tiles to cover the default 12×10 canvas. Enter four for White, three for Black, and one each for Red, Blue, and Yellow. Total coverage combines all five colors and shows how many grid units are missing or in excess.
- In Kit, **Generate** searches for a layout using every tile exactly once. Matching areas alone cannot guarantee a fit. Two 2×2 tiles and a 1×1 tile total nine units, but cannot form a 3×3 square. If no layout fits, change the counts or dimensions. If the search reaches its limit, try a different seed. Both outcomes leave your current design intact.
- Kit uses the exact counts for each size and color. It keeps your percentage rules for the other modes. If you manually recolor a piece, **Kit colors changed** appears until the design matches the kit again. Generate restores the requested inventory. Texture limits still apply to whole tiles, and a warning appears if the generated texture areas miss a target. A maximum of 0% excludes a finish.
- Set **Colors → Avoid matching color neighbors** and **Textures → Avoid matching texture neighbors** independently, then **Generate**. Off uses random placement without a preference against matching neighbors; on prefers different colors or finishes on tiles sharing an edge. Corner contacts do not count. These are preferences: area limits and Mondrian's fields can still produce matching neighbors. Random placement follows the rules of the selected mode. Color avoidance defaults to on; texture avoidance defaults to off and is available when Textures is enabled. Both choices are saved on this device.
- Leave **Seed** blank to give each generated design a new readable identifier, such as `calm-maple-otter-02b3f8k9m7n1p`. The seed is shown in full below the canvas; select it to copy and reuse it. A seed reproduces a generated arrangement with the same settings and mode. Existing saved seeds are preserved.
- Turn on **Textures → Enable textures**, then **Generate** to assign each component one of ten finishes: Smooth, Hexagons, Hexagon, Dots, Carbon fiber, Brick, Isogrid, Voronoi, Weave 1, or Weave 2. With unrestricted texture limits and texture avoidance off, every finish has equal probability. Textures are independent of the five colors (50 combinations). All modes use a separate seeded texture sequence. Unrestricted limits keep the same geometry and colors when enabling textures or changing texture avoidance for a given seed. Small designs need not contain every finish.
- Expand **Textures → Texture area limits** to set each finish's minimum and maximum percentage of the canvas area. Limits use the same rounding, adjusted-unit hints, and feasibility checks as color area. Defaults of 0–100% leave every finish unrestricted; max 0% excludes a finish. In Balanced and Mondrian, generation may split a tile into smaller rectangles of the same color to meet texture limits. This can add matching color neighbors or change geometry when texture avoidance changes. Both area limits take priority over the neighbor preferences. Rules are saved and retained while textures are off; re-enable textures to apply them.
- Turning textures off immediately makes every component smooth; Undo restores the previous textures. With a textured design selected, use the component editor's **Texture** selector to change its finish independently of its color. Manual texture edits, transforms, undo, browser saves, and both image export formats preserve the component finishes. Older saved designs remain smooth.
- Use Tab to reach the preview, arrow keys to move between components, and Enter or Space to open the component editor. Escape closes the editor and returns focus to the canvas. Export and help also support keyboard navigation.
- Select a component in the preview to change its color. Manual edits can move the design outside the generation rules; the area breakdown updates to reflect the actual design.
- Use the toolbar to flip the canvas horizontally or vertically, or rotate it 90° clockwise or counterclockwise. Rotations swap the canvas dimensions and component width/height limits. These actions preserve component colors and rotate or reflect the surface texture with each component. They can be undone; saved designs and exports include the new orientation.
- Show or hide the unit grid and download the design as PNG or SVG. Filenames use the current design's seed, such as `calm-maple-otter-02b3f8k9m7n1p.png` or `.svg`, so different random designs have different filenames. Custom seeds are cleaned for safe filenames. Reusing a seed also reuses its filename. Exports keep component seams and follow the grid setting.
- At 100% zoom, the preview fills the available canvas zone as much as its proportions allow, preserves square grid units, and stays fully visible as the window, wall dimensions, or selection controls change. Zoom in up to 400% to inspect textures, and scroll inside the canvas to reach the enlarged design. Zoom out for a smaller preview; Fit or the percentage button restores 100%. Arrow keys keep the focused component in view when zoomed in. On narrow or short windows, use Rules to open the settings panel.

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

The script validates the binary meshes, projects the +Y surface in the X/Z plane, rasterizes the frontmost triangle heights, and derives neutral relief lighting. It finishes baking all 36 PNGs before replacing the files in `src/assets/textures/` and the manifest in `src/lib/texture-map-manifest.json`. The manifest records physical bounds, resolution, front coverage, and source/map SHA-256 hashes. These generated assets are checked in; Python and the source models are not needed to build or run the app.

The Mondrian mode takes its composition cues from the [Philadelphia Museum of Art's description of _Composition with Blue_](https://www.philamuseum.org/objects/53955) and [MoMA's Mondrian collection catalogue](https://www.moma.org/documents/moma_catalogue_2445_300297548.pdf): horizontal and vertical divisions, unequal rectangular fields, white space, and primary colors.
