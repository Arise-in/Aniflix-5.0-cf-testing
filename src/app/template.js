"use client"
import React from 'react';
import { usePathname } from 'next/navigation';
import { motion } from "framer-motion";

export default function Template({ children }) {
    let pathname = usePathname();

    // Stabilize key for Arise Fast: 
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
            {/* <AnimatePresence mode={'wait'} initial={false}> */}
            <motion.div
                key={stableKey}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
            >
                {/* Completing page exit animation and load new page */}
                {children}
            </motion.div>
            {/* </AnimatePresence>  */}
        </>
    )
}