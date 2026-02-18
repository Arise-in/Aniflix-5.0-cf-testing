export const runtime = 'edge';

import { firestoreService } from "@/lib/firestoreService";

export async function generateMetadata({ params }) {
  const { username } = params;
  const profile = await firestoreService.getUserProfile(username);

  if (!profile) {
    return {
      title: "User Profile - Arise",
    };
  }

  const displayName = profile.name || profile.username || "User";
  const bio = profile.bio || `Check out ${displayName}'s anime profile on Arise!`;
  const avatar = profile.avatarURL || "https://arise.aniflix.in/ios/180.png";
  
  const ogUrl = new URL("https://arise.aniflix.in/api/og");
  ogUrl.searchParams.set("title", displayName);
  ogUrl.searchParams.set("description", bio);
  ogUrl.searchParams.set("image", avatar);
  ogUrl.searchParams.set("type", "profile");
  ogUrl.searchParams.set("username", profile.username);

  return {
    title: `${displayName} (@${profile.username}) - Arise`,
    description: bio,
    openGraph: {
      title: `${displayName} on Arise`,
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
      title: `${displayName} on Arise`,
      description: bio,
      images: [ogUrl.toString()],
    },
  };
}

export default function ProfileLayout({ children }) {
  return <>{children}</>;
}
