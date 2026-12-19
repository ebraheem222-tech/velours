// Lint rules for the whole repository (npm run lint). Type checking itself is `npm run typecheck`.
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/.next/**",
      "**/.next-*/**",
      "**/dist/**",
      "**/coverage/**",
      "apps/api/src/generated/**",
      ".data/**",
      "playwright-report/**",
      "test-results/**",
      "scripts/.render-tmp/**",
      "**/next-env.d.ts",
    ],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      // Unused names are errors, except deliberate placeholders that start with an underscore.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none", ignoreRestSiblings: true }],
      "no-console": ["warn", { allow: ["warn", "error"] }],
      eqeqeq: ["error", "always", { null: "ignore" }],
      "prefer-const": "error",
    },
  },
  {
    // Command-line scripts and the seed talk to the person running them.
    files: ["scripts/**", "apps/api/src/scripts/**", "apps/api/src/server.ts", "apps/api/src/worker.ts"],
    rules: { "no-console": "off" },
  },
  {
    // Tests read untyped JSON replies.
    files: ["apps/*/test/**", "packages/*/src/**/*.test.ts", "tests/**"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
  {
    files: ["**/*.cjs"],
    languageOptions: { sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
);
