import React, { Suspense } from 'react'

function PopularContent() {
  return (
    <div>
      
    </div>
  )
}

function page() {
  return (
    <Suspense fallback={null}>
      <PopularContent />
    </Suspense>
  )
}

export default page
