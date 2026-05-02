import React from 'react';
import { getAuthSessionEdge } from '@/lib/auth-edge';
import { headers } from 'next/headers';
import Notifications from '@/components/settingscomponent/Notifications';

export const runtime = 'edge';

async function Page() {
    const reqHeaders = headers();
    const session = await getAuthSessionEdge({ headers: reqHeaders });

    return (
        <div className='min-h-[100vh]'>
            <Notifications session={session}/>
        </div>
    );
}

export default Page;