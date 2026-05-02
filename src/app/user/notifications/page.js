"use client";

import React, { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { useAuth } from '@/components/providers/AuthContext';

export const runtime = 'edge';

const Notifications = dynamic(() => import('@/components/settingscomponent/Notifications'), {
    ssr: false,
    loading: () => <div className="min-h-screen bg-[#0a0a0a]" />
});

function NotificationsContent() {
    const { user } = useAuth();
    return (
        <div className='min-h-[100vh]'>
            <Notifications session={user ? { user } : null}/>
        </div>
    );
}

export default function Page() {
    return (
        <Suspense fallback={null}>
            <NotificationsContent />
        </Suspense>
    );
}