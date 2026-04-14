export const APP_NAME = "Aniflix";
export const APP_SUPPORT_EMAIL = "aniflix.00@gmail.com";
export const APP_DISPLAY_DOMAIN = process.env.ANIFLIX_DOMAIN || "aniflix.in";

export function getAppBaseUrl() {
  return (
    process.env.ORIGIN_URL ||
    process.env.NEXTAUTH_URL ||
    process.env.AUTH_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    `https://${APP_DISPLAY_DOMAIN}`
  );
}

export function getAppHost() {
  try {
    return new URL(getAppBaseUrl()).host;
  } catch {
    return APP_DISPLAY_DOMAIN;
  }
}

export function getAppDisplayHost() {
  return getAppHost().replace(/^www\./i, "");
}
