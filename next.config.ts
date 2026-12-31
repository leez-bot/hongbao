import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingExcludes: {
    "*": ["./.venv/**/*", "./output/**/*"],
  },
};

export default nextConfig;
