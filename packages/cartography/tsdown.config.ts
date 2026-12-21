import { defineConfig } from "tsdown";

// The build for npm: the ES module entries and their declarations in dist. The dependencies stay external.
export default defineConfig({
  entry: ["src/index.ts", "src/catalog.ts"],
  format: "esm",
  platform: "neutral",
  dts: true,
  outDir: "dist",
  clean: true,
});
