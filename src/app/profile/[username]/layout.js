import { getAppBaseUrl } from "@/lib/appIdentity";
import { getPublicUserProfile } from "@/lib/publicUserProfile";

export async function generateMetadata({ params }) {
  const { username } = params;
  const profile = await getPublicUserProfile(username);

  if (!profile) {
    return {
      title: "User Profile - Aniflix",
    };
  }

  const displayName = profile.name || profile.username || "User";
  const profileUsername = profile.username || username;
  const bio = profile.bio || `Check out ${displayName}'s anime profile on Aniflix!`;
  const avatar = profile.avatarURL || `${getAppBaseUrl()}/ios/180.png`;
  const banner = profile.bannerURL || "";
  const stats = profile.stats || {};

  const ogUrl = new URL("/api/og", getAppBaseUrl());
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
    title: `${displayName} (@${profileUsername}) - Aniflix`,
    description: bio,
    openGraph: {
      title: `${displayName} on Aniflix`,
      description: bio,
      images: [
        {
          url: ogUrl.toString(),
          width: 1200,
          height: 630,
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
