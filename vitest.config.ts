import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

const projectRoot = fileURLToPath(new URL(".", import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      "@": projectRoot,
    },
  },
  test: {
    setupFiles: ["./vitest.setup.ts"],
    reporters: ["default", ["junit", { outputFile: "reports/junit-frontend.xml" }]],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "html"],
      reportsDirectory: "reports/coverage",
      include: ["lib/**", "components/**", "app/**"],
      exclude: [
        "components/ui/**",
        "**/*.d.ts",
        "**/*.test.ts",
        "**/*.test.tsx",
      ],
      thresholds: {
        lines: 60,
        branches: 50,
        functions: 60,
        statements: 60,
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: "app-components",
          include: [
            "app/**/*.test.ts",
            "app/**/*.test.tsx",
            "components/**/*.test.ts",
            "components/**/*.test.tsx",
          ],
          environment: "jsdom",
        },
      },
      {
        extends: true,
        test: {
          name: "lib",
          include: ["lib/**/*.test.ts", "lib/**/*.test.tsx"],
          exclude: ["lib/hooks.test.ts"],
          environment: "node",
        },
      },
      {
        extends: true,
        test: {
          name: "lib-hooks",
          include: ["lib/hooks.test.ts"],
          environment: "jsdom",
        },
      },
    ],
  },
})
