"use client"
import React from 'react';
import { usePathname } from 'next/navigation';
import { usePerf } from '@/lib/store';

export default function Template({ children }) {
    let pathname = usePathname();
    const perfReady = usePerf((state) => state.ready);
    const motionEnabled = usePerf((state) => state.motionEnabled);
    const motionDurationFactor = usePerf((state) => state.motionDurationFactor);

    // Stabilize key for Aniflix Fast:
    // - For watch/info of the same anime, keep key stable to prevent "blink"
    // - For other regions, use a slightly more stable key than full pathname
    const stableKey = React.useMemo(() => {
        if (!pathname) return "root";

        // Watch page: /anime/watch/[id]/...
        if (pathname.startsWith('/anime/watch/')) {
            const parts = pathname.split('/').filter(Boolean);
            if (parts.length >= 3) return `watch-${parts[2]}`; // stable by anime id
            return 'watch';
        }

        // Info page: /anime/info/[id]
        if (pathname.startsWith('/anime/info/')) {
            const parts = pathname.split('/').filter(Boolean);
            if (parts.length >= 3) return `info-${parts[2]}`; // stable by anime id
            return 'info';
        }

        // Home: /
        if (pathname === '/') return 'home';

        // Catalog: /anime/catalog
        if (pathname.startsWith('/anime/catalog')) return 'catalog';

        return pathname;
    }, [pathname]);

    return (
        <>
            <div
                key={stableKey}
                className={perfReady && motionEnabled ? 'route-template-enter' : undefined}
                style={perfReady && motionEnabled ? { animationDuration: `${Math.max(80, Math.round(160 * (motionDurationFactor || 1)))}ms` } : undefined}
            >
                {children}
            </div>
            <style>{`
                @keyframes route-template-fade {
                    from { opacity: 0.001; }
                    to { opacity: 1; }
                }

                .route-template-enter {
                    animation-name: route-template-fade;
                    animation-timing-function: ease-out;
                    animation-fill-mode: both;
                    will-change: opacity;
                }

                @media (prefers-reduced-motion: reduce) {
                    .route-template-enter {
                        animation: none !important;
                    }
                }
            `}</style>
        </>
    )
}
