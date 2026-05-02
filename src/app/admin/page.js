"use client";



import React from 'react';
import AdminDashboard from '@/components/admin/AdminDashboard';

import { Suspense } from 'react';

export default function AdminPage() {
  return (
    <Suspense fallback={null}>
      <AdminDashboard />
    </Suspense>
  );
}

