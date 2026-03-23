import LoginClient from './LoginClient';
import { getAppBaseUrl } from '@/lib/appIdentity';

export const runtime = 'edge';

export async function generateMetadata({ searchParams }) {
  const ref = searchParams.ref;
  const baseUrl = getAppBaseUrl();
  
  let ogUrl = `${baseUrl}/api/og?type=default`;
  let title = "Login | Aniflix";
  let description = "Join Aniflix to track, watch, and share your anime journey.";

  if (ref) {
    try {
      // Fetch referrer info via Firestore REST API (server-side friendly)
      const projectId = "arise-crew";
      const response = await fetch(
        `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'users' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'username' },
                  op: 'EQUAL',
                  value: { stringValue: ref.toLowerCase() }
                }
              },
              limit: 1
            }
          }),
          next: { revalidate: 3600 } // Cache for 1 hour
        }
      );

      const data = await response.json();
      
      if (data && data[0] && data[0].document) {
        const fields = data[0].document.fields;
        const username = fields.username?.stringValue || ref;
        const displayName = fields.name?.stringValue || username;
        const avatar = fields.avatarURL?.stringValue || '';
        
        title = `${displayName} invited you to Aniflix`;
        description = `@${username} wants you to join the Aniflix community. Sign up now to start your anime journey!`;
        
        const params = new URLSearchParams({
          type: 'referral',
          username: username,
          displayName: displayName,
          avatar: avatar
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
  return <LoginClient />;
}
