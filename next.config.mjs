/** @type {import('next').NextConfig} */
const nextConfig = {
  // standalone 产物供 Docker 部署（本地 next start 不受影响）
  output: "standalone",
};

export default nextConfig;
