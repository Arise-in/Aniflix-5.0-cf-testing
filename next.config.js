const path = require("path");

const withPWA = require("@ducanh2912/next-pwa").default({
  dest: "public",
  cacheOnFrontEndNav: true,
  aggressiveFrontEndNavCaching: true,
  reloadOnOnline: true,
  swcMinify: true,
  disable: process.env.NODE_ENV === "development",
  workboxOptions: {
    disableDevLogs: true,
  },
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  swcMinify: true,
  productionBrowserSourceMaps: false,
  compress: true,
  compiler: {
    removeConsole: process.env.NODE_ENV === "production",
  },
  experimental: {
    serverMinification: true,
    serverSourceMaps: false,
  },
  transpilePackages: ['@vidstack/react', 'vidstack', 'media-icons', 'aniflixkai', 'rpm-edge-scraper'],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer-when-downgrade" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type" },
        ],
      },
    ];
  },
  webpack(config) {
    // @vidstack/react is pure ESM with only an exports map (no main/module fields).
    const vidstackBase = path.join(__dirname, 'node_modules', '@vidstack', 'react');
    config.resolve.alias['@vidstack/react/player/layouts/default$'] = path.join(
      vidstackBase, 'prod', 'player', 'vidstack-default-layout.js'
    );
    config.resolve.alias['@vidstack/react/icons$'] = path.join(
      vidstackBase, 'prod', 'vidstack-icons.js'
    );
    config.resolve.alias['@vidstack/react$'] = path.join(
      vidstackBase, 'prod', 'vidstack.js'
    );
    // media-icons is also ESM-only with exports map
    config.resolve.alias['media-icons$'] = path.join(
      __dirname, 'node_modules', 'media-icons', 'dist', 'index.js'
    );
    // Handle ESM-style fully specified imports (.js -> .ts/.tsx/.js/.jsx)
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
    };
    // Silence dynamic require expression warnings from ably/keyv
    config.ignoreWarnings = [
      ...(config.ignoreWarnings || []),
      { message: /Critical dependency: the request of a dependency is an expression/ },
    ];
    return config;
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "s4.anilist.co" },
      { protocol: "https", hostname: "artworks.thetvdb.com" },
      { protocol: "https", hostname: "media.kitsu.io" },
      { protocol: "https", hostname: "cdn.anime-planet.com"},
      { protocol: "https", hostname: "media.kitsu.app" },
      { protocol: "https", hostname: "image.tmdb.org" },
      { protocol: "https", hostname: "cdn.noitatnemucod.net" },
      { protocol: "https", hostname: "img.flawlessfiles.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "firebasestorage.googleapis.com" },
      { protocol: "https", hostname: "i.pravatar.cc" },
      { protocol: "https", hostname: "api.dicebear.com" },
      { protocol: "https", hostname: "cdn.myanimelist.net" },
      { protocol: "https", hostname: "i.ytimg.com" },
      { protocol: "https", hostname: "a.storyblok.com" },
      { protocol: "https", hostname: "img.ani.zip" },
      { protocol: "https", hostname: "ani.zip" },
      { protocol: "https", hostname: "ani-zip.com" },
      { protocol: "https", hostname: "iili.io" },
      { protocol: "https", hostname: "i.animepahe.si" },
      { protocol: "https", hostname: "i.animepahe.pw" },
      { protocol: "https", hostname: "freeimage.host" },
      { protocol: "https", hostname: "api.aniflix.uno" },
      { protocol: "https", hostname: "flixhub.aniflix.uno" },
      { protocol: "https", hostname: "anireads.aniflix.uno" },
      { protocol: "https", hostname: "arise.aniflix.in" },
      { protocol: "https", hostname: "arise-crew.firebasestorage.app" },
    ],
      deviceSizes: [640, 768, 1024, 1280, 1536],
      imageSizes: [16, 32, 48, 64, 96],
      path: "/_next/image",
      loader: "default",
      unoptimized: true,
    },

  typescript: {
    ignoreBuildErrors: true,
  },
};

/* ──────────────────────────────────────────────
   Cloudflare Pages – Dev Platform Setup (SAFE)
   Runs ONLY in local development
────────────────────────────────────────────── */
if (
  process.env.NODE_ENV === "development" && 
  typeof window === "undefined" && 
  !process.env.CF_PAGES
) {
  (async () => {
    try {
      const {
        setupDevPlatform,
      } = await import("@cloudflare/next-on-pages/next-dev");
      setupDevPlatform();
    } catch {}
  })();
}

module.exports = withPWA(nextConfig);
