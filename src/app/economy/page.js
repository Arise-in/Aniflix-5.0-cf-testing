"use client";

import React, { Suspense } from "react";
import EconomyContent from "./EconomyContent";

export default function EconomyPage() {
    return (
        <Suspense fallback={null}>
            <EconomyContent />
        </Suspense>
    )
}
