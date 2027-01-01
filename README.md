# Harvest Studio

Icons for LinkExpress and Fihrist, styled in the browser and exported as files.

## The app

- Launcher, Fihrist and My icons on one screen, in English and Arabic.
- Add links: paste one or many, drop them in, or press L. Images and JSON lists work too.
- Right-click an icon, a selection or the background for quick actions. Shift and right-click opens the browser's own menu.
- Style one icon or a whole set. Undo and redo.
- Export SVG, PNG, WebP, AVIF, JPEG XL, ICO or a favicon pack per app.

## Launcher files

Export → Launcher files builds `manifest.v2.json` and its images.

- Open the current set first to keep colours set by hand.
- Set or release a colour for any app.
- Choose an icon source. Copy the pins into `config/source-pins.json` of `linkexpress` for the weekly workflow.

## Command line

```
npm run harvest -- --set launcher --links config/catalogue.json --target v4 --out out
```

`.github/workflows/harvest-icons.yml` runs it for other repositories. Sample callers are in `docs/callers`.

## Develop

```
npm install
npm run build
npm run serve
npm test
```

## Layout

| Folder | Holds |
| --- | --- |
| `app` | the screen |
| `launcher` | the worker that builds Launcher files |
| `core` | harvesting and export, shared with the command line |
| `cli` | the command line |
| `api` | the fetch proxy |
| `config` | app lists, saved icons and pins |
| `test` | the checks |
