import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export → `web/out`, served by the FastAPI backend on port 8000.
  // The app is fully client-side (React Flow canvas), so this works as a
  // single-port production build. Dev mode (`npm run dev`) is unaffected.
  output: "export",
  trailingSlash: false,
};

export default nextConfig;
