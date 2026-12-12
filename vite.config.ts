import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Fully static: no backend, no runtime env. base './' keeps the build working
// under a GitHub Pages project path (https://user.github.io/homework-scheduler/).
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: { target: "es2022" },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    includeSource: ["src/**/*.ts"],
  },
});
