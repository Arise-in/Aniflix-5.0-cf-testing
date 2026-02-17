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
  transpilePackages: ['@vidstack/react', 'vidstack', 'media-icons'],
  webpack(config) {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      crypto: require.resolve('crypto-browserify'),
      stream: require.resolve('stream-browserify'),
      buffer: require.resolve('buffer/'),
      http: require.resolve('stream-http'),
      https: require.resolve('https-browserify'),
      querystring: require.resolve('querystring-es3'),
    };
    // @vidstack/react is pure ESM with only an exports map (no main/module fields).
    // Cloudflare's build environment + webpack may fail to resolve it, so we alias manually.
    // "$" = exact match so CSS path imports like @vidstack/react/player/styles/* still work.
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
    return config;
  },
  images: {
    domains: [
      "s4.anilist.co",
      "artworks.thetvdb.com",
      "media.kitsu.io",
      "image.tmdb.org",
      "cdn.noitatnemucod.net",
      "img.flawlessfiles.com",
      "lh3.googleusercontent.com",
      "firebasestorage.googleapis.com",
      "i.pravatar.cc",
      "api.dicebear.com",
      "cdn.myanimelist.net",
    ],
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
if (process.env.NODE_ENV === "development") {
  (async () => {
    try {
      const {
        setupDevPlatform,
      } = await import("@cloudflare/next-on-pages/next-dev");
      setupDevPlatform();
      console.log("[Cloudflare] Dev platform initialized");
    } catch (err) {
      console.warn("[Cloudflare] Dev platform setup skipped:", err.message);
    }
  })();
}

module.exports = withPWA(nextConfig);
