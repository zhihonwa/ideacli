import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/cli/main.ts"],
  format: ["esm"],
  target: "node18",
  sourcemap: true,
  dts: true,
  clean: true,
  banner: {
    js: "#!/usr/bin/env node",
  },
});
