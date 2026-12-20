import { defineConfig } from "@playwright/test";

// E2E on a local fork of QMS testnet. `npm run e2e` starts anvil and a build of the app pointed at it.
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 240_000,
  expect: { timeout: 60_000 },
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3200", channel: "chrome", viewport: { width: 1280, height: 900 }, screenshot: "only-on-failure" },
  webServer: [
    {
      command: "anvil --fork-url https://rpc.testnet.qms.finance --port 8546 --block-time 1 --silent",
      port: 8546,
      timeout: 120_000,
    },
    {
      command: "npx next build --turbopack && npx next start -p 3200",
      url: "http://localhost:3200",
      env: { NEXT_PUBLIC_RPC_URL: "http://127.0.0.1:8546", NEXT_DIST_DIR: ".next-e2e" },
      timeout: 300_000,
    },
  ],
});
