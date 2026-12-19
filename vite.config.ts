import { defineConfig } from "vite";
import { resolve } from "path";
import { mkdirSync, copyFileSync, existsSync, rmSync } from "fs";

function copyAssetsPlugin() {
  return {
    name: "copy-assets",
    buildStart() {
      rmSync(resolve(__dirname, "build"), { recursive: true, force: true });
    },
    closeBundle() {
      const outAssetsDir = resolve(__dirname, "build/assets");
      mkdirSync(outAssetsDir, { recursive: true });

      copyFileSync(
        resolve(__dirname, "src/assets/admin0_countries_simplified.geojson"),
        resolve(outAssetsDir, "admin0_countries_simplified.geojson")
      );

      copyFileSync(
        resolve(__dirname, "src/assets/geolens.png"),
        resolve(outAssetsDir, "geolens.png")
      );

      const academicMapDir = resolve(outAssetsDir, "academic-map");
      const triviaIndexSrc = resolve(__dirname, "src/assets/academic-map/trivia-index.min.json");
      if (existsSync(triviaIndexSrc)) {
        mkdirSync(academicMapDir, { recursive: true });
        copyFileSync(
          triviaIndexSrc,
          resolve(academicMapDir, "trivia-index.min.json")
        );
      }
    }
  };
}

export default defineConfig({
  build: {
    outDir: "build",
    emptyOutDir: false,
    rollupOptions: {
      input: {
        content: resolve(__dirname, "src/extension/content.ts"),
        pageHook: resolve(__dirname, "src/extension/pageHook.ts"),
        background: resolve(__dirname, "src/extension/background.ts")
      },
      output: {
        entryFileNames: "[name].js"
      }
    }
  },
  plugins: [copyAssetsPlugin()]
});
