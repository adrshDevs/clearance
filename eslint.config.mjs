import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "forge/src/index.ts",
    "forge/src/live.ts",
    "forge/src/graph.ts",
    "forge/src/store.ts",
    "forge/src/frontend/**",
    "forge/.agents/**",
    "public/assets/**",
    ".taste-skill/**",
  ]),
  {
    // The site pages draw the kit's UI fragments, which load their icons as plain files from /assets.
    files: ["src/app/(site)/**/*.tsx", "src/components/kit.tsx"],
    rules: { "@next/next/no-img-element": "off" },
  },
]);

export default eslintConfig;
