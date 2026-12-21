import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

// `next dev` refuses requests from other devices unless their origin is listed.
// The phone opens the dev server at one of this computer's own LAN addresses.
const lanAddresses = Object.values(networkInterfaces())
  .flatMap((list) => list ?? [])
  .filter((address) => address.family === "IPv4" && !address.internal)
  .map((address) => address.address);

const nextConfig: NextConfig = {
  poweredByHeader: false,
  agentRules: false, // do not let `next dev` write an AGENTS.md
  allowedDevOrigins: lanAddresses,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
