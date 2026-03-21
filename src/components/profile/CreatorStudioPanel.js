"use client";

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Film,
  Image as ImageIcon,
  Loader2,
  Plus,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { buildWatchUrl } from '@/utils/watchUrl';
import { firestoreService } from '@/lib/firestoreService';

function getStudioName(targetProfile, fallback = 'Studio') {
  return String(targetProfile?.studioName || targetProfile?.username || targetProfile?.name || fallback).trim() || fallback;
}

function cleanImageCandidate(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const lower = text.toLowerCase();
  if (lower === 'n/a' || lower === 'na' || lower === 'null' || lower === 'undefined') {
    return '';
  }

  if (text.includes(',')) {
    const [first] = text
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    return cleanImageCandidate(first);
  }

  return text;
}

function getStudioImage(item) {
  return cleanImageCandidate(item?.banner) || cleanImageCandidate(item?.poster) || '/default-avatar.svg';
}

function getCrewImage(member) {
  return cleanImageCandidate(member?.avatarURL) || '/default-avatar.svg';
}

function getInfoHref(item) {
  if (!item?.aid) return '#';
  return `/anime/info/a${item.aid}`;
}

function getWatchHref(item) {
  if (!item?.aid) return '#';
  return buildWatchUrl({ animeId: `a${item.aid}`, episodeNumber: 1 });
}

function formatList(value, limit = 3) {
  if (!Array.isArray(value)) return [];
  return value.filter(Boolean).slice(0, limit);
}

function getItemId(item) {
  return String(item?.aid ?? item?.id ?? '').trim();
}

function normalizeOrder(order, items) {
  const itemIds = items.map(getItemId).filter(Boolean);
  const normalized = [];
  const seen = new Set();

  (Array.isArray(order) ? order : []).forEach((value) => {
    const id = String(value || '').trim();
    if (!id || seen.has(id) || !itemIds.includes(id)) return;
    seen.add(id);
    normalized.push(id);
  });

  itemIds.forEach((id) => {
    if (seen.has(id)) return;
    seen.add(id);
    normalized.push(id);
  });

  return normalized;
}

function sortItemsByOrder(items, order) {
  const itemMap = new Map(items.map((item) => [getItemId(item), item]));
  const ordered = [];
  const used = new Set();

  (Array.isArray(order) ? order : []).forEach((value) => {
    const id = String(value || '').trim();
    if (!id || used.has(id) || !itemMap.has(id)) return;
    used.add(id);
    ordered.push(itemMap.get(id));
  });

  items.forEach((item) => {
    const id = getItemId(item);
    if (!id || used.has(id)) return;
    used.add(id);
    ordered.push(item);
  });

  return ordered;
}

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function StudioReleaseCard({ item }) {
  const imageSrc = getStudioImage(item);
  const genres = formatList(item?.genre, 3);
  const subtitle = item?.jname || item?.synopsis || '';

  return (
    <article className="group overflow-hidden rounded-[28px] border border-white/10 bg-black/30 shadow-[0_18px_60px_rgba(0,0,0,0.35)] transition-transform duration-300 hover:-translate-y-1">
      <div className="relative aspect-[16/10] overflow-hidden">
        <Image
          src={imageSrc}
          alt={item?.name || 'Studio release'}
          fill
          unoptimized
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          className="object-cover transition-transform duration-700 group-hover:scale-[1.04]"
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.05)_0%,rgba(0,0,0,0.3)_34%,rgba(0,0,0,0.92)_100%)]" />
        <div className="absolute left-4 top-4 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.28em] text-cyan-100/80 backdrop-blur-md">
          Exclusive
        </div>
      </div>

      <div className="space-y-4 p-5">
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="truncate text-lg font-black text-white">{item?.name || 'Untitled release'}</h3>
              {item?.jname ? (
                <p className="mt-1 text-sm text-white/45 line-clamp-1">{item.jname}</p>
              ) : null}
            </div>
            <div className="shrink-0 rounded-full border border-emerald-400/15 bg-emerald-400/10 px-3 py-1 text-[11px] font-semibold text-emerald-100">
              {item?.status || 'Studio'}
            </div>
          </div>

          {subtitle ? (
            <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-white/60">
              {subtitle}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          {genres.map((genre) => (
            <span
              key={`${item?.aid}-${genre}`}
              className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/70"
            >
              {genre}
            </span>
          ))}
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/60">
            {item?.type || 'Series'}
          </span>
          <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/60">
            {item?.total_episodes || 0} eps
          </span>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href={getInfoHref(item)}
            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/10"
          >
            <Film className="h-4 w-4" />
            Details
          </Link>
          <Link
            href={getWatchHref(item)}
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-blue-500 px-4 py-2 text-sm font-semibold text-black transition-transform hover:scale-[1.01]"
          >
            <Play className="h-4 w-4" />
            Watch
          </Link>
        </div>
      </div>
    </article>
  );
}

function CrewCard({ member, canManageStudio = false, onRemoveCrewMember, removingCrewId }) {
  return (
    <div className="group rounded-[24px] border border-white/10 bg-white/[0.04] p-4 transition-transform duration-300 hover:-translate-y-1">
      <div className="flex items-start gap-3">
        <div className="relative h-14 w-14 overflow-hidden rounded-2xl border border-white/10 bg-black/40">
          <Image
            src={getCrewImage(member)}
            alt={member.name || 'Crew member'}
            fill
            unoptimized
            className="object-cover"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-3">
            <p className="truncate text-sm font-bold text-white">{member.name || 'Crew member'}</p>
            <span className="rounded-full border border-sky-400/15 bg-sky-400/10 px-2 py-1 text-[10px] font-semibold text-sky-100">
              Crew
            </span>
          </div>
          <p className="mt-1 text-sm text-emerald-200">{member.role || 'Role'}</p>
          <p className="mt-1 text-[11px] text-white/40">Registered ID: {member.registeredId || 'Unknown'}</p>
          {member.linkedUid ? (
            <Link href={`/profile/${member.linkedUid}`} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-cyan-200 hover:text-cyan-100">
              View profile
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>
      </div>

      {canManageStudio && onRemoveCrewMember ? (
        <button
          type="button"
          onClick={() => onRemoveCrewMember(member)}
          disabled={removingCrewId === member.id}
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-red-500/20 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-200 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {removingCrewId === member.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
          Remove
        </button>
      ) : null}
    </div>
  );
}

export default function CreatorStudioPanel({
  creatorContent = [],
  crewMembers = [],
  canManageStudio = false,
  highlightOrder = [],
  loading = false,
  onRefreshStudio,
  targetProfile,
  studioLabel,
}) {
  const studioName = getStudioName(targetProfile, studioLabel);
  const savedOrder = useMemo(
    () => normalizeOrder(highlightOrder, creatorContent),
    [creatorContent, highlightOrder]
  );
  const orderedCreatorContent = useMemo(
    () => sortItemsByOrder(creatorContent, savedOrder),
    [creatorContent, savedOrder]
  );
  const [draftOrder, setDraftOrder] = useState(savedOrder);
  const [savingOrder, setSavingOrder] = useState(false);
  const [addingCrew, setAddingCrew] = useState(false);
  const [removingCrewId, setRemovingCrewId] = useState('');
  const [crewName, setCrewName] = useState('');
  const [crewRole, setCrewRole] = useState('');
  const [crewRegisteredId, setCrewRegisteredId] = useState('');
  const [crewImageUrl, setCrewImageUrl] = useState('');
  const [crewImageFile, setCrewImageFile] = useState(null);
  const crewFileInputRef = useRef(null);

  useEffect(() => {
    setDraftOrder(savedOrder);
  }, [savedOrder]);

  const featuredItem = orderedCreatorContent[0] || null;
  const secondaryItems = useMemo(() => orderedCreatorContent.slice(1, 4), [orderedCreatorContent]);
  const draftItems = useMemo(() => sortItemsByOrder(creatorContent, draftOrder), [creatorContent, draftOrder]);
  const orderHasChanges = useMemo(() => !arraysEqual(draftOrder, savedOrder), [draftOrder, savedOrder]);

  const moveHighlight = (index, direction) => {
    setDraftOrder((current) => {
      const next = [...current];
      const targetIndex = index + direction;
      if (index < 0 || targetIndex < 0 || targetIndex >= next.length) return current;
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return next;
    });
  };

  const resetOrder = () => {
    setDraftOrder(savedOrder);
    toast.info('Highlight order reset to the saved order');
  };

  const saveOrder = async () => {
    if (!canManageStudio || !targetProfile?.uid) return;

    setSavingOrder(true);
    try {
      const nextOrder = normalizeOrder(draftOrder, creatorContent);
      await firestoreService.updateCreatorStudioMeta(targetProfile.uid, {
        highlightOrder: nextOrder,
      });
      toast.success('Highlight order saved');
      onRefreshStudio?.();
    } catch (error) {
      toast.error(error?.message || 'Failed to save highlight order');
    } finally {
      setSavingOrder(false);
    }
  };

  const handleCrewFileChange = (event) => {
    const file = event.target.files?.[0] || null;
    if (!file) {
      setCrewImageFile(null);
      return;
    }

    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file');
      event.target.value = '';
      return;
    }

    setCrewImageFile(file);
    setCrewImageUrl('');
  };

  const clearCrewForm = () => {
    setCrewName('');
    setCrewRole('');
    setCrewRegisteredId('');
    setCrewImageUrl('');
    setCrewImageFile(null);
    if (crewFileInputRef.current) {
      crewFileInputRef.current.value = '';
    }
  };

  const addCrewMember = async (event) => {
    event.preventDefault();
    if (!canManageStudio || !targetProfile?.uid) return;

    const name = crewName.trim();
    const role = crewRole.trim();
    const registeredId = crewRegisteredId.trim();
    const publicUrl = crewImageUrl.trim();

    if (!name || !role || !registeredId) {
      toast.error('Add the crew name, role, and registered ID');
      return;
    }

    try {
      setAddingCrew(true);

      const linkedUser = await firestoreService.findUserByRegisteredId(registeredId);
      if (!linkedUser) {
        toast.error('That registered ID was not found in the database');
        return;
      }

      const duplicate = crewMembers.some((member) => {
        const sameRegisteredId = String(member.registeredId || '').trim().toLowerCase() === registeredId.toLowerCase();
        const sameLinkedUid = member.linkedUid && member.linkedUid === linkedUser.uid;
        return sameRegisteredId || sameLinkedUid;
      });
      if (duplicate) {
        toast.error('This crew member is already linked');
        return;
      }

      let avatarURL = null;
      let imageSource = 'default';

      if (crewImageFile) {
        avatarURL = await firestoreService.uploadImageViaApi(crewImageFile);
        imageSource = 'upload';
      } else if (publicUrl) {
        avatarURL = await firestoreService.uploadImageViaApi(publicUrl);
        imageSource = 'url';
      }

      await firestoreService.addCrewMember(targetProfile.uid, {
        name,
        role,
        registeredId,
        linkedUid: linkedUser.uid,
        avatarURL,
        imageSource,
      });

      toast.success('Crew member added');
      clearCrewForm();
      onRefreshStudio?.();
    } catch (error) {
      toast.error(error?.message || 'Failed to add crew member');
    } finally {
      setAddingCrew(false);
    }
  };

  const removeCrewMember = async (member) => {
    if (!canManageStudio || !targetProfile?.uid || !member?.id) return;

    const shouldRemove = typeof window !== 'undefined'
      ? window.confirm(`Remove ${member.name || 'this crew member'} from the studio?`)
      : true;

    if (!shouldRemove) return;

    setRemovingCrewId(member.id);
    try {
      await firestoreService.removeCrewMember(targetProfile.uid, member.id);
      toast.success('Crew member removed');
      onRefreshStudio?.();
    } catch (error) {
      toast.error(error?.message || 'Failed to remove crew member');
    } finally {
      setRemovingCrewId('');
    }
  };

  return (
    <section className="mb-6 overflow-hidden rounded-[36px] border border-white/10 bg-[radial-gradient(circle_at_top_left,_rgba(16,185,129,0.16),_transparent_32%),radial-gradient(circle_at_top_right,_rgba(14,165,233,0.14),_transparent_28%),linear-gradient(180deg,rgba(255,255,255,0.05),rgba(0,0,0,0.16))] p-4 sm:p-6 shadow-[0_30px_120px_rgba(0,0,0,0.45)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.3em] text-emerald-100/80">
            <Sparkles className="h-4 w-4" />
            Creator studio archive
          </div>
          <h2 className="mt-4 text-2xl font-black text-white sm:text-3xl">
            {studioName} releases and crew
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/60">
            This profile shows the studio archive first. {canManageStudio
              ? 'You can reorder the public highlights and manage the crew roster from this page.'
              : 'Only the studio owner can edit the highlight order and crew roster.'}
          </p>
        </div>

        <div className="grid gap-2 sm:grid-cols-3 lg:min-w-[340px]">
          <div className="rounded-[22px] border border-emerald-400/20 bg-emerald-400/10 px-4 py-3">
            <p className="text-[11px] uppercase tracking-[0.2em] text-emerald-200/70">Releases</p>
            <p className="mt-1 text-2xl font-black text-white">{creatorContent.length}</p>
          </div>
          <div className="rounded-[22px] border border-sky-400/20 bg-sky-400/10 px-4 py-3">
            <p className="text-[11px] uppercase tracking-[0.2em] text-sky-200/70">Crew</p>
            <p className="mt-1 text-2xl font-black text-white">{crewMembers.length}</p>
          </div>
          <div className={`rounded-[22px] border px-4 py-3 ${canManageStudio ? 'border-emerald-400/20 bg-emerald-400/10' : 'border-white/10 bg-white/5'}`}>
            <p className="text-[11px] uppercase tracking-[0.2em] text-white/45">Mode</p>
            <p className={`mt-1 text-sm font-semibold ${canManageStudio ? 'text-emerald-100' : 'text-white'}`}>
              {canManageStudio ? 'Studio admin' : 'Read only'}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
        <div className="space-y-5">
          <div className="relative overflow-hidden rounded-[32px] border border-white/10 bg-black/35">
            <div className="relative min-h-[420px]">
              {featuredItem ? (
                <>
                  <Image
                    src={getStudioImage(featuredItem)}
                    alt={featuredItem?.name || 'Featured release'}
                    fill
                    unoptimized
                    priority
                    sizes="(max-width: 1200px) 100vw, 70vw"
                    className="object-cover transition-transform duration-700"
                  />
                  <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.08)_0%,rgba(0,0,0,0.34)_36%,rgba(0,0,0,0.95)_100%)]" />
                  <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
                    <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-cyan-100/80 backdrop-blur-md">
                      Featured release
                    </div>
                    <h3 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
                      {featuredItem?.name || 'Untitled release'}
                    </h3>
                    {featuredItem?.jname ? (
                      <p className="mt-2 text-sm text-white/45">{featuredItem.jname}</p>
                    ) : null}
                    {featuredItem?.synopsis ? (
                      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-white/70 line-clamp-4">
                        {featuredItem.synopsis}
                      </p>
                    ) : null}

                    <div className="mt-5 flex flex-wrap gap-2">
                      {formatList(featuredItem?.genre, 4).map((genre) => (
                        <span
                          key={`featured-${featuredItem?.aid}-${genre}`}
                          className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium text-white/75"
                        >
                          {genre}
                        </span>
                      ))}
                      <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium text-white/60">
                        {featuredItem?.type || 'Series'}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium text-white/60">
                        {featuredItem?.status || 'Unknown'}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium text-white/60">
                        {featuredItem?.total_episodes || 0} eps
                      </span>
                    </div>

                    <div className="mt-6 flex flex-wrap gap-3">
                      <Link
                        href={getInfoHref(featuredItem)}
                        className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-black transition-transform hover:scale-[1.01]"
                      >
                        View details
                        <ArrowUpRight className="h-4 w-4" />
                      </Link>
                      <Link
                        href={getWatchHref(featuredItem)}
                        className="inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-5 py-3 text-sm font-bold text-cyan-100 transition-colors hover:bg-cyan-400/20"
                      >
                        <Play className="h-4 w-4" />
                        Watch now
                      </Link>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex min-h-[420px] items-center justify-center px-6 py-12 text-center">
                  <div>
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/5">
                      <Film className="h-7 w-7 text-white/70" />
                    </div>
                    <p className="mt-4 text-lg font-bold text-white">
                      {loading ? 'Loading studio archive...' : 'No releases matched this studio yet.'}
                    </p>
                    <p className="mt-2 max-w-md text-sm text-white/50">
                      The studio profile still shows crew and metadata, but there are no Aniflix entries for this account name right now.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {orderedCreatorContent.length > 4 ? (
            <div className="grid gap-4 md:grid-cols-2">
              {orderedCreatorContent.slice(4).map((item) => (
                <StudioReleaseCard key={item.id || item.aid} item={item} />
              ))}
            </div>
          ) : null}
        </div>

        <div className="space-y-5">
          <div className="rounded-[30px] border border-white/10 bg-black/25 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.25em] text-white/35">Studio highlights</p>
                <h3 className="mt-1 text-lg font-bold text-white">Up next</h3>
              </div>
              <Sparkles className="h-5 w-5 text-emerald-300" />
            </div>

            <div className="mt-4 space-y-3">
              {secondaryItems.length > 0 ? (
                secondaryItems.map((item) => (
                  <Link
                    key={item.id || item.aid}
                    href={getInfoHref(item)}
                    className="group flex gap-3 rounded-[22px] border border-white/10 bg-white/[0.04] p-3 transition-colors hover:bg-white/[0.06]"
                  >
                    <div className="relative h-24 w-16 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-black/40">
                      <Image
                        src={getStudioImage(item)}
                        alt={item?.name || 'Studio release'}
                        fill
                        unoptimized
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">{item?.name || 'Untitled release'}</p>
                      <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-white/50">
                        {item?.synopsis || item?.jname || 'No description available.'}
                      </p>
                      <div className="mt-2 flex items-center gap-2 text-[11px] text-white/40">
                        <span>{item?.type || 'Series'}</span>
                        <span className="h-1 w-1 rounded-full bg-white/30" />
                        <span>{item?.total_episodes || 0} eps</span>
                      </div>
                    </div>
                  </Link>
                ))
              ) : (
                <div className="rounded-[22px] border border-dashed border-white/10 bg-white/[0.03] px-4 py-8 text-center text-sm text-white/45">
                  The archive list will appear here once more studio entries are available.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-[30px] border border-white/10 bg-black/25 p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <div className="rounded-2xl border border-sky-400/20 bg-sky-400/10 p-2 text-sky-100">
                <Users className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.25em] text-sky-200/70">Crew roster</p>
                <h3 className="text-lg font-bold text-white">Who is in the studio</h3>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {crewMembers.length > 0 ? (
                crewMembers.map((member) => (
                  <CrewCard
                    key={member.id || member.linkedUid || member.registeredId}
                    member={member}
                    canManageStudio={canManageStudio}
                    onRemoveCrewMember={removeCrewMember}
                    removingCrewId={removingCrewId}
                  />
                ))
              ) : (
                <div className="rounded-[22px] border border-dashed border-white/10 bg-white/[0.03] px-4 py-8 text-center text-sm text-white/45">
                  No crew members linked yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {canManageStudio ? (
        <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
          <div className="rounded-[30px] border border-emerald-400/20 bg-black/25 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.25em] text-emerald-200/70">Highlight order</p>
                <h3 className="mt-1 text-lg font-bold text-white">Arrange the public hero rail</h3>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={resetOrder}
                  disabled={!orderHasChanges || savingOrder}
                  className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={saveOrder}
                  disabled={!orderHasChanges || savingOrder}
                  className="inline-flex items-center gap-2 rounded-full bg-emerald-400 px-4 py-2 text-sm font-semibold text-black transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingOrder ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  Save order
                </button>
              </div>
            </div>

            <div className="mt-4 max-h-[460px] space-y-3 overflow-auto pr-1">
              {draftItems.length > 0 ? (
                draftItems.map((item, index) => (
                  <div
                    key={`order-${getItemId(item)}`}
                    className="flex items-center gap-3 rounded-[22px] border border-white/10 bg-white/[0.04] p-3"
                  >
                    <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-black/40">
                      <Image
                        src={getStudioImage(item)}
                        alt={item?.name || 'Studio release'}
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-white">
                        {index + 1}. {item?.name || 'Untitled release'}
                      </p>
                      <p className="mt-1 line-clamp-1 text-xs text-white/45">
                        {item?.jname || item?.synopsis || 'No description available.'}
                      </p>
                    </div>
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => moveHighlight(index, -1)}
                        disabled={index === 0}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/30 text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label="Move highlight up"
                      >
                        <ChevronUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveHighlight(index, 1)}
                        disabled={index === draftItems.length - 1}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-black/30 text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label="Move highlight down"
                      >
                        <ChevronDown className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="rounded-[22px] border border-dashed border-white/10 bg-white/[0.03] px-4 py-8 text-center text-sm text-white/45">
                  No releases are available to order yet.
                </div>
              )}
            </div>
          </div>

          <form onSubmit={addCrewMember} className="rounded-[30px] border border-sky-400/20 bg-black/25 p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <div className="rounded-2xl border border-sky-400/20 bg-sky-400/10 p-2 text-sky-100">
                <Plus className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.25em] text-sky-200/70">Crew management</p>
                <h3 className="text-lg font-bold text-white">Add crew member</h3>
              </div>
            </div>

            <p className="mt-3 text-sm text-white/55">
              Use the registered ID from your user database. If no image is provided, the default avatar will be used.
            </p>

            <div className="mt-4 space-y-3">
              <input
                value={crewName}
                onChange={(event) => setCrewName(event.target.value)}
                placeholder="Crew name"
                className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
              />
              <input
                value={crewRole}
                onChange={(event) => setCrewRole(event.target.value)}
                placeholder="Crew role"
                className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
              />
              <input
                value={crewRegisteredId}
                onChange={(event) => setCrewRegisteredId(event.target.value)}
                placeholder="Registered ID"
                className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
              />
              <input
                value={crewImageUrl}
                onChange={(event) => {
                  setCrewImageUrl(event.target.value);
                  if (event.target.value.trim()) {
                    setCrewImageFile(null);
                    if (crewFileInputRef.current) {
                      crewFileInputRef.current.value = '';
                    }
                  }
                }}
                placeholder="Public image URL"
                className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25"
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <input
                ref={crewFileInputRef}
                type="file"
                accept="image/*"
                onChange={handleCrewFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => crewFileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/10"
              >
                <Upload className="h-4 w-4" />
                {crewImageFile ? 'Change uploaded image' : 'Upload image'}
              </button>
              {crewImageFile ? (
                <span className="text-xs text-white/55">{crewImageFile.name}</span>
              ) : (
                <span className="text-xs text-white/35">Optional file upload or URL</span>
              )}
            </div>

            <button
              type="submit"
              disabled={addingCrew}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-sky-400 px-5 py-3 text-sm font-bold text-black transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {addingCrew ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-4 w-4" />}
              Add crew member
            </button>
          </form>
        </div>
      ) : null}
    </section>
  );
}
