"use client";
import React from "react";
import { AuthProvider } from "@/components/providers/AuthContext";
import { HindiAvailabilityProvider } from "@/components/providers/HindiAvailabilityProvider";
import { AppProgressBar as ProgressBar } from "next-nprogress-bar";
import RouteProgressOverlay from "@/components/providers/RouteProgressOverlay";
import PushNotificationsBridge from "@/components/providers/PushNotificationsBridge";
import NotificationPermissionPrompt from "@/components/NotificationPermissionPrompt";



const APP_PROGRESS_STYLE = `
#nprogress {
  pointer-events: none;
}

#nprogress .bar {
  background: transparent;
  position: fixed;
  z-index: 99999;
  top: 0;
  left: 0;
  width: 100%;
  height: 0;
  opacity: 0;
}

#nprogress .peg,
#nprogress .spinner {
  display: none;
}
`;

export function FirebaseAuthProvider({ children }) {
    return (
        <AuthProvider>
            <HindiAvailabilityProvider>
                <PushNotificationsBridge />
                <NotificationPermissionPrompt />

                    {children}

            </HindiAvailabilityProvider>
            <RouteProgressOverlay />
            <ProgressBar
                height="3px"
                color="#CA1313"
                options={{ showSpinner: false }}
                style={APP_PROGRESS_STYLE}
            />
        </AuthProvider>
    );
}
