import { defineConfig, devices } from "@playwright/test";

// Local-only E2E: `npm run test:e2e`. Not part of `npm test`, `npm run build` or CI.
const PORT = 3123;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npm start -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    // Tests never touch the shared Supabase data, real money or real email, whatever .env.local says. Blank wins over the file.
    env: { NEXT_PUBLIC_SUPABASE_URL: " ", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: " ", PAYMONGO_SECRET_KEY: " ", BREVO_API_KEY: " ", MAIL_FROM_ADDRESS: " " },
    timeout: 300_000,
  },
});
