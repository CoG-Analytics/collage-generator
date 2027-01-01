/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  output: "export",
  images: { unoptimized: true },
  // Keep local builds at / and preserve the existing repository path for Pages.
  basePath: process.env.GITHUB_ACTIONS ? "/collage-generator" : "",
  env: { NEXT_PUBLIC_BASE_PATH: process.env.GITHUB_ACTIONS ? "/collage-generator" : "" }
};

export default nextConfig;
