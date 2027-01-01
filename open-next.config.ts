import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Pages are rendered per request and saved by cloudflare/pages.ts, so no
// incremental cache is configured here.
export default defineCloudflareConfig();
