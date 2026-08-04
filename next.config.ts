import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The game is entirely client-side: a canvas, a rAF loop and static PNGs.
  // Exporting to plain HTML lets it be served from any static host.
  output: "export",
  images: { unoptimized: true },
};

export default nextConfig;
