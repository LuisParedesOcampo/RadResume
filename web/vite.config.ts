import { defineConfig } from "vite";
import { aboutHtml } from "./src/about";

export default defineConfig({
  // Preact's JSX runtime, no plugin needed
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
  plugins: [{
    name: "about-section",
    transformIndexHtml: (html) => html.replace(/<!-- about:.*?-->/, () => aboutHtml()),
  }],
});
