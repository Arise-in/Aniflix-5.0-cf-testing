"use client"

export const runtime = 'edge';

import React from 'react';
import Navbarcomponent from "@/components/navbar/Navbar";

export default function FeedbackAdminPage() {
    return (
        <div className="min-h-screen bg-[#0a0a0a] text-white">
            <div className="h-16">
                <Navbarcomponent />
            </div>
            <main className="mx-auto w-[94%] lg:w-[85%] xl:w-[75%] py-12">
                <h1 className="text-4xl font-extrabold tracking-tight bg-gradient-to-r from-purple-400 to-purple-600 bg-clip-text text-transparent mb-4">
                    Feedback Dashboard
                </h1>
                <p className="text-zinc-400 mb-8">
                    Feedback submissions are now handled via Formspree. View and manage all submissions on the Formspree dashboard.
                </p>
                <a
                    href="https://formspree.io/f/mdoqwvbv"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-6 py-3 bg-purple-600 hover:bg-purple-700 rounded-lg text-white font-medium transition-colors"
                >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                    Open Formspree Dashboard
                </a>
            </main>
        </div>
    );
}
