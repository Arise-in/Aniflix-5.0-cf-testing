"use client";

export const runtime = 'edge';

import { useEffect } from 'react';
import { useAuth } from '@/components/providers/AuthContext';
import { useRouter } from 'next/navigation';

export default function ProfileRedirect() {
  const { user, userProfile, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
        if (user) {
          const profileId = userProfile?.username || user.uid;
          router.push(`/profile/${profileId}`);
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
