import { getAppBaseUrl } from "@/lib/appIdentity";
import { getPublicUserProfile } from "@/lib/publicUserProfile";
import { headers } from "next/headers";
import { BRAND_TILE_ICON_SRC } from "@/lib/themeBrand";

export const runtime = "edge";

function getRequestBaseUrl() {
  try {
    const requestHeaders = headers();
    const host =
      requestHeaders.get("x-forwarded-host") ||
      requestHeaders.get("host");
    const protocol =
      requestHeaders.get("x-forwarded-proto") ||
      (host?.includes("localhost") ? "http" : "https");

    if (host) {
      return `${protocol}://${host}`;
    }
  } catch {
    // Fall through to the configured base URL when request headers are unavailable.
  }

  return getAppBaseUrl();
}

export async function generateMetadata({ params }) {
  const { username } = params;
  const profile = await getPublicUserProfile(username);
  const requestBaseUrl = getRequestBaseUrl();

  if (!profile) {
    return {
      title: "User Profile - Aniflix",
    };
  }

  const displayName = profile.name || profile.username || "User";
  const profileUsername = profile.username || username;
  const bio = profile.bio || `Check out ${displayName}'s anime profile on Aniflix!`;
  const avatar = profile.avatarURL || `${requestBaseUrl}${BRAND_TILE_ICON_SRC}`;
  const banner = profile.bannerURL || "";
  const stats = profile.stats || {};
  const canonicalUrl = new URL(`/profile/${profileUsername}`, requestBaseUrl);

  const ogUrl = new URL("/api/og", requestBaseUrl);
  ogUrl.searchParams.set("title", displayName);
  ogUrl.searchParams.set("description", bio);
  ogUrl.searchParams.set("image", avatar);
  if (banner) ogUrl.searchParams.set("banner", banner);
  ogUrl.searchParams.set("type", "profile");
  ogUrl.searchParams.set("username", profileUsername);
  ogUrl.searchParams.set("role", profile.role || "user");
  ogUrl.searchParams.set("verified", profile.isVerified ? "1" : "0");
  ogUrl.searchParams.set("points", String(profile.points ?? profile.tokens ?? stats.points ?? 0));
  ogUrl.searchParams.set("followers", String(stats.followersCount || 0));
  ogUrl.searchParams.set("following", String(stats.followingCount || 0));
  ogUrl.searchParams.set("referrals", String(stats.referralCount || 0));
  if (profile.studioName) ogUrl.searchParams.set("studio", profile.studioName);
  if (profile.crewId) ogUrl.searchParams.set("crew", profile.crewId);

  return {
    metadataBase: new URL(requestBaseUrl),
    title: `${displayName} (@${profileUsername}) - Aniflix`,
    description: bio,
    alternates: {
      canonical: canonicalUrl.toString(),
    },
    openGraph: {
      type: "profile",
      url: canonicalUrl.toString(),
      title: `${displayName} on Aniflix`,
      description: bio,
      images: [
        {
          url: ogUrl.toString(),
          width: 1200,
          height: 630,
          alt: `${displayName} on Aniflix`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${displayName} on Aniflix`,
      description: bio,
      images: [ogUrl.toString()],
    },
  };
}

export default function ProfileLayout({ children }) {
  return <>{children}</>;
}