# Fields and layouts

Start with [foundations.js](foundations.js) and [foundations.html](foundations.html). The page owns the project editor, retained settings and contextual navigation. `folder-picker.js` owns the folder-selection workflow and lazy mock loading. Its styles stay in `folder-picker.css`.

Build from the repository root with `bun run site`. The example runs at
`/playground/foundations.html`; its public filenames are declared in
`apps/showcase/build/assets.ts`. Package imports resolve through the static
site's import map. YAML, where present, is compiled to JSON during the build.


## Toasts

`toasts.html` and `toasts.js` are the toaster's example, in the gallery as
"Toasts": variants, a loading toast with progress, `promise`, the stack and pause
while a modal dialog is open. Its public filenames are declared in
`apps/showcase/build/assets.ts`.

## Shared control states

Open `/playground/control-states.html` (also linked from Fields and layouts) to
compare native controls and Aster components. Theme and scheme switches cover
Lamplight and Harbour in light and dark. The page's own CSS only arranges samples;
control appearance comes from the library.

The control-state browser checks take screenshots at desktop
and 375px widths in Chromium, Firefox and WebKit, plus accessibility, keyboard
focus and forced-colour interaction checks. Baselines are engine- and OS-specific;
the checked-in images are from macOS. For an intentional visual change, add
`--update-snapshots`, inspect the resulting images and diff, then rerun without
that flag. New baselines require visual review before committing. Extend this
page when adding shared primitives or states; application screenshots remain
necessary for composition and layout.

## Grid at narrow widths

`responsive-grid.html` and `responsive-grid.js` set a default grid (cards) beside a
grid whose `responsive` keeps rows on a phone and freezes fewer columns as the
width shrinks. Its public filenames are declared in `apps/showcase/build/assets.ts`.

## Opening a list row

`listbox-activation.html` and `listbox-activation.js` set a listbox whose rows hold a
button, with a choice between opening a row by double-click (the default) and by one
click. Its public filenames are declared in `apps/showcase/build/assets.ts`.
