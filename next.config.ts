import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "@electric-sql/pglite", "bcryptjs"],
  reactStrictMode: true,
};

export default nextConfig;
