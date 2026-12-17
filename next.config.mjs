/** @type {import('next').NextConfig} */
const nextConfig = {
  // The demo is one self-contained file (public/demo.html), built by the
  // marketing site's "build:presenter". /demo is the address clients are given.
  async rewrites() {
    return [{ source: '/demo', destination: '/demo.html' }];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
      },
      {
        protocol: 'https',
        hostname: 'maps.googleapis.com',
      },
    ],
  },
};

export default nextConfig;
