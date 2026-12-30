import { defineConfig } from "@playwright/test";
const url = "http://127.0.0.1:3000";
export default defineConfig({
  testDir: "e2e", timeout: 90_000, workers: 1,
  use: { baseURL: url, viewport: { width: 1360, height: 860 }, timezoneId: "Asia/Dhaka", locale: "en-GB", launchOptions: { executablePath: process.env.CHROME_PATH || undefined, args: ["--no-proxy-server"] } },
  webServer: { command: "npm run db:migrate && npm run db:seed -- --reset && npm run start", url: `${url}/api/health`, reuseExistingServer: false, timeout: 60_000, env: { INSECURE_COOKIES: "true", DEMO_MODE: "true", HOSTNAME: "127.0.0.1", PORT: "3000" } },
});
