"use client";

import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { RoleBadge } from '@/components/admin/RoleBadge';
import { getAssignableRoles, ROLE_LABELS } from '@/lib/rbac';
import BrandSpinner from '@/components/BrandSpinner';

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
    <div className="mb-4 rounded-[24px] bg-white/[0.04] p-4 shadow-[0_18px_60px_rgba(0,0,0,0.18)] backdrop-blur-xl sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.05] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-red-200">
            <ShieldAlert className="h-4 w-4" />
            Admin surface
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">
              {isOwner ? 'Your account is elevated' : `Manage ${targetProfile?.username || 'this profile'}`}
            </h2>
            <p className="mt-1 text-sm text-white/55">
              Staff can change profile data, status flags, points, and role access directly from this page.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <RoleBadge
              role={targetProfile?.role}
              verified={targetProfile?.isVerified}
              banned={targetProfile?.isBanned}
              suspended={targetProfile?.isSuspended}
            />
            {viewerPermissions.canAssignRoles && (
              <span className="rounded-full bg-[#1b1b1b] px-3 py-1 text-[11px] font-semibold text-white/70">
                {ROLE_LABELS[managementRole] || managementRole}
              </span>
            )}
            {targetProfile?.crewId && (
              <span className="rounded-full bg-red-500/10 px-3 py-1 text-[11px] font-semibold text-red-200">
                Crew {targetProfile.crewId}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/[0.09]"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
            </svg>
            {isOwner ? 'Edit Profile' : 'Manage Profile'}
          </button>
          <Link
            href="/admin"
            className="inline-flex items-center gap-2 rounded-full bg-red-500/10 px-4 py-2 text-sm font-semibold text-red-200 transition-colors hover:bg-red-500/20"
          >
            Admin Console
          </Link>
        </div>
      </div>

      {!isOwner && canManageTargetProfile && (
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
          <div className="rounded-[22px] bg-white/[0.04] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.18)] backdrop-blur-xl sm:p-5">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/35">Quick actions</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {viewerPermissions.canAssignRoles && (
                <select
                  value={managementRole}
                  onChange={(e) => setManagementRole(e.target.value)}
                  className="min-w-[180px] rounded-[18px] bg-white/[0.06] px-4 py-2.5 text-sm text-white outline-none transition focus:ring-red-400/30"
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
                  className="w-28 rounded-[18px] bg-white/[0.06] px-4 py-2.5 text-sm text-white outline-none transition focus:ring-red-400/30"
                  placeholder="Points"
                />
              )}
              {viewerPermissions.canEditAnyUser && (
                <input
                  type="text"
                  value={managementCrewId}
                  onChange={(e) => setManagementCrewId(e.target.value)}
                  className="min-w-[180px] rounded-[18px] bg-white/[0.06] px-4 py-2.5 text-sm text-white outline-none transition focus:ring-red-400/30"
                  placeholder="Crew ID"
                />
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {viewerPermissions.canEditAnyUser && (
                <button
                  type="button"
                  onClick={() => handleQuickManage({ isVerified: !managementVerified }, managementVerified ? 'User unverified' : 'User verified')}
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                      managementVerified ? 'bg-yellow-500/10 text-yellow-200' : 'bg-[#1f1f1f] text-white/70 hover:bg-[#242424]'
                    }`}
                >
                  {managementVerified ? 'Unverify' : 'Verify'}
                </button>
              )}
              {viewerPermissions.canBanUsers && (
                <button
                  type="button"
                  onClick={() => handleQuickManage({ isBanned: !managementBanned }, managementBanned ? 'User unbanned' : 'User banned')}
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                      managementBanned ? 'bg-red-500/10 text-red-200' : 'bg-[#1f1f1f] text-white/70 hover:bg-[#242424]'
                    }`}
                >
                  {managementBanned ? 'Unban' : 'Ban'}
                </button>
              )}
              {viewerPermissions.canSuspendUsers && (
                <button
                  type="button"
                  onClick={() => handleQuickManage({ isSuspended: !managementSuspended }, managementSuspended ? 'User unsuspended' : 'User suspended')}
                    className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                      managementSuspended ? 'bg-orange-500/10 text-orange-200' : 'bg-[#1f1f1f] text-white/70 hover:bg-[#242424]'
                    }`}
                >
                  {managementSuspended ? 'Unsuspend' : 'Suspend'}
                </button>
              )}
              {viewerPermissions.canAssignRoles && (
                <button
                  type="button"
                  onClick={() => handleQuickManage({ role: managementRole }, 'Role saved')}
                    className="rounded-full bg-red-500 px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-[1.01]"
                >
                  Save role
                </button>
              )}
              {viewerPermissions.canEditAnyUser && (
                <button
                  type="button"
                  onClick={() => handleQuickManage({ points: Number(managementTokens || 0) }, 'Points updated')}
                    className="rounded-full bg-red-500 px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-[1.01]"
                >
                  Save points
                </button>
              )}
            </div>
          </div>

          {viewerPermissions.canBroadcast && (
            <form onSubmit={handleAdminBroadcast} className="rounded-[22px] bg-white/[0.04] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.18)] backdrop-blur-xl sm:p-5">
              <div className="flex items-center gap-2">
                <div className="rounded-2xl bg-red-500/10 p-2 text-red-100">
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
                  className="w-full rounded-[18px] bg-white/[0.06] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 transition focus:ring-red-400/30"
                />
                <textarea
                  value={adminBroadcastMessage}
                  onChange={(e) => setAdminBroadcastMessage(e.target.value)}
                  rows={4}
                  placeholder="Broadcast message"
                  className="w-full rounded-[18px] bg-white/[0.06] px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 transition focus:ring-red-400/30"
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
                className="mt-4 inline-flex items-center justify-center rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {sendingAdminBroadcast ? <BrandSpinner size={16} className="mr-2" /> : null}
                Send broadcast
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
