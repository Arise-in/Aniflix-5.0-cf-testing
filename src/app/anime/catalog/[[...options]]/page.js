import React from 'react'

export const runtime = 'edge';

import Catalog from '@/components/catalogcomponent/Catalog'

export async function generateMetadata({ params }) {
  return {
    title: "Airin - Catalog",
    openGraph: {
      title: "Airin - Catalog",
    },
    twitter: {
      card: "summary",
      title: "Airin - Catalog",
    },
  }
}

function page({searchParams}) {
  return (
    <div>
        <div className='max-w-[94%] xl:max-w-[88%] mx-auto mt-[70px]'>
        <Catalog searchParams={searchParams}/>
        </div>
    </div>
  )
}

export default page
