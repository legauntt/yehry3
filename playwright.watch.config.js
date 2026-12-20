import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: ["watch.spec.js", "artwork-history.spec.js", "cover-art.spec.js", "music-video.spec.js"],
  workers: 1,
  timeout: 30000,
  use: {
    baseURL: "http://127.0.0.1:8193",
    headless: true,
    ...(process.env.YEHRY3_TEST_BROWSER ? { channel: process.env.YEHRY3_TEST_BROWSER } : {}),
  },
  webServer: process.env.YEHRY3_WATCH_TEST_SERVER === "external" ? undefined : {
    command: "node scripts/serve.mjs",
    env: { PORT: "8193" },
    url: "http://127.0.0.1:8193",
  },
});
