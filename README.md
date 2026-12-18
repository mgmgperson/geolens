# GeoLens
GeoLens is an extension for **GeoGuessr** that imports finished **Classic** games into and lets you explore per-country stats on an interactive world map.

## Building
```bash
npm install
npm run build
```
You can load the entire folder as an unpacked extension in Chrome or Edge.

## GeoJSON assets
GeoJSON files are generated from [Natural Earth](https://www.naturalearthdata.com/) shapefiles stored in `src/assets/`.

**World map** (`admin0_countries_simplified.geojson`) — sovereign-state level, run from `src/assets/`:
```bash
mapshaper ne_10m_admin_0_countries/ne_10m_admin_0_countries.shp \
  -filter-fields ISO_A2,ISO_A2_EH,ISO_A3,ADM0_A3,ADMIN,NAME,GEOUNIT,SOVEREIGNT,SOV_A3,POSTAL \
  -each 'code=(ISO_A2&&ISO_A2!="-99")?ISO_A2:(ISO_A2_EH&&ISO_A2_EH!="-99")?ISO_A2_EH:ADM0_A3; name=(NAME&&NAME.length)?NAME:(ADMIN||GEOUNIT||SOVEREIGNT)' \
  -explode \
  -simplify variable keep-shapes percentage='this.area < 5e8 ? 1 : this.area < 5e9 ? 0.6 : 0.15' \
  -dissolve code multipart copy-fields=code,name,ISO_A2,ISO_A2_EH,ISO_A3,ADM0_A3,ADMIN,NAME,GEOUNIT,SOVEREIGNT,SOV_A3,POSTAL \
  -o format=geojson precision=0.00001 admin0_countries_simplified.geojson
```

The code derivation (`ISO_A2 → ISO_A2_EH → ADM0_A3`) avoids POSTAL collisions and correctly merges overseas territories with their sovereign parent (e.g. Clipperton → France, Coral Sea → Australia).

## Future Features
- Add mid-layer drill-down: countries → map units (England/Scotland within UK, etc.)
- Add Admin1-level data (US states, ceremonial counties, etc.)
- Games page: browse and review past games
- More statistical breakdowns (round breakdown views, specific guesses, etc.)
- Support for other game modes

## Academic map trivia MVP
GeoLens also has an early academic/quizbowl map pipeline under `tools/academic-map/`. It turns QBReader-style answerline input into a GeoGuessr import file plus a compact `trivia-index.min.json` asset for the extension result popup.

```bash
npm run academic:build -- --input tools/academic-map/input/topics.csv
npm run academic:test
```

The extension loads `src/assets/academic-map/trivia-index.min.json` at runtime. Pipeline caches and richer candidate metadata stay outside the Chrome extension bundle.
