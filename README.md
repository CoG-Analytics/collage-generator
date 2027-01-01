# CoG Design Studio

A photo collage editor for scrapbooks and prints. Open [CoG Design Studio](https://cog-analytics.github.io/collage-generator/) or use the offline edition. New projects start with one blank print. Choose **Projects → Open sample project** to explore an example.

## Open the offline edition

Open `offline/CoG Design Studio.html` in a desktop browser. The HTML file includes the app, sample photos, fonts, HEIC decoder and export tools. To rebuild it after source changes, run `npm run offline`. If the previous offline file exists, the build updates it in place too, so existing bookmarks still work.

Projects and original photos are saved in the current browser's IndexedDB. Saved layouts and favorites use local storage. Keep your original photos. Clearing site data, using private browsing, moving the offline file or switching browsers or origins can affect access to saved projects. Moving the HTML file does not move your projects.

## How a collage works

A project contains a photo library and an ordered set of prints.

| Item | What it owns |
| --- | --- |
| Photo | One original in the library. It can be used any number of times. |
| Print | A canvas with a paper size, paper color, border, gap and an arrangement of frames. |
| Frame | A position, size, stacking order and clipping mask. It holds one photo or stays empty. A rectangle is the default frame. |
| Placement | One use of a photo, with its own crop, zoom, rotation and flips. Two placements of the same original can look different. |
| Layout | The print’s arrangement of frames. Presets and custom layouts use the same geometry. Saving a layout copies its frames, grid groups, paper size and spacing. Photos, crops and paper color stay with the print. |

The print owns its layout even if a saved copy is renamed or deleted. Replacing or swapping photos keeps the destination frames in place. Changing a frame leaves the original in Photos untouched.

## Edit a layout

- Choose **Layout → Edit** to change the current print's frames. On a phone, tap **Layouts → Edit**. Use **View all → Create custom** for an empty canvas.
- **View all** keeps the filters above the scrolling results. **Custom** shows layouts saved in this browser. Use the heart next to a preset or a custom layout to put it in **Favorites** and the sidebar.
- Drag a frame from **Add frame** onto the canvas, or click, tap or press Enter to add it. On a phone, swipe across the frames to browse. Search and categories narrow the choices. **Change frame** replaces the selected mask. The editor shows just the frames. Return to the print to see photos and paper color.
- **Grid** repeats the selected frame within its visible bounds. Choose up to six columns and six rows. The cells keep the mask, rotation and gap. On the print, the original photo stays in the first cell and the new cells start empty. Each cell accepts its own photo.
- Move or resize the grid as one object. In its settings, adjust **Columns** or **Rows** with the + and − buttons or type a number. Columns change at the right edge and rows at the bottom. The grid keeps its size and position. Restoring a row or column brings back its photos and crops.
- Choose **Separate frames** to edit each frame independently. The frames stay in place. **Undo** restores the grid.
- On an empty canvas, **Grid** fills the printable area. To rebuild an existing layout, choose **Grid → Whole layout**. To recreate **Large left**, start with two columns, choose **Separate frames**, select the right frame and use **Grid** to give it two rows.
- **Duplicate frame** and **Duplicate grid** copy the selected arrangement with empty frames. Each print supports up to 100 frames. Drag to position, resize with the handles, or enter **Width**, **Height**, **Left** and **Top** in inches. The arrow keys move the selection by 0.01 in, or 0.1 in with Shift.
- A double arrow on a shared edge resizes adjoining frames together. A corner resizes just the selected frame. **Gap** controls the space between adjoining frames. **Border** controls the margin around the print.
- When frames overlap, use **Bring forward** or **Send backward**. The frame number menu also selects covered frames. To favorite a mask, choose **Change frame**, select the mask and click the heart.
- Edit the suggested name in the header or keep it. **Done** saves the layout in **Custom** and applies it to the current print as one undoable change. Editing an existing custom layout updates that entry. Other prints retain their own copies. **Cancel** discards a draft. On different paper sizes you can fit the layout to the current print or use its saved size.

## Print

- **Add photos**, a drop onto Photos, or a paste adds originals to the library and leaves every print alone. Dropping one file directly into a frame places it there. Identical files share a thumbnail.
- **Unused** shows photos with no visible placements anywhere in the project. **All** shows a check for a single use and a count for repeated uses. The same filters are available when choosing a photo for a frame.
- Pick a layout and choose **Autofill** to place unused photos in library order into the current print’s empty frames. If more photos remain, choose between filling just this print and adding a specific number of prints with the same settings. Undo reverses the whole batch.
- The first fill uses the blank starter. If you set up the template on a separate print, Autofill removes the untouched starter and preserves custom or manually added blanks.
- Choose **Add print** beside the thumbnails for a blank print with the current settings. Use the trash button next to the print counter to delete the current print. The last print stays in place. **Undo** restores a deleted print. Right-click a thumbnail or use **More print tools** to duplicate or delete a print.
- Each print has its own layout, size, spacing and paper color. Smaller layouts hide extra positions on that print. Choose a larger layout to bring back the photos and crops. Presets always start with rectangular frames. Choose a custom layout again to restore its masks and frame rotations. Hidden positions are saved with the project and excluded from usage counts and exports.
- Choose a paper size up to 12 × 12 inches. Use the photo size tab for exact cutouts, including two 3 × 4 or four 2 × 3 photos on a 4 × 6 print. This centers the photos with no gaps. Changing the layout or spacing switches back to flexible sizing.
- **Gap** goes up to a quarter of the shorter paper edge. Dense layouts and wide borders can reduce the maximum to leave room for every photo.
- Drag a thumbnail from **Photos** onto a frame to place a copy. You can also select a thumbnail, choose **Place** and click a frame. Each copy has an independent crop. Replacing a photo keeps the frame and leaves the original in the library.
- Select a thumbnail or its ×2 badge to see all its uses on the print and in the strip below. The arrows beside the count visit prints using that photo. Press Escape to exit.
- Drag a photo to crop it. Hover or tap to reveal the grip, then drag it onto another photo on the same print to swap them. You can also tap the grip and then the other photo. Right-click or press Shift+F10 for more actions. Undo and redo work with Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z.
- Select a photo and open **Frame**. Search, browse categories or save favorites with the heart. Drag or zoom in the preview, then choose **Apply**. The optional checkbox applies the frame across all occupied positions and preserves each photo's individual crop. Choose **Rectangle** for a plain frame.
- Use **Rotate frame** in the layout editor to turn a frame in quarter turns. The rotate arrows on a selected photo turn just that placement. Replacing a photo leaves the frame rotation intact.
- A frame clips its photo to reveal the paper or any photos underneath. Drag a side handle or change just **Width** or **Height** to stretch a frame. The photo keeps its proportions. Choose **Lock proportions** to resize both dimensions together, or hold Shift while dragging. Print guides show the framed dimensions.
- JPG and PNG exports have 300 pixels per inch. Multi-print downloads use ZIP. PDFs use physical page dimensions. Print at actual size (100%) and disable automatic cropping for cutouts.
- Guides and empty-slot icons stay out of the download. Empty frames leave any photos beneath them visible.
- JPG, PNG, WebP, HEIC and HEIF files are accepted up to 50 MiB each. The browser uses a bundled decoder for HEIC/HEIF when needed. Device memory, codec support and local storage affect batch limits.

## Local development

Use Node.js 22 or 24 and npm. On Windows, run `npm.cmd` if PowerShell blocks the npm script.

```sh
npm ci
npm run dev
```

Open [127.0.0.1:3000](http://127.0.0.1:3000) for development. The static and offline builds share the same editor, layout geometry and export code.

```sh
npm run build
npm run offline
npm start
```

The local preview serves only the generated `out/` directory over loopback. To change the preview port, set the `PORT` environment variable. Build outputs are ignored by Git.

## GitHub Pages

The Pages workflow builds the static site on pushes to `main`. With `GITHUB_ACTIONS=true`, both Next.js and the editor resolve assets under `/collage-generator`. Local builds use the root path. The workflow publishes only `out/`. Browser storage is separate for the hosted site, local preview and offline file.

## Brand assets

The [CoG mark](public/mark.svg) and [eight-tooth gear](app/icon.svg) use the geometry and colors from AYCoG's round 6 brand kit. Run `npm run brand` to regenerate both SVGs from [the drawing](scripts/brand.mjs). The browser and offline editions use the same pair.

## Verification

```sh
npm run typecheck
npm test
npm run test:browser
```

Run both builds before browser tests. Playwright uses installed Chrome on Windows and Chromium elsewhere. For other engines, install the corresponding Playwright browser and set `PW_ENGINE` to `firefox` or `webkit`. Browser tests use an isolated profile and a local preview on port 3117.

See [CREDITS.md](CREDITS.md) for sample photos. The [original brief](scrapbook-collage-generator-prd.md) describes the earlier prototype.
