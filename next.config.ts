import type { NextConfig } from "next";
import { networkInterfaces } from "node:os";

// Next.js 16 blocks dev resources (client JS/HMR) from origins other than
// localhost. Without this, opening the dev server via the LAN URL makes the
// pages render but leaves all buttons and search dead. Allow this machine's
// LAN addresses plus any extra origins listed in ALLOWED_DEV_ORIGINS.
const lanHosts = Object.values(networkInterfaces())
  .flat()
  .filter((i) => i && i.family === "IPv4" && !i.internal)
  .map((i) => i!.address);
const extraHosts = (process.env.ALLOWED_DEV_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const allowedDevOrigins = [...new Set(["localhost", "127.0.0.1", ...lanHosts, ...extraHosts])];

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "pdfkit"],
  allowedDevOrigins,
};

export default nextConfig;
