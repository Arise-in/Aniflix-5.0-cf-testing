import dynamic from 'next/dynamic';
import { Suspense } from 'react';
import BrandBufferLoader from '@/components/BrandBufferLoader';

export const runtime = 'edge';

const ProfileClient = dynamic(() => import('./ProfileClient'), {
  ssr: false,
  loading: () => <BrandBufferLoader message="Preparing profile..." />,
});

export default function UserProfilePage() {
  return (
    <Suspense fallback={<BrandBufferLoader message="Loading profile..." />}>
      <ProfileClient />
    </Suspense>
  );
}
