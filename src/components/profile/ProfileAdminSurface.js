"use client";

import Link from 'next/link';
import { Loader2, ShieldAlert } from 'lucide-react';
import { RoleBadge } from '@/components/admin/RoleBadge';
import { getAssignableRoles, ROLE_LABELS } from '@/lib/rbac';

export default function ProfileAdminSurface({
  canManageTargetProfile,
  currentUser,
  adminBroadcastInApp,
  adminBroadcastMessage,
  adminBroadcastPush,
  adminBroadcastTitle,
  handleAdminBroadcast,
  handleQuickManage,
  isOwner,
  managementBanned,
  managementCrewId,
  managementRole,
  managementSuspended,
  managementTokens,
  managementVerified,
  sendingAdminBroadcast,
  setIsEditing,
  setAdminBroadcastInApp,
  setAdminBroadcastMessage,
  setAdminBroadcastPush,
  setAdminBroadcastTitle,
  setManagementCrewId,
  setManagementRole,
  setManagementTokens,
  targetProfile,
  viewerPermissions,
}) {
  return (
    <div className="mb-4 rounded-[22px] border border-sky-500/20 bg-gradient-to-br from-sky-500/10 via-white/[0.03] to-transparent p-4 sm:p-5 shadow-[0_20px_80px_rgba(56,189,248,0.08)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <p className="text-[11px] uppercase tracking-[0.3em] text-sky-300/70">Admin surface</p>
          <h2 className="mt-1 text-xl font-bold text-white">
            {isOwner ? 'Your account is elevated' : `Manage ${targetProfile?.username || 'this profile'}`}
          </h2>
          <p className="mt-1 text-sm text-white/55">
            Staff can change profile data, status flags, points, and role access directly from this page.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <RoleBadge
              role={targetProfile?.role}
              verified={targetProfile?.isVerified}
              banned={targetProfile?.isBanned}
              suspended={targetProfile?.isSuspended}
            />
            {viewerPermissions.canAssignRoles && (
              <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold text-white/70">
                {ROLE_LABELS[managementRole] || managementRole}
              </span>
            )}
            {targetProfile?.crewId && (
              <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-200">
                Crew {targetProfile.crewId}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
            {isOwner ? 'Edit Profile' : 'Manage Profile'}
          </button>
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 rounded-full border border-sky-500/20 bg-sky-500/10 px-4 py-2 text-sm font-semibold text-sky-200 hover:bg-sky-500/20"
          >
            Admin Console
          </Link>
        </div>
      </div>

      {!isOwner && canManageTargetProfile && (
        <div className="mt-4 grid gap-3 lg:grid-cols-[1.3fr_1fr]">
          <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/35">Quick actions</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {viewerPermissions.canAssignRoles && (
                <select
                  value={managementRole}
                  onChange={(e) => setManagementRole(e.target.value)}
                  className="min-w-[180px] rounded-full border border-white/10 bg-black/40 px-4 py-2 text-sm text-white outline-none"
                >
                  {getAssignableRoles(currentUser?.role).map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role] || role}
                    </option>
                  ))}
                </select>
              )}
              {viewerPermissions.canEditAnyUser && (
                <input
                  type="number"
                  value={managementTokens}
                  onChange={(e) => setManagementTokens(e.target.value)}
                  className="w-28 rounded-full border border-white/10 bg-black/40 px-4 py-2 text-sm text-white outline-none"
                  placeholder="Points"
                />
              )}
              {viewerPermissions.canEditAnyUser && (
                <input
                  type="text"
                  value={managementCrewId}
                  onChange={(e) => setManagementCrewId(e.target.value)}
                  className="min-w-[180px] rounded-full border border-white/10 bg-black/40 px-4 py-2 text-sm text-white outline-none"
                  placeholder="Crew ID"
                />
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {viewerPermissions.canEditAnyUser && (
                <button
                  type="button"
                  onClick={() => handleQuickManage({ isVerified: !managementVerified }, managementVerified ? 'User unverified' : 'User verified')}
                  className="rounded-full border border-yellow-500/20 bg-yellow-500/10 px-4 py-2 text-sm font-semibold text-yellow-200 hover:bg-yellow-500/20"
                >
                  {managementVerified ? 'Unverify' : 'Verify'}
                </button>
              )}
              {viewerPermissions.canBanUsers && (
                <button
                  type="button"
                  onClick={() => handleQuickManage({ isBanned: !managementBanned }, managementBanned ? 'User unbanned' : 'User banned')}
                  className="rounded-full border border-red-500/20 bg-red-500/10 px-4 py-2 text-sm font-semibold text-red-200 hover:bg-red-500/20"
                >
                  {managementBanned ? 'Unban' : 'Ban'}
                </button>
              )}
              {viewerPermissions.canSuspendUsers && (
                <button
                  type="button"
                  onClick={() => handleQuickManage({ isSuspended: !managementSuspended }, managementSuspended ? 'User unsuspended' : 'User suspended')}
                  className="rounded-full border border-orange-500/20 bg-orange-500/10 px-4 py-2 text-sm font-semibold text-orange-200 hover:bg-orange-500/20"
                >
                  {managementSuspended ? 'Unsuspend' : 'Suspend'}
                </button>
              )}
              {viewerPermissions.canAssignRoles && (
                <button
                  type="button"
                  onClick={() => handleQuickManage({ role: managementRole }, 'Role saved')}
                  className="rounded-full border border-sky-500/20 bg-sky-500/10 px-4 py-2 text-sm font-semibold text-sky-200 hover:bg-sky-500/20"
                >
                  Save role
                </button>
              )}
              {viewerPermissions.canEditAnyUser && (
                <button
                  type="button"
                  onClick={() => handleQuickManage({ points: Number(managementTokens || 0) }, 'Points updated')}
                  className="rounded-full border border-cyan-500/20 bg-cyan-500/10 px-4 py-2 text-sm font-semibold text-cyan-200 hover:bg-cyan-500/20"
                >
                  Save points
                </button>
              )}
            </div>
          </div>

          {viewerPermissions.canBroadcast && (
            <form onSubmit={handleAdminBroadcast} className="rounded-2xl border border-white/10 bg-black/20 p-4">
              <div className="flex items-center gap-2">
                <div className="rounded-xl border border-white/10 bg-white/5 p-2 text-sky-200">
                  <ShieldAlert className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/35">Broadcast</p>
                  <p className="text-sm text-white/60">Send a notification to subscribed users.</p>
                </div>
              </div>
              <div className="mt-4 space-y-3">
                <input
                  value={adminBroadcastTitle}
                  onChange={(e) => setAdminBroadcastTitle(e.target.value)}
                  placeholder="Broadcast title"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <textarea
                  value={adminBroadcastMessage}
                  onChange={(e) => setAdminBroadcastMessage(e.target.value)}
                  rows={4}
                  placeholder="Broadcast message"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <div className="flex flex-wrap items-center gap-3 text-sm text-white/70">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={adminBroadcastInApp}
                      onChange={(e) => setAdminBroadcastInApp(e.target.checked)}
                    />
                    In-app
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={adminBroadcastPush}
                      onChange={(e) => setAdminBroadcastPush(e.target.checked)}
                    />
                    Push-ready
                  </label>
                </div>
              </div>
              <button
                type="submit"
                disabled={sendingAdminBroadcast}
                className="mt-4 inline-flex items-center justify-center rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sendingAdminBroadcast ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Send broadcast
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
