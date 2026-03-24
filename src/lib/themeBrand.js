export const BRAND_TILE_ICON_SRC = "/windows/LargeTile.scale-100.png";
export const BRAND_WORDMARK_SRC = "/branding/aniflix.svg";
export const APPLE_TOUCH_ICON_SRC = "/ios/180.png";
export const BRAND_ICON_SRC = "/aniflix.svg";

export const THEME_ACCENTS = {
  default: { primary: "#ef4444", secondary: "#f59e0b" },
  gojo: { primary: "#00bfff", secondary: "#7dd3fc" },
  sukuna: { primary: "#ff0000", secondary: "#fb7185" },
  zenitsu: { primary: "#ffd700", secondary: "#f59e0b" },
  rose: { primary: "#f43f5e", secondary: "#fb7185" },
  solo: { primary: "#3b82f6", secondary: "#60a5fa" },
  emerald: { primary: "#10b981", secondary: "#34d399" },
  ichigo: { primary: "#f97316", secondary: "#fb923c" },
  minimal: { primary: "#ffffff", secondary: "#d4d4d8" },
};

export function getThemeAccent(theme = "default") {
  return THEME_ACCENTS[theme] || THEME_ACCENTS.default;
}

function encodeSvg(svg) {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function createBrandedMediaPlaceholder({
  theme = "default",
  variant = "poster",
  title = "ANIFLIX",
  subtitle = "WATCH . TRACK . SHARE",
} = {}) {
  const palette = getThemeAccent(theme);
  const isLandscape = variant === "landscape";
  const width = isLandscape ? 1200 : 720;
  const height = isLandscape ? 630 : 1080;
  const titleSize = isLandscape ? 70 : 84;
  const badgeWidth = isLandscape ? 248 : 236;
  const badgeHeight = isLandscape ? 56 : 60;
  const badgeX = (width - badgeWidth) / 2;
  const badgeY = isLandscape ? height * 0.22 : height * 0.2;
  const logoRadius = isLandscape ? 78 : 92;
  const logoY = isLandscape ? height * 0.48 : height * 0.45;
  const subtitleY = isLandscape ? height * 0.73 : height * 0.69;
  const footerY = isLandscape ? height * 0.82 : height * 0.78;

  return encodeSvg(`
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#06070a" />
          <stop offset="55%" stop-color="#0d1016" />
          <stop offset="100%" stop-color="#030407" />
        </linearGradient>
        <radialGradient id="glow" cx="50%" cy="26%" r="74%">
          <stop offset="0%" stop-color="${palette.primary}" stop-opacity="0.42" />
          <stop offset="55%" stop-color="${palette.secondary}" stop-opacity="0.16" />
          <stop offset="100%" stop-color="#000000" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="pill" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${palette.primary}" stop-opacity="0.92" />
          <stop offset="100%" stop-color="${palette.secondary}" stop-opacity="0.88" />
        </linearGradient>
      </defs>
      <rect width="${width}" height="${height}" rx="36" fill="url(#bg)" />
      <circle cx="${width / 2}" cy="${height * 0.28}" r="${Math.max(width, height) * 0.38}" fill="url(#glow)" />
      <rect x="24" y="24" width="${width - 48}" height="${height - 48}" rx="28" fill="none" stroke="${palette.primary}" stroke-opacity="0.12" />
      <rect x="${badgeX}" y="${badgeY}" width="${badgeWidth}" height="${badgeHeight}" rx="${badgeHeight / 2}" fill="url(#pill)" />
      <text x="${width / 2}" y="${badgeY + badgeHeight / 2 + 7}" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="${isLandscape ? 24 : 22}" font-weight="800" text-anchor="middle" letter-spacing="4">ANIFLIX</text>
      <circle cx="${width / 2}" cy="${logoY}" r="${logoRadius}" fill="${palette.primary}" fill-opacity="0.18" stroke="${palette.primary}" stroke-opacity="0.34" />
      <path d="M${width / 2 - (isLandscape ? 26 : 30)} ${logoY + (isLandscape ? 36 : 42)} L${width / 2} ${logoY - (isLandscape ? 48 : 54)} L${width / 2 + (isLandscape ? 26 : 30)} ${logoY + (isLandscape ? 36 : 42)} M${width / 2 - (isLandscape ? 16 : 19)} ${logoY + (isLandscape ? 10 : 12)} H${width / 2 + (isLandscape ? 16 : 19)}" fill="none" stroke="#ffffff" stroke-width="${isLandscape ? 16 : 18}" stroke-linecap="round" stroke-linejoin="round" />
      <text x="${width / 2}" y="${subtitleY}" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="${titleSize}" font-weight="800" text-anchor="middle" letter-spacing="${isLandscape ? 4 : 3}">${title}</text>
      <text x="${width / 2}" y="${footerY}" fill="#d4d4d8" fill-opacity="0.85" font-family="Inter, Arial, sans-serif" font-size="${isLandscape ? 24 : 26}" font-weight="600" text-anchor="middle" letter-spacing="3">${subtitle}</text>
    </svg>
  `);
}
