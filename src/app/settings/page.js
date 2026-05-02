import SettingsPage from '@/components/settingscomponent/SettingsPage'
import React, { Suspense } from 'react'

function page() {
    return (
        <Suspense fallback={null}>
            <SettingsPage/>
        </Suspense>
    )
}

export default page
