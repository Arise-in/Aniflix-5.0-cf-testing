"use client";

import React, { useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Loader2, Plus, Users, Sparkles, ImagePlus } from 'lucide-react';
import { toast } from 'sonner';
import { firestoreService } from '@/lib/firestoreService';

async function uploadImageSource(file, sourceUrl) {
  if (file) {
    const formData = new FormData();
    formData.append('source', file);
    const response = await fetch('/api/uploads/image', {
      method: 'POST',
      body: formData,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.url) {
      throw new Error(data?.error || 'Image upload failed');
    }
    return data.url;
  }

  const trimmed = String(sourceUrl || '').trim();
  return trimmed || null;
}

function CreatorCard({ item }) {
  return (
    <div className="group overflow-hidden rounded-3xl border border-white/10 bg-black/25">
      <div className="relative aspect-[16/10] bg-white/[0.03]">
        <Image
          src={item.imageUrl || item.avatarURL || '/default-avatar.svg'}
          alt={item.title || item.name || 'Creator item'}
          fill
          unoptimized
          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      </div>
      <div className="p-4">
        <p className="text-sm font-bold text-white line-clamp-1">{item.title || item.name}</p>
        <p className="mt-1 text-xs text-white/45 line-clamp-2">{item.description || item.role || 'No description'}</p>
        {item.linkUrl ? (
          <Link href={item.linkUrl} target="_blank" className="mt-3 inline-flex text-xs font-semibold text-sky-200 hover:text-sky-100">
            Open link
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export default function CreatorStudioPanel({
  currentUser,
  creatorContent = [],
  crewMembers = [],
  onRefresh,
  targetProfile,
  viewerPermissions,
}) {
  const canEditStudio = Boolean(
    targetProfile?.role === 'creator' &&
    currentUser &&
    (currentUser.uid === targetProfile.uid || viewerPermissions.canEditAnyUser)
  );

  const [contentTitle, setContentTitle] = useState('');
  const [contentDescription, setContentDescription] = useState('');
  const [contentLinkUrl, setContentLinkUrl] = useState('');
  const [contentImageUrl, setContentImageUrl] = useState('');
  const [contentFile, setContentFile] = useState(null);
  const [savingContent, setSavingContent] = useState(false);

  const [crewName, setCrewName] = useState('');
  const [crewRole, setCrewRole] = useState('');
  const [crewRegisteredId, setCrewRegisteredId] = useState('');
  const [crewImageUrl, setCrewImageUrl] = useState('');
  const [crewFile, setCrewFile] = useState(null);
  const [savingCrew, setSavingCrew] = useState(false);

  const creatorCounts = useMemo(() => ({
    published: creatorContent.length,
    crew: crewMembers.length,
  }), [creatorContent.length, crewMembers.length]);

  const handleAddContent = async () => {
    if (!canEditStudio) return;
    if (!contentTitle.trim()) {
      toast.error('Add a title first');
      return;
    }

    setSavingContent(true);
    try {
      let imageUrl = null;
      if (contentFile) {
        imageUrl = await uploadImageSource(contentFile, null);
      } else {
        imageUrl = await uploadImageSource(null, contentImageUrl);
      }

      await firestoreService.addCreatorContent(targetProfile.uid, {
        title: contentTitle.trim(),
        description: contentDescription.trim(),
        linkUrl: contentLinkUrl.trim(),
        imageUrl: imageUrl || targetProfile.avatarURL || '/default-avatar.svg',
        createdByUid: currentUser.uid,
        createdByUsername: currentUser.username || currentUser.name || 'creator',
      });

      setContentTitle('');
      setContentDescription('');
      setContentLinkUrl('');
      setContentImageUrl('');
      setContentFile(null);
      toast.success('Creator content added');
      await onRefresh?.();
    } catch (error) {
      toast.error(error.message || 'Failed to add content');
    } finally {
      setSavingContent(false);
    }
  };

  const handleAddCrew = async () => {
    if (!canEditStudio) return;
    if (!crewName.trim() || !crewRole.trim() || !crewRegisteredId.trim()) {
      toast.error('Add name, role, and registered ID');
      return;
    }

    setSavingCrew(true);
    try {
      const registeredUser = await firestoreService.findUserByRegisteredId(crewRegisteredId.trim());
      if (!registeredUser) {
        throw new Error('Registered ID not found in the database');
      }

      let imageUrl = null;
      if (crewFile) {
        imageUrl = await uploadImageSource(crewFile, null);
      } else {
        imageUrl = await uploadImageSource(null, crewImageUrl);
      }

      await firestoreService.addCrewMember(targetProfile.uid, {
        name: crewName.trim(),
        role: crewRole.trim(),
        registeredId: crewRegisteredId.trim(),
        linkedUid: registeredUser.uid,
        avatarURL: imageUrl || registeredUser.avatarURL || '/default-avatar.svg',
        imageSource: imageUrl ? 'uploaded' : (crewImageUrl.trim() ? 'public-url' : 'profile'),
      });

      setCrewName('');
      setCrewRole('');
      setCrewRegisteredId('');
      setCrewImageUrl('');
      setCrewFile(null);
      toast.success('Crew member added');
      await onRefresh?.();
    } catch (error) {
      toast.error(error.message || 'Failed to add crew member');
    } finally {
      setSavingCrew(false);
    }
  };

  if (targetProfile?.role !== 'creator') return null;

  return (
    <div className="mb-6 overflow-hidden rounded-[32px] border border-emerald-400/15 bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.12),_transparent_30%),linear-gradient(180deg,rgba(255,255,255,0.04),rgba(0,0,0,0.1))] p-4 sm:p-6 shadow-[0_24px_120px_rgba(16,185,129,0.08)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-3xl">
          <p className="text-[11px] uppercase tracking-[0.35em] text-emerald-300/70">Creator profile</p>
          <h2 className="mt-2 text-2xl font-black text-white">
            Creator studio for {targetProfile?.name || targetProfile?.username || 'profile'}
          </h2>
          <p className="mt-2 text-sm text-white/60">
            This profile prioritizes published work and crew instead of watchlist-first behavior.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <div className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-100">
              {creatorCounts.published} published
            </div>
            <div className="rounded-full border border-sky-400/20 bg-sky-400/10 px-4 py-2 text-sm text-sky-100">
              {creatorCounts.crew} crew members
            </div>
            <div className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70">
              Registered ID required
            </div>
          </div>
        </div>

        {canEditStudio && (
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => document.getElementById('creator-content-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-4 py-2.5 text-sm font-semibold text-emerald-100 hover:bg-emerald-400/20"
            >
              <Sparkles className="h-4 w-4" />
              Add content
            </button>
            <button
              type="button"
              onClick={() => document.getElementById('creator-crew-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-sky-400/20 bg-sky-400/10 px-4 py-2.5 text-sm font-semibold text-sky-100 hover:bg-sky-400/20"
            >
              <Users className="h-4 w-4" />
              Add crew
            </button>
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
        <div className="space-y-6">
          <section className="rounded-[28px] border border-white/10 bg-black/25 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.25em] text-white/35">Published work</p>
                <h3 className="mt-1 text-lg font-bold text-white">Creator content</h3>
              </div>
              <Sparkles className="h-5 w-5 text-emerald-300" />
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {creatorContent.length > 0 ? (
                creatorContent.map((item) => <CreatorCard key={item.id} item={item} />)
              ) : (
                <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-8 text-sm text-white/45 sm:col-span-2">
                  No creator content yet.
                </div>
              )}
            </div>
          </section>

          <section className="rounded-[28px] border border-white/10 bg-black/25 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.25em] text-white/35">Crew</p>
                <h3 className="mt-1 text-lg font-bold text-white">Registered members</h3>
              </div>
              <Users className="h-5 w-5 text-sky-300" />
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {crewMembers.length > 0 ? crewMembers.map((member) => (
                <div key={member.id} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                  <div className="flex items-start gap-3">
                    <div className="relative h-14 w-14 overflow-hidden rounded-2xl border border-white/10 bg-black/40">
                      <Image
                        src={member.avatarURL || '/default-avatar.svg'}
                        alt={member.name || 'Crew member'}
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">{member.name}</p>
                      <p className="mt-0.5 text-xs text-emerald-200">{member.role}</p>
                      <p className="mt-1 text-[11px] text-white/40">ID: {member.registeredId}</p>
                      {member.linkedUid ? (
                        <Link href={`/profile/${member.linkedUid}`} className="mt-2 inline-flex text-xs font-semibold text-sky-200 hover:text-sky-100">
                          View linked profile
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </div>
              )) : (
                <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.03] p-8 text-sm text-white/45 sm:col-span-2">
                  No crew members added yet.
                </div>
              )}
            </div>
          </section>
        </div>

        {canEditStudio && (
          <div className="space-y-4">
            <section id="creator-content-form" className="rounded-[28px] border border-emerald-400/20 bg-emerald-400/10 p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <div className="rounded-2xl border border-emerald-400/20 bg-black/25 p-2 text-emerald-100">
                  <Plus className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs uppercase tracking-[0.25em] text-emerald-200/70">Add content</p>
                  <h3 className="text-lg font-bold text-white">Publish work</h3>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                <input
                  value={contentTitle}
                  onChange={(e) => setContentTitle(e.target.value)}
                  placeholder="Title"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <textarea
                  value={contentDescription}
                  onChange={(e) => setContentDescription(e.target.value)}
                  rows={4}
                  placeholder="Description"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <input
                  value={contentLinkUrl}
                  onChange={(e) => setContentLinkUrl(e.target.value)}
                  placeholder="Public link"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <input
                  value={contentImageUrl}
                  onChange={(e) => setContentImageUrl(e.target.value)}
                  placeholder="Image URL"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <label className="flex cursor-pointer items-center gap-2 rounded-2xl border border-dashed border-white/10 bg-black/20 px-4 py-3 text-sm text-white/65">
                  <ImagePlus className="h-4 w-4" />
                  <span>{contentFile ? contentFile.name : 'Upload image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setContentFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={handleAddContent}
                disabled={savingContent}
                className="mt-4 inline-flex items-center justify-center rounded-full bg-white px-5 py-3 text-sm font-semibold text-black disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingContent ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Publish
              </button>
            </section>

            <section id="creator-crew-form" className="rounded-[28px] border border-sky-400/20 bg-sky-400/10 p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <div className="rounded-2xl border border-sky-400/20 bg-black/25 p-2 text-sky-100">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs uppercase tracking-[0.25em] text-sky-200/70">Add crew</p>
                  <h3 className="text-lg font-bold text-white">Verified member</h3>
                </div>
              </div>

              <div className="mt-4 space-y-3">
                <input
                  value={crewName}
                  onChange={(e) => setCrewName(e.target.value)}
                  placeholder="Name"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <input
                  value={crewRole}
                  onChange={(e) => setCrewRole(e.target.value)}
                  placeholder="Role"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <input
                  value={crewRegisteredId}
                  onChange={(e) => setCrewRegisteredId(e.target.value)}
                  placeholder="Registered ID"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <input
                  value={crewImageUrl}
                  onChange={(e) => setCrewImageUrl(e.target.value)}
                  placeholder="Image URL"
                  className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
                />
                <label className="flex cursor-pointer items-center gap-2 rounded-2xl border border-dashed border-white/10 bg-black/20 px-4 py-3 text-sm text-white/65">
                  <ImagePlus className="h-4 w-4" />
                  <span>{crewFile ? crewFile.name : 'Upload crew image'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setCrewFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={handleAddCrew}
                disabled={savingCrew}
                className="mt-4 inline-flex items-center justify-center rounded-full bg-white px-5 py-3 text-sm font-semibold text-black disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingCrew ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Add crew member
              </button>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
