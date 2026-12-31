import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 原生模块和 ffmpeg 可执行文件不参与打包，运行时直接从 node_modules 加载
  serverExternalPackages: ["@napi-rs/canvas", "sharp", "ffmpeg-static"],
  outputFileTracingExcludes: {
    "*": ["./output/**/*"],
  },
  outputFileTracingIncludes: {
    "/api/**": ["./node_modules/ffmpeg-static/ffmpeg*"],
  },
};

export default nextConfig;
