"use client";

import React, { Suspense } from 'react';
import Notifications from '@/components/settingscomponent/Notifications';
import { useAuth } from '@/components/providers/AuthContext';

function NotificationsContent() {
    const { user } = useAuth();
    // Notifications component will handle its own loading/session state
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