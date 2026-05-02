import dynamic from 'next/dynamic';
import React, { Suspense } from 'react';

const SettingsPage = dynamic(() => import('@/components/settingscomponent/SettingsPage'), {
    ssr: false,
    loading: () => <div className="min-h-screen bg-[#0a0a0a]" />
});

export default function page() {
    return (
        <Suspense fallback={null}>
            <SettingsPage/>
        </Suspense>
    )
}
