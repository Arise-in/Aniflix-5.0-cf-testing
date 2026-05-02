import LoginClient from './LoginClient';
import { getAppBaseUrl } from '@/lib/appIdentity';
import { getPublicUserProfile } from '@/lib/publicUserProfile';
import { Suspense } from 'react';

export const runtime = 'edge';

export async function generateMetadata({ searchParams }) {
  const ref = searchParams.ref;
  const baseUrl = getAppBaseUrl();
  
  let ogUrl = `${baseUrl}/api/og?type=default`;
  let title = "Login | Aniflix";
  let description = "Join Aniflix to track, watch, and share your anime journey.";

  if (ref) {
    try {
      const profile = await getPublicUserProfile(ref);
      
      if (profile) {
        const username = profile.username || ref;
        const displayName = profile.name || profile.displayName || username;
        const avatar = profile.avatarURL || '';
        const stats = profile.stats || {};
        
        title = `${displayName} invited you to Aniflix`;
        description = `@${username} wants you to join the Aniflix community. Sign up now to start your anime journey!`;
        
        const params = new URLSearchParams({
          type: 'referral',
          username: username,
          displayName: displayName,
          avatar: avatar,
          verified: profile.isVerified ? '1' : '0',
          role: profile.role || 'user',
          referrals: String(stats.referralCount || 0),
          points: String(profile.points ?? profile.tokens ?? stats.points ?? 0),
        });
        ogUrl = `${baseUrl}/api/og?${params.toString()}`;
      }
    } catch (error) {
      console.error("Error fetching referrer metadata:", error);
    }
  }

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [
        {
          url: ogUrl,
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogUrl],
    },
  };
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginClient />
    </Suspense>
  );
}
