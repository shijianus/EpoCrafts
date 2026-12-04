import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/play.html", destination: "/play", permanent: true },
      { source: "/design", destination: "/rules", permanent: false },
      { source: "/design.html", destination: "/rules", permanent: false },
    ];
  },
};

export default nextConfig;
