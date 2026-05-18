"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/providers/AuthContext';
import { firestoreService } from '@/lib/firestoreService';
import { getAssignableRoles, getRolePermissions, hasAtLeastRole, normalizeRole, ROLE_LABELS } from '@/lib/rbac';
import { RoleBadge } from './RoleBadge';
import { toast } from 'sonner';
import { Send, Search, ShieldAlert, CheckCircle, XCircle, Clock } from 'lucide-react';
import Image from 'next/image';
import BrandSpinner from '@/components/BrandSpinner';

function StatCard({ label, value, tone = 'text-white' }) {
  return (
    <div className="rounded-3xl border border-white/10 bg-white/5 p-4 backdrop-blur-xl">
      <p className="text-[11px] uppercase tracking-[0.2em] text-white/40">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${tone}`}>{value}</p>
    </div>
  );
}

export default function AdminDashboard() {
  const { user, userProfile, loading } = useAuth();
  const permissions = getRolePermissions(userProfile?.role);
  const canBroadcast = permissions.canBroadcast;
  const [users, setUsers] = useState([]);
  const [query, setQuery] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [savingUid, setSavingUid] = useState(null);
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastDelivery, setBroadcastDelivery] = useState({ inApp: true, push: false });
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const [approvals, setApprovals] = useState([]);
  const [loadingApprovals, setLoadingApprovals] = useState(true);
  const [processingApproval, setProcessingApproval] = useState(null);

  useEffect(() => {
    const loadUsers = async () => {
      if (!userProfile?.uid) return;
      setLoadingUsers(true);
      try {
        const list = await firestoreService.listUsers({
          includeHidden: hasAtLeastRole(userProfile?.role, 'admin'),
          limitCount: 500,
        });
        setUsers(list);
      } catch (error) {
        toast.error(error.message || 'Failed to load users');
      } finally {
        setLoadingUsers(false);
      }
    };

    if (!loading) {
      loadUsers();
      if (hasAtLeastRole(userProfile?.role, 'admin')) {
        loadApprovals();
      }
    }
  }, [loading, userProfile?.uid, userProfile?.role]);

  const loadApprovals = async () => {
    setLoadingApprovals(true);
    try {
      const list = await firestoreService.getPendingApprovals();
      setApprovals(list);
    } catch (error) {
      toast.error('Failed to load pending approvals');
    } finally {
      setLoadingApprovals(false);
    }
  };

  const handleProcessApproval = async (id, status) => {
    setProcessingApproval(id);
    try {
      await firestoreService.updateApprovalStatus(id, status);
      setApprovals(prev => prev.filter(req => req.id !== id));

      const requestDetails = approvals.find(req => req.id === id);
      if (requestDetails && requestDetails.creatorUid) {
        fetch('/api/notifications/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            targetUid: requestDetails.creatorUid,
            title: 'Request Update',
            body: `Your request has been ${status.toLowerCase()}`,
            data: { link: '/creator/dashboard' }
          })
        }).catch(err => console.error('Failed to trigger push notification:', err));
      }

      toast.success(`Request marked as ${status}`);
    } catch (err) {
      toast.error('Failed to process request');
    } finally {
      setProcessingApproval(null);
    }
  };

  const visibleUsers = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return users;
    return users.filter((profile) => {
      return [
        profile.username,
        profile.name,
        profile.displayName,
        profile.email,
        profile.role,
        profile.uid,
      ].some((value) => String(value || '').toLowerCase().includes(term));
    });
  }, [users, query]);

  const counts = useMemo(() => {
    const byRole = users.reduce((acc, profile) => {
      const role = normalizeRole(profile.role);
      acc[role] = (acc[role] || 0) + 1;
      return acc;
    }, {});

    return {
      total: users.length,
      banned: users.filter((profile) => profile.isBanned).length,
      suspended: users.filter((profile) => profile.isSuspended).length,
      verified: users.filter((profile) => profile.isVerified).length,
      byRole,
    };
  }, [users]);

  const saveUser = async (uid, updates) => {
    setSavingUid(uid);
    try {
      await firestoreService.updateManagedUser(userProfile, uid, updates);
      setUsers((prev) => prev.map((profile) => (
        profile.uid === uid
          ? { ...profile, ...updates, updatedAt: new Date().toISOString() }
          : profile
      )));
      toast.success('User updated');
    } catch (error) {
      toast.error(error.message || 'Unable to update user');
    } finally {
      setSavingUid(null);
    }
  };

  const handleRoleChange = async (uid, nextRole) => {
    await saveUser(uid, { role: nextRole });
    setUsers((prev) => prev.map((profile) => (
      profile.uid === uid
        ? { ...profile, role: nextRole, permissions: getRolePermissions(nextRole) }
        : profile
    )));
  };

  const handleBroadcast = async (e) => {
    e.preventDefault();
    if (!broadcastTitle.trim() || !broadcastMessage.trim()) {
      toast.error('Title and message are required');
      return;
    }

    setSendingBroadcast(true);
    try {
      await firestoreService.broadcastNotification(userProfile, {
        title: broadcastTitle.trim(),
        message: broadcastMessage.trim(),
        delivery: [
          broadcastDelivery.inApp ? 'inApp' : null,
          broadcastDelivery.push ? 'push' : null,
        ].filter(Boolean),
        audience: 'subscribers',
      });
      toast.success('Broadcast sent');
      setBroadcastTitle('');
      setBroadcastMessage('');
      setBroadcastDelivery({ inApp: true, push: false });
    } catch (error) {
      toast.error(error.message || 'Failed to send broadcast');
    } finally {
      setSendingBroadcast(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <BrandSpinner size={40} />
      </div>
    );
  }

  if (!hasAtLeastRole(userProfile?.role, 'moderator')) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-16">
        <div className="rounded-[28px] border border-white/10 bg-white/5 p-8 text-center backdrop-blur-xl">
          <ShieldAlert className="mx-auto h-12 w-12 text-red-300" />
          <h1 className="mt-4 text-3xl font-bold text-white">Admin access required</h1>
          <p className="mt-2 text-sm text-white/55">
            This dashboard is only available to moderators and above.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 lg:py-12">
      <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-white/35">Administration</p>
          <h1 className="mt-2 text-4xl font-black tracking-tight text-white">Role control center</h1>
          <p className="mt-2 max-w-3xl text-sm text-white/55">
            Manage profiles, roles, moderation flags, and broadcasts from one place. Master Admins can do everything;
            admins can manage the full user base except higher authority accounts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <RoleBadge role={userProfile?.role} verified={userProfile?.isVerified} banned={userProfile?.isBanned} suspended={userProfile?.isSuspended} />
          <div className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70">
            {userProfile?.username || user?.displayName || user?.email}
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total users" value={counts.total} />
        <StatCard label="Verified users" value={counts.verified} tone="text-emerald-300" />
        <StatCard label="Banned users" value={counts.banned} tone="text-red-300" />
        <StatCard label="Suspended users" value={counts.suspended} tone="text-amber-300" />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="rounded-[28px] border border-white/10 bg-white/[0.04] p-4 backdrop-blur-2xl lg:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-white">User directory</h2>
              <p className="text-sm text-white/45">Update roles, flags, verification, and point balances.</p>
            </div>
            <div className="relative w-full max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search users..."
                className="w-full rounded-full border border-white/10 bg-black/30 py-2 pl-9 pr-4 text-sm text-white outline-none placeholder:text-white/30"
              />
            </div>
          </div>

          {loadingUsers ? (
            <div className="flex items-center justify-center py-16">
              <BrandSpinner size={32} />
            </div>
          ) : (
            <div className="space-y-3">
              {visibleUsers.map((profile) => {
                const assignableRoles = getAssignableRoles(userProfile?.role);
                const isSelf = profile.uid === userProfile?.uid;
                const staffLock = hasAtLeastRole(profile.role, 'admin') && !hasAtLeastRole(userProfile?.role, 'admin');
                const canEditUser = permissions.canEditAnyUser || permissions.canBanUsers || permissions.canAssignRoles;

                return (
                  <div key={profile.uid} className="rounded-3xl border border-white/10 bg-black/20 p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <Image
                          src={profile.avatarURL || '/default-avatar.svg'}
                          alt={profile.username || 'User'}
                          width={56}
                          height={56}
                          unoptimized
                          className="h-14 w-14 rounded-2xl object-cover"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-base font-bold text-white">{profile.username || profile.displayName || 'User'}</p>
                            <RoleBadge role={profile.role} verified={profile.isVerified} banned={profile.isBanned} suspended={profile.isSuspended} />
                          </div>
                          <p className="mt-1 truncate text-sm text-white/45">{profile.email || 'No email'}</p>
                          <p className="mt-1 text-xs text-white/30">UID: {profile.uid}</p>
                        </div>
                      </div>

                      {canEditUser && !staffLock && (
                        <div className="flex flex-col gap-3 lg:min-w-[420px]">
                          <div className="grid gap-3 sm:grid-cols-2">
                            {permissions.canAssignRoles && (
                              <label className="space-y-1 text-xs text-white/45">
                                <span className="block">Role</span>
                                <select
                                  value={profile.role}
                                  disabled={isSelf}
                                  onChange={(e) => handleRoleChange(profile.uid, e.target.value)}
                                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {assignableRoles.map((role) => (
                                    <option key={role} value={role}>
                                      {ROLE_LABELS[role] || role}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            )}

                            {permissions.canEditAnyUser && (
                              <label className="space-y-1 text-xs text-white/45">
                                <span className="block">Points</span>
                                <input
                                  type="number"
                                  defaultValue={profile.points ?? profile.tokens ?? 0}
                                  onBlur={(e) => saveUser(profile.uid, { points: Number(e.target.value || 0) })}
                                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none"
                                />
                              </label>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {permissions.canEditAnyUser && (
                              <button
                                type="button"
                                onClick={() => saveUser(profile.uid, { isVerified: !profile.isVerified })}
                                className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/75 hover:bg-white/10"
                              >
                                {profile.isVerified ? 'Unverify' : 'Verify'}
                              </button>
                            )}
                            {permissions.canBanUsers && (
                              <button
                                type="button"
                                onClick={() => saveUser(profile.uid, { isBanned: !profile.isBanned })}
                                className="rounded-full border border-red-500/20 bg-red-500/10 px-4 py-2 text-sm text-red-200 hover:bg-red-500/20"
                              >
                                {profile.isBanned ? 'Unban' : 'Ban'}
                              </button>
                            )}
                            {permissions.canSuspendUsers && (
                              <button
                                type="button"
                                onClick={() => saveUser(profile.uid, { isSuspended: !profile.isSuspended })}
                                className="rounded-full border border-amber-500/20 bg-amber-500/10 px-4 py-2 text-sm text-amber-200 hover:bg-amber-500/20"
                              >
                                {profile.isSuspended ? 'Unsuspend' : 'Suspend'}
                              </button>
                            )}
                            {permissions.canEditAnyUser && (
                              <button
                                type="button"
                                onClick={() => saveUser(profile.uid, { crewId: profile.crewId ? null : `crew_${profile.uid.slice(0, 6)}` })}
                                className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-4 py-2 text-sm text-emerald-200 hover:bg-emerald-500/20"
                              >
                                {profile.crewId ? 'Clear Crew' : 'Assign Crew'}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              {visibleUsers.length === 0 && (
                <div className="rounded-3xl border border-dashed border-white/10 py-16 text-center text-white/40">
                  No matching users.
                </div>
              )}
            </div>
          )}
        </div>

        {canBroadcast && (
          <form onSubmit={handleBroadcast} className="rounded-[28px] border border-white/10 bg-white/[0.04] p-4 backdrop-blur-2xl lg:p-6">
            <div className="flex items-center gap-3">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-white">
                <Send className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">Broadcast</h2>
                <p className="text-sm text-white/45">Send in-app notifications to subscribed users.</p>
              </div>
            </div>

            <div className="mt-5 space-y-3">
              <input
                value={broadcastTitle}
                onChange={(e) => setBroadcastTitle(e.target.value)}
                placeholder="Notification title"
                className="w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
              />
              <textarea
                value={broadcastMessage}
                onChange={(e) => setBroadcastMessage(e.target.value)}
                rows={6}
                placeholder="Message for the audience"
                className="w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
              />

              <div className="flex flex-wrap items-center gap-3 text-sm text-white/70">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={broadcastDelivery.inApp}
                    onChange={(e) => setBroadcastDelivery((prev) => ({ ...prev, inApp: e.target.checked }))}
                  />
                  In-app
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={broadcastDelivery.push}
                    onChange={(e) => setBroadcastDelivery((prev) => ({ ...prev, push: e.target.checked }))}
                  />
                  Push-ready
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={sendingBroadcast}
              className="mt-5 inline-flex items-center justify-center rounded-full bg-white px-5 py-3 text-sm font-semibold text-black transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sendingBroadcast ? <BrandSpinner size={16} className="mr-2" /> : null}
              Send broadcast
            </button>
          </form>
        )}

        {hasAtLeastRole(userProfile?.role, 'admin') && (
          <div className="rounded-[28px] border border-white/10 bg-white/[0.04] p-4 backdrop-blur-2xl lg:p-6">
            <div className="flex items-center gap-3 mb-5">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-3 text-white">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">Pending Requests</h2>
                <p className="text-sm text-white/45">Creator upload and anime approvals.</p>
              </div>
            </div>

            {loadingApprovals ? (
              <div className="flex justify-center py-8">
                <BrandSpinner size={24} />
              </div>
            ) : approvals.length > 0 ? (
              <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
                {approvals.map((req) => (
                  <div key={req.id} className="rounded-2xl bg-black/30 p-4 border border-white/5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className={`inline-block px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider mb-2 ${req.type === 'NEW_ANIME' ? 'bg-blue-500/20 text-blue-300' : 'bg-purple-500/20 text-purple-300'}`}>
                          {req.type === 'NEW_ANIME' ? 'New Anime' : 'New Episode'}
                        </span>
                        <p className="text-sm font-bold text-white mb-1">Studio: <span className="text-red-400">{req.studioName}</span></p>
                        
                        {req.type === 'NEW_ANIME' ? (
                          <div className="text-sm text-white/70">
                            <p>Title: {req.payload?.title}</p>
                            <p>AniList ID: {req.payload?.anilistId}</p>
                          </div>
                        ) : (
                          <div className="text-sm text-white/70">
                            <p className="truncate">Anime: {req.payload?.animeName} (ID: {req.payload?.animeId})</p>
                            <p>Ep {req.payload?.episodeNumber}: {req.payload?.episodeTitle}</p>
                            <p className="truncate mt-1 text-xs text-blue-400"><a href={req.payload?.gDriveLink} target="_blank" rel="noopener noreferrer">G-Drive Link</a></p>
                          </div>
                        )}
                      </div>
                    </div>
                    
                    <div className="mt-4 flex gap-2">
                      <button
                        onClick={() => handleProcessApproval(req.id, 'APPROVED')}
                        disabled={processingApproval === req.id}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 transition disabled:opacity-50"
                      >
                        <CheckCircle className="h-4 w-4" /> Approve
                      </button>
                      <button
                        onClick={() => handleProcessApproval(req.id, 'REJECTED')}
                        disabled={processingApproval === req.id}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 transition disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" /> Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-white/10 py-12 text-center text-white/40">
                No pending approvals.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
