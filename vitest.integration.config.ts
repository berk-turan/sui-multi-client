import { defineConfig } from "vitest/config";

/** Runs against the public testnet endpoints: needs network access, and can be slow or flaky. */
export default defineConfig({
  test: {
    include: ["test/**/*.integration.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
