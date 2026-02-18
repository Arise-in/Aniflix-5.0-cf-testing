"use client";

export const runtime = 'edge';

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Link from "next/link";
import Navbarcomponent from "@/components/navbar/Navbar";

function ErrorContent() {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");

  const errorMessages = {
    Configuration: "There is a problem with the server configuration.",
    AccessDenied: "You do not have permission to sign in.",
    Verification: "The verification token has expired or has already been used.",
    OAuthSignin: "Error in constructing an authorization URL.",
    OAuthCallback: "Error handling the callback from AniList. Please try again.",
    OAuthCreateAccount: "Could not create user account.",
    EmailCreateAccount: "Could not create user account.",
    Callback: "Error in the OAuth callback handler. The redirect URI may not match.",
    OAuthAccountNotLinked: "This account is already linked to a different user.",
    EmailSignin: "Sending the verification email failed.",
    CredentialsSignin: "The credentials provided are invalid.",
    SessionRequired: "Please sign in to access this page.",
    Default: "An unexpected error occurred during authentication.",
  };

  const errorMessage = errorMessages[error] || errorMessages.Default;

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      <Navbarcomponent home={true} />
      <div className="flex flex-col items-center justify-center min-h-[70vh] px-4">
        <div className="bg-[#1a1a1a] rounded-xl p-8 max-w-md w-full text-center border border-red-500/20">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-500/10 flex items-center justify-center">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
              className="w-8 h-8 text-red-500"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">Authentication Error</h1>
          <p className="text-gray-400 mb-2">Error Code: {error || "Unknown"}</p>
          <p className="text-gray-300 mb-6">{errorMessage}</p>
          
          <div className="space-y-3">
            <Link
              href="/api/auth/signin/AniListProvider"
              className="block w-full py-3 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors font-medium"
            >
              Try Again
            </Link>
            <Link
              href="/"
              className="block w-full py-3 px-4 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors font-medium"
            >
              Go Home
            </Link>
          </div>

          <div className="mt-6 pt-6 border-t border-gray-700">
            <p className="text-sm text-gray-500">
              If this problem persists, please check that your AniList account is active
              and try clearing your browser cookies.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AuthErrorPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-white"></div>
        </div>
      }
    >
      <ErrorContent />
    </Suspense>
  );
}
