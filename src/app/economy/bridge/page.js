"use client";

import React, { useEffect, useMemo, useRef, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  TimerReset,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers/AuthContext";
import { useAuthModal } from "@/components/AuthModal";
import {
  ECONOMY_RULES,
  activateUnlimitedAccess,
} from "@/lib/economyService";

const HOLD_SECONDS = 3;
const HOLD_MS = 3000;

function normalizeProviderLabel(value) {
  const normalized = String(value || "").trim();
  if (!normalized) return "economy bridge";
  return normalized.replace(/-/g, " ");
}

function safeReturnPath(value) {
  const candidate = String(value || "").trim();
  return candidate.startsWith("/") ? candidate : "/economy";
}

function BridgeContent() {
  const searchParams = useSearchParams();
  const mode = searchParams.get("mode") === "points" ? "points" : "unlock";
  const provider = searchParams.get("provider") || "bridge";
  const token = searchParams.get("token") || "";
  const vToken = searchParams.get("vToken") || ""; // Secure verification token
  const returnTo = safeReturnPath(searchParams.get("returnTo"));

  const { user, refreshUserProfile } = useAuth();
  const { openAuthModal } = useAuthModal();
  const [secondsLeft, setSecondsLeft] = useState(HOLD_SECONDS);
  const [status, setStatus] = useState("waiting"); // waiting, verifying, granting, done, error
  const [errorMessage, setErrorMessage] = useState("");
  const actionStartedRef = useRef(false);

  const title = useMemo(
    () => (mode === "unlock" ? "Unlock bridge" : "Reward bridge"),
    [mode],
  );

  const description = useMemo(() => {
    return "Stay on this page for a few seconds. We are validating your session and preparing your 24h unlimited access.";
  }, []);

  useEffect(() => {
    // Basic validation
    if (!vToken) {
      setStatus("error");
      setErrorMessage("Secure verification token is missing. Please restart the flow.");
      return undefined;
    }

    if (!user?.uid) {
      // Wait for auth to initialize or user to sign in
      return undefined;
    }

    const startedAt = Date.now();
    const tick = window.setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setSecondsLeft(Math.max(0, HOLD_SECONDS - Math.floor(elapsed / 1000)));
    }, 250);

    const finish = window.setTimeout(async () => {
      if (actionStartedRef.current) return;
      actionStartedRef.current = true;

      setStatus("verifying");

      try {
        // 1. Verify token with API
        const verifyResp = await fetch("/api/economy/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ vToken, uid: user.uid }),
        });

        const verifyData = await verifyResp.json();
        if (!verifyResp.ok || !verifyData.ok) {
          throw new Error(verifyData.error || "Token verification failed.");
        }

        setStatus("granting");

        // 2. Grant access
        if (mode === "unlock") {
          await activateUnlimitedAccess({
            uid: user.uid,
            hours: ECONOMY_RULES.unlimitedHours,
            source: `shortener:${provider}`,
            guest: false,
          });
          toast.success("24h unlimited access activated!");
        }

        await refreshUserProfile?.();
        setStatus("done");

        // 3. Redirect back
        window.setTimeout(() => {
          window.location.replace(returnTo);
        }, 1200);

      } catch (error) {
        console.error("Bridge failure:", error);
        actionStartedRef.current = false;
        setStatus("error");
        setErrorMessage(error instanceof Error ? error.message : "Could not complete the bridge.");
        toast.error(error instanceof Error ? error.message : "Bridge error");
      }
    }, HOLD_MS);

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(finish);
    };
  }, [mode, provider, refreshUserProfile, returnTo, vToken, user?.uid]);

  // If not logged in, show auth requirement
  useEffect(() => {
    if (!user?.uid && status !== "error") {
      const t = setTimeout(() => {
        if (!user?.uid) {
          openAuthModal();
        }
      }, 2000);
      return () => clearTimeout(t);
    }
  }, [user?.uid, openAuthModal, status]);

  return (
    <main className="min-h-screen overflow-hidden bg-[#050507] text-white selection:bg-cyan-500/30">
      <div className="mx-auto flex min-h-screen w-full max-w-4xl items-center px-4 py-12 sm:px-6">
        <section className="relative w-full overflow-hidden rounded-[40px] bg-[#101114] p-8 shadow-[0_40px_120px_rgba(0,0,0,0.6)] sm:p-12">
          {/* Decorative background elements */}
          <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-cyan-500/5 blur-[100px]" />
          <div className="absolute -bottom-20 -left-20 h-64 w-64 rounded-full bg-amber-500/5 blur-[100px]" />

          <div className="relative flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2.5 rounded-full bg-white/[0.03] border border-white/[0.05] px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-white/50">
              <ShieldCheck className="h-4 w-4 text-cyan-400" />
              {normalizeProviderLabel(provider)}
            </span>
            <span className="inline-flex items-center gap-2.5 rounded-full bg-amber-400/10 border border-amber-400/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-200">
              <Sparkles className="h-4 w-4" />
              {title}
            </span>
          </div>

          <div className="relative mt-10 grid gap-12 lg:grid-cols-[1.3fr_0.7fr] lg:items-center">
            <div className="space-y-8">
              <div className="space-y-4">
                <p className="text-[12px] font-bold uppercase tracking-[0.3em] text-cyan-400/60">Verification in progress</p>
                <h1 className="text-4xl font-black tracking-tight sm:text-5xl lg:text-6xl text-white">
                  {status === "error" ? "Something went wrong" : "Finalizing your access"}
                </h1>
                <p className="max-w-xl text-base leading-relaxed text-white/50 sm:text-lg">
                  {status === "error" ? errorMessage : description}
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="group rounded-[32px] bg-[#0b0b0d] border border-white/[0.03] p-6 transition-all hover:border-white/[0.08] hover:bg-[#0e0e11]">
                  <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-white/30">Timer</p>
                  <div className="mt-3 flex items-baseline gap-2">
                    <p className="text-5xl font-black text-white">{secondsLeft}</p>
                    <p className="text-xl font-bold text-white/30">seconds</p>
                  </div>
                  <p className="mt-3 text-[13px] text-white/40">Automatic redirect after countdown.</p>
                </div>
                <div className="group rounded-[32px] bg-[#0b0b0d] border border-white/[0.03] p-6 transition-all hover:border-white/[0.08] hover:bg-[#0e0e11]">
                  <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-white/30">Benefit</p>
                  <p className="mt-3 text-4xl font-black text-white">24 Hours</p>
                  <p className="mt-3 text-[13px] text-white/40">Unlimited access to all premium features.</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-[13px] text-white/40 font-medium">
                <span className="inline-flex items-center gap-2.5 rounded-full bg-white/[0.03] px-4 py-2 border border-white/[0.05]">
                  <TimerReset className="h-4 w-4 text-cyan-400" />
                  No extra windows required.
                </span>
                <span className="inline-flex items-center gap-2.5 rounded-full bg-white/[0.03] px-4 py-2 border border-white/[0.05]">
                  <CheckCircle2 className="h-4 w-4 text-amber-400" />
                  Secure end-to-end verification.
                </span>
              </div>
            </div>

            <div className="relative rounded-[40px] bg-[#0b0b0d] border border-white/[0.05] p-8 shadow-[0_20px_50px_rgba(0,0,0,0.3)]">
              <div className="flex items-center justify-between gap-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.25em] text-white/30">System Status</p>
                <div className="flex h-2.5 w-2.5 relative">
                   <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                     status === "error" ? "bg-red-400" : status === "done" ? "bg-cyan-400" : "bg-amber-400"
                   }`}></span>
                   <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                     status === "error" ? "bg-red-500" : status === "done" ? "bg-cyan-500" : "bg-amber-500"
                   }`}></span>
                </div>
              </div>

              <div className="mt-8 space-y-6">
                <div className="flex flex-col items-center text-center space-y-4">
                  {status === "waiting" && secondsLeft > 0 ? (
                    <div className="flex h-24 w-24 items-center justify-center rounded-full bg-white/[0.03] border-4 border-white/[0.05] text-3xl font-black text-white">
                      {secondsLeft}
                    </div>
                  ) : status === "done" ? (
                    <div className="flex h-24 w-24 items-center justify-center rounded-full bg-cyan-500/10 border-4 border-cyan-500/20 text-cyan-400">
                      <CheckCircle2 className="h-10 w-10" />
                    </div>
                  ) : status === "error" ? (
                    <div className="flex h-24 w-24 items-center justify-center rounded-full bg-red-500/10 border-4 border-red-500/20 text-red-400">
                      <AlertCircle className="h-10 w-10" />
                    </div>
                  ) : (
                    <div className="flex h-24 w-24 items-center justify-center rounded-full bg-amber-500/10 border-4 border-amber-500/20 text-amber-400">
                      <Loader2 className="h-10 w-10 animate-spin" />
                    </div>
                  )}

                  <div className="space-y-2">
                    <h3 className="text-xl font-black text-white">
                      {status === "waiting" ? "Almost there..." : 
                       status === "verifying" ? "Verifying Token" :
                       status === "granting" ? "Activating Access" :
                       status === "done" ? "Success!" : "Action Required"}
                    </h3>
                    <p className="text-sm text-white/40 font-medium">
                      {status === "waiting" ? "Preparing your secure session." : 
                       status === "verifying" ? "Communicating with our secure edge." :
                       status === "granting" ? "Updating your account permissions." :
                       status === "done" ? "Returning you to the application." : 
                       "Please check your connection and try again."}
                    </p>
                  </div>
                </div>

                <div className="pt-4">
                  <Link
                    href={returnTo}
                    className={`flex w-full items-center justify-center gap-3 rounded-[24px] px-6 py-4 font-bold transition-all ${
                      status === "error" 
                        ? "bg-white/[0.05] text-white hover:bg-white/[0.08]" 
                        : "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20"
                    }`}
                  >
                    {status === "error" ? "Return and Try Again" : "Cancel and Return"}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>

              <p className="mt-6 text-center text-[10px] font-bold uppercase tracking-[0.3em] text-white/20">
                Arise Security Infrastructure
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function EconomyBridgePage() {
  return (
    <Suspense fallback={null}>
      <BridgeContent />
    </Suspense>
  );
}
