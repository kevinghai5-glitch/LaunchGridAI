/** @type {import('next').NextConfig} */
const nextConfig = {
  // Going back to a page shows it as it is now. By default the browser keeps a
  // page for 30 seconds, so a box ticked on one pipeline tab looked unticked
  // after a visit to another tab.
  experimental: { staleTimes: { dynamic: 0 } },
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
