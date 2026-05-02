"use client";

import { useEffect, Suspense } from 'react';
import { useAuth } from '@/components/providers/AuthContext';
import { useRouter } from 'next/navigation';

function ProfileRedirectContent() {
  const { user, userProfile, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
        if (user) {
          const profileId = userProfile?.username || user.uid;
          const searchParams = new URLSearchParams(window.location.search);
          const tab = searchParams.get('tab');
          router.push(`/profile/${profileId}${tab ? `?tab=${tab}` : ''}`);
        } else {
        router.push('/auth/login');
      }
    }
  }, [user, userProfile, loading, router]);

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
      <div className="animate-pulse text-white">Redirecting...</div>
    </div>
  );
}

export default function ProfileRedirect() {
    return (
        <Suspense fallback={null}>
            <ProfileRedirectContent />
        </Suspense>
    )
}
