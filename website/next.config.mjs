/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static HTML export: the whole site is prerendered and served from a CDN.
  output: "export",
  images: { unoptimized: true },
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
