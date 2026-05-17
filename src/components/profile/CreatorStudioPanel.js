"use client";

import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Film,
  Image as ImageIcon,
  Plus,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  LayoutDashboard,
} from 'lucide-react';
import { buildWatchUrl } from '@/utils/watchUrl';
import { firestoreService } from '@/lib/firestoreService';
import BrandSpinner from '@/components/BrandSpinner';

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

function getPosterImage(item) {
  return cleanImageCandidate(item?.poster) || cleanImageCandidate(item?.banner) || '/default-avatar.svg';
}

function getBannerImage(item) {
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
  if (Array.isArray(value)) {
    return value.filter(Boolean).slice(0, limit);
  }

  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, limit);
  }

  return [];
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

function buildSearchText(item) {
  return [
    item?.name,
    item?.jname,
    item?.synopsis,
    item?.genre,
    item?.type,
    item?.status,
    item?.studio,
    item?.producers,
    item?.cname,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function StatusPill({ children, accent = false }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold ${
        accent
          ? 'bg-red-500/14 text-white'
          : 'bg-white/[0.05] text-white/72'
      }`}
    >
      {children}
    </span>
  );
}

function StatTile({ label, value, accent = false }) {
  return (
    <div
      className="rounded-[18px] bg-white/[0.035] p-3 shadow-[0_10px_30px_rgba(0,0,0,0.12)]"
      style={{ contentVisibility: 'auto', containIntrinsicSize: '108px' }}
    >
      <p className="text-[11px] uppercase tracking-[0.22em] text-white/40">{label}</p>
      <p className="mt-1 text-2xl font-black text-white">{value}</p>
    </div>
  );
}

function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="rounded-[20px] bg-white/[0.035] p-4 text-center shadow-[0_10px_30px_rgba(0,0,0,0.12)]">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.06] text-white/70">
        <Icon className="h-6 w-6" />
      </div>
      <p className="mt-3 text-base font-bold text-white">{title}</p>
      <p className="mt-2 text-sm leading-relaxed text-white/50">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

function ArchiveReleaseCard({ item }) {
  const imageSrc = getPosterImage(item);
  const genres = formatList(item?.genre, 2);

  return (
    <article
      className="overflow-hidden rounded-[18px] bg-white/[0.035] shadow-[0_10px_30px_rgba(0,0,0,0.12)]"
      style={{ contentVisibility: 'auto', containIntrinsicSize: '420px' }}
    >
      <div className="relative aspect-[4/5] bg-[#111111]">
        <Image
          src={imageSrc}
          alt={item?.name || 'Studio release'}
          fill
          unoptimized
          sizes="(max-width: 768px) 50vw, (max-width: 1280px) 33vw, 20vw"
          className="object-cover"
        />
        <div className="absolute left-3 top-3 flex flex-wrap gap-2">
          <StatusPill accent>{item?.status || 'Studio'}</StatusPill>
        </div>
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black via-black/30 to-transparent" />
      </div>

      <div className="space-y-3 p-3.5">
        <div>
          <h4 className="truncate text-sm font-bold text-white">{item?.name || 'Untitled release'}</h4>
          {item?.jname ? <p className="mt-1 line-clamp-1 text-xs text-white/45">{item.jname}</p> : null}
        </div>

        <p className="line-clamp-3 text-xs leading-relaxed text-white/58">
          {item?.synopsis || 'No description available.'}
        </p>

        <div className="flex flex-wrap gap-2">
          {genres.map((genre) => (
            <StatusPill key={`${item?.aid}-${genre}`}>{genre}</StatusPill>
          ))}
          <StatusPill>{item?.type || 'Series'}</StatusPill>
          <StatusPill>{item?.total_episodes || 0} eps</StatusPill>
        </div>

        <div className="flex gap-2">
          <Link
            href={getInfoHref(item)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-white/[0.92] px-3 py-2 text-xs font-bold text-black transition-colors hover:bg-white"
          >
            Details
          </Link>
          <Link
            href={getWatchHref(item)}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-red-500 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-red-400"
          >
            Watch
          </Link>
        </div>
      </div>
    </article>
  );
}

function StudioReleaseCard({ item }) {
  const bannerSrc = getBannerImage(item);
  const posterSrc = getPosterImage(item);
  const genres = formatList(item?.genre, 3);
  const synopsis = item?.synopsis || '';
  const producers = formatList(item?.producers, 3);
  const typeLine = `${item?.type || 'Series'}${item?.total_episodes ? ` / ${item.total_episodes} eps` : ''}`;
  const ratingLine = item?.imdb_rating ? `${item.imdb_rating}/10 IMDb` : null;

  return (
    <article
      className="relative overflow-hidden rounded-[26px] bg-white/[0.04] shadow-[0_16px_44px_rgba(0,0,0,0.22)]"
      style={{ contentVisibility: 'auto', containIntrinsicSize: '460px' }}
    >
      <div className="absolute inset-0">
        <div className="relative h-full w-full">
          <Image
            src={bannerSrc}
            alt={item?.name || 'Studio release'}
            fill
            unoptimized
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(4,4,4,0.12)_0%,rgba(4,4,4,0.52)_42%,rgba(4,4,4,0.9)_100%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(239,68,68,0.16),transparent_30%),linear-gradient(180deg,rgba(6,6,6,0.1)_0%,rgba(6,6,6,0.16)_30%,rgba(6,6,6,0.74)_72%,rgba(6,6,6,0.94)_100%)] lg:bg-[radial-gradient(circle_at_24%_18%,rgba(239,68,68,0.14),transparent_22%),linear-gradient(90deg,rgba(6,6,6,0.18)_0%,rgba(6,6,6,0.38)_30%,rgba(6,6,6,0.82)_62%,rgba(6,6,6,0.96)_100%)]" />
        </div>
      </div>

      <div className="relative p-3 sm:p-4">
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-[188px_minmax(0,1fr)] lg:items-stretch">
          <div className="mx-auto w-full max-w-[138px] sm:max-w-[156px] lg:mx-0 lg:max-w-[188px]">
            <div className="rounded-[24px] bg-black/28 p-2 backdrop-blur-sm shadow-[0_16px_40px_rgba(0,0,0,0.24)]">
              <div className="relative aspect-[3/4] overflow-hidden rounded-[20px] bg-[#101010]">
              <Image
                src={posterSrc}
                alt={item?.name || 'Studio release'}
                fill
                unoptimized
                sizes="(max-width: 640px) 138px, (max-width: 1024px) 156px, 188px"
                className="object-cover"
              />
                <div className="absolute inset-0 bg-gradient-to-t from-black/38 via-black/10 to-transparent" />
              </div>
            </div>
          </div>

          <div className="min-w-0 rounded-[22px] bg-black/34 p-4 backdrop-blur-[8px] sm:p-5">
            <div className="flex h-full flex-col">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-2 rounded-full bg-red-500/14 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.28em] text-white/88">
                  <Sparkles className="h-3.5 w-3.5" />
                  Spotlight release
                  </div>
                  <h3 className="mt-3 text-[2rem] font-black leading-[0.98] text-white sm:text-[2.35rem]">
                    {item?.name || 'Untitled release'}
                  </h3>
                  {item?.jname ? <p className="mt-2 text-sm text-white/56">{item.jname}</p> : null}
                </div>
                <StatusPill accent>{item?.status || 'Studio'}</StatusPill>
              </div>

              {synopsis ? (
                <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-white/72 sm:text-[15px] lg:max-w-[60ch]">
                  {synopsis}
                </p>
              ) : null}

              <div className="mt-4 flex flex-wrap gap-2">
                  {genres.map((genre) => (
                    <StatusPill key={`${item?.aid}-${genre}`}>{genre}</StatusPill>
                  ))}
              </div>

              <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:max-w-[520px]">
                <Link
                  href={getWatchHref(item)}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-red-500 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-red-400"
                >
                  <Play className="h-4 w-4" />
                  Watch now
                </Link>
                <Link
                  href={getInfoHref(item)}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-white/[0.08] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-white/[0.12]"
                >
                  <Film className="h-4 w-4" />
                  View details
                </Link>
              </div>

              <div className="mt-4 flex flex-col gap-2.5 text-[13px] text-white/66 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2">
                <span className="inline-flex items-center gap-2">
                  <Film className="h-4 w-4 text-white/35" />
                  <span>{typeLine}</span>
                </span>
                {ratingLine ? (
                  <span className="inline-flex items-center gap-2">
                    <Star className="h-4 w-4 fill-red-400 text-red-400" />
                    <span>{ratingLine}</span>
                  </span>
                ) : null}
              </div>

              {producers.length > 0 ? (
                <p className="mt-3 text-sm leading-relaxed text-white/58">
                  Production / {producers.join(' / ')}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

function CrewCard({ member, canManageStudio = false, onRemoveCrewMember, removingCrewId }) {
  return (
    <div
      className="rounded-[18px] bg-white/[0.035] p-3.5 shadow-[0_10px_30px_rgba(0,0,0,0.12)]"
      style={{ contentVisibility: 'auto', containIntrinsicSize: '124px' }}
    >
      <div className="flex items-start gap-3">
        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl bg-[#111111]">
          <Image
            src={getCrewImage(member)}
            alt={member.name || 'Crew member'}
            fill
            unoptimized
            className="object-cover"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-white">{member.name || 'Crew member'}</p>
              <p className="mt-1 text-sm text-white/70">{member.role || 'Role'}</p>
            </div>
            <StatusPill accent>Crew</StatusPill>
          </div>
          <p className="mt-1 text-[11px] text-white/40">Registered ID: {member.registeredId || 'Unknown'}</p>
          {member.linkedUid ? (
            <Link href={`/profile/${member.linkedUid}`} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-red-200 hover:text-red-100">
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
          className="mt-4 inline-flex items-center gap-2 rounded-full bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-100 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {removingCrewId === member.id ? <BrandSpinner size={14} /> : <Trash2 className="h-3.5 w-3.5" />}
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
  const savedOrder = useMemo(() => normalizeOrder(highlightOrder, creatorContent), [creatorContent, highlightOrder]);
  const orderedCreatorContent = useMemo(() => sortItemsByOrder(creatorContent, savedOrder), [creatorContent, savedOrder]);
  const [draftOrder, setDraftOrder] = useState(savedOrder);
  const [savingOrder, setSavingOrder] = useState(false);
  const [addingCrew, setAddingCrew] = useState(false);
  const [removingCrewId, setRemovingCrewId] = useState('');
  const [archiveQuery, setArchiveQuery] = useState('');
  const deferredArchiveQuery = useDeferredValue(archiveQuery);
  const [visibleArchiveCount, setVisibleArchiveCount] = useState(12);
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
  const highlightLimit = Math.min(12, draftItems.length);
  const highlightEditorItems = useMemo(() => draftItems.slice(0, highlightLimit), [draftItems, highlightLimit]);
  const archiveItems = useMemo(() => {
    const items = orderedCreatorContent.slice(4);
    const query = deferredArchiveQuery.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => buildSearchText(item).includes(query));
  }, [deferredArchiveQuery, orderedCreatorContent]);
  const visibleArchiveItems = useMemo(
    () => archiveItems.slice(0, visibleArchiveCount),
    [archiveItems, visibleArchiveCount]
  );
  const hasMoreArchiveItems = visibleArchiveCount < archiveItems.length;
  const orderHasChanges = useMemo(() => !arraysEqual(draftOrder, savedOrder), [draftOrder, savedOrder]);

  useEffect(() => {
    setVisibleArchiveCount(12);
  }, [deferredArchiveQuery, orderedCreatorContent.length]);

  const moveHighlight = (index, direction) => {
    setDraftOrder((current) => {
      const next = [...current];
      const targetIndex = index + direction;
      if (index < 0 || targetIndex < 0 || index >= highlightLimit || targetIndex >= highlightLimit) return current;
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return next;
    });
  };

  const resetOrder = () => {
    setDraftOrder(savedOrder);
    toast.info('Highlight order reset');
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
    <section
      className="mb-6 overflow-hidden rounded-[24px] bg-white/[0.025] p-3 shadow-[0_16px_48px_rgba(0,0,0,0.2)] backdrop-blur-md sm:p-4"
      style={{ contentVisibility: 'auto', containIntrinsicSize: '1400px' }}
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.05] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.28em] text-red-200">
            <Sparkles className="h-4 w-4" />
            Creator studio archive
          </div>
          <div className="space-y-2">
            <h2 className="text-2xl font-black text-white sm:text-3xl">{studioName} releases and crew</h2>
            <p className="max-w-2xl text-sm leading-relaxed text-white/55">
              This profile shows the studio archive first. {canManageStudio
                ? 'You can reorder the public highlights and manage the crew roster from this page.'
                : 'Only the studio owner can edit the highlight order and crew roster.'}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 lg:items-end">
          {canManageStudio && (
            <Link
              href={`/creator/dashboard${targetProfile.uid !== userProfile?.uid ? `?uid=${targetProfile.uid}` : ''}`}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-red-500 px-6 py-2.5 text-sm font-bold text-white shadow-[0_4px_14px_rgba(239,68,68,0.4)] transition-all hover:scale-[1.02] hover:bg-red-400 sm:w-auto"
            >
              <LayoutDashboard className="h-4 w-4" />
              Creator Dashboard
            </Link>
          )}
          <div className="grid w-full gap-2.5 sm:grid-cols-3 lg:min-w-[380px]">
            <StatTile label="Releases" value={creatorContent.length} accent />
            <StatTile label="Crew" value={crewMembers.length} />
            <StatTile label="Mode" value={canManageStudio ? 'Studio admin' : 'Read only'} />
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)]">
        <div className="space-y-4">
          {featuredItem ? (
            <StudioReleaseCard item={featuredItem} />
          ) : (
            <EmptyState
              icon={Film}
              title={loading ? 'Loading studio archive...' : 'No releases matched this studio yet.'}
              description="The studio profile still shows crew and metadata, but there are no Aniflix entries for this account name right now."
            />
          )}

          <section
            className="rounded-[22px] bg-white/[0.035] p-4 shadow-[0_10px_30px_rgba(0,0,0,0.12)] backdrop-blur-sm"
            style={{ contentVisibility: 'auto', containIntrinsicSize: '840px' }}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-1">
                <p className="text-[11px] uppercase tracking-[0.24em] text-red-200/70">Studio archive</p>
                <h3 className="text-lg font-bold text-white">
                  Browse {archiveItems.length} titles
                </h3>
                <p className="max-w-xl text-sm leading-relaxed text-white/52">
                  Search by title, genre, studio, or synopsis. Only the highlight rail is ordered here.
                </p>
              </div>
              <div className="w-full sm:max-w-sm">
                <input
                  value={archiveQuery}
                  onChange={(event) => setArchiveQuery(event.target.value)}
                  placeholder="Search archive"
                  className="w-full rounded-[18px] bg-[#1b1b1b] px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/25 focus:ring-red-400/30"
                />
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visibleArchiveItems.length > 0 ? (
                visibleArchiveItems.map((item) => (
                  <ArchiveReleaseCard key={item.id || item.aid} item={item} />
                ))
              ) : (
                <div className="sm:col-span-2 xl:col-span-3">
                  <EmptyState
                    icon={Sparkles}
                    title={archiveQuery ? 'No archive matches' : 'Archive is still empty'}
                    description={
                      archiveQuery
                        ? 'Try a different title, genre, or studio keyword.'
                        : 'More studio entries will appear here as the archive grows.'
                    }
                  />
                </div>
              )}
            </div>

            {hasMoreArchiveItems ? (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleArchiveCount((value) => Math.min(value + 12, archiveItems.length))}
                  className="inline-flex items-center gap-2 rounded-full bg-[#1b1b1b] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#242424]"
                >
                  <Plus className="h-4 w-4" />
                  Load more
                </button>
              </div>
            ) : null}
          </section>
        </div>

        <div className="space-y-4">
          <section
            className="rounded-[22px] bg-white/[0.035] p-4 shadow-[0_10px_30px_rgba(0,0,0,0.12)] backdrop-blur-sm"
            style={{ contentVisibility: 'auto', containIntrinsicSize: '420px' }}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-white/35">Studio highlights</p>
                <h3 className="mt-1 text-lg font-bold text-white">Up next</h3>
              </div>
              <Sparkles className="h-5 w-5 text-red-300" />
            </div>

            <div className="mt-4 space-y-3">
              {secondaryItems.length > 0 ? (
                secondaryItems.map((item) => (
                  <Link
                    key={item.id || item.aid}
                    href={getInfoHref(item)}
                    className="group flex gap-3 rounded-[18px] bg-white/[0.035] p-3 transition-colors hover:bg-white/[0.05]"
                    style={{ contentVisibility: 'auto', containIntrinsicSize: '116px' }}
                  >
                    <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-[16px] bg-[#111111]">
                      <Image
                        src={getPosterImage(item)}
                        alt={item?.name || 'Studio release'}
                        fill
                        unoptimized
                        className="object-cover"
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
                <EmptyState
                  icon={Sparkles}
                  title="No secondary highlights yet"
                  description="The archive list will appear here once more studio entries are available."
                />
              )}
            </div>
          </section>

          <section
            className="rounded-[22px] bg-white/[0.035] p-4 shadow-[0_10px_30px_rgba(0,0,0,0.12)] backdrop-blur-sm"
            style={{ contentVisibility: 'auto', containIntrinsicSize: '420px' }}
          >
            <div className="flex items-center gap-3">
              <div className="rounded-2xl bg-red-500/10 p-2 text-red-100">
                <Users className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-red-200/70">Crew roster</p>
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
                <EmptyState
                  icon={Users}
                  title="No crew members linked yet"
                  description="Crew members will show up here once they are added from the studio controls."
                />
              )}
            </div>
          </section>
        </div>
      </div>

      {canManageStudio ? (
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
          <section
            className="rounded-[22px] bg-white/[0.035] p-4 shadow-[0_10px_30px_rgba(0,0,0,0.12)] backdrop-blur-sm"
            style={{ contentVisibility: 'auto', containIntrinsicSize: '560px' }}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-red-200/70">Highlight order</p>
                <h3 className="mt-1 text-lg font-bold text-white">Arrange the public hero rail</h3>
                <p className="mt-1 text-sm text-white/50">
                  Reorder the top {Math.max(highlightLimit, 1)} releases. The rest stay in the archive browser.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={resetOrder}
                  disabled={!orderHasChanges || savingOrder}
                  className="inline-flex items-center gap-2 rounded-full bg-[#1b1b1b] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#242424] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={saveOrder}
                  disabled={!orderHasChanges || savingOrder}
                  className="inline-flex items-center gap-2 rounded-full bg-red-500 px-4 py-2 text-sm font-semibold text-white transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {savingOrder ? <BrandSpinner size={16} /> : <ShieldCheck className="h-4 w-4" />}
                  Save order
                </button>
              </div>
            </div>

            <div className="mt-4 max-h-[420px] space-y-3 overflow-auto pr-1">
              {highlightEditorItems.length > 0 ? (
                highlightEditorItems.map((item, index) => (
                  <div
                    key={`order-${getItemId(item)}`}
                    className="flex items-center gap-3 rounded-[18px] bg-white/[0.035] p-3"
                    style={{ contentVisibility: 'auto', containIntrinsicSize: '96px' }}
                  >
                    <div className="relative h-[4.5rem] w-14 shrink-0 overflow-hidden rounded-[16px] bg-[#111111]">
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
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#111111] text-white transition-colors hover:bg-[#242424] disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label="Move highlight up"
                      >
                        <ChevronUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveHighlight(index, 1)}
                        disabled={index === draftItems.length - 1}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#111111] text-white transition-colors hover:bg-[#242424] disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label="Move highlight down"
                      >
                        <ChevronDown className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <EmptyState
                  icon={Film}
                  title="No releases are available to order yet"
                  description="Once releases are available, you can arrange the public hero rail from here."
                />
              )}
            </div>
          </section>

          <form
            onSubmit={addCrewMember}
            className="rounded-[22px] bg-white/[0.035] p-4 shadow-[0_10px_30px_rgba(0,0,0,0.12)] backdrop-blur-sm"
            style={{ contentVisibility: 'auto', containIntrinsicSize: '560px' }}
          >
            <div className="flex items-center gap-3">
              <div className="rounded-2xl bg-red-500/10 p-2 text-red-100">
                <Plus className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] uppercase tracking-[0.24em] text-red-200/70">Crew management</p>
                <h3 className="text-lg font-bold text-white">Link crew member</h3>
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
                className="w-full rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm text-white outline-none ring-2 ring-white/5 placeholder:text-white/25 transition focus:ring-red-400/30"
              />
              <input
                value={crewRole}
                onChange={(event) => setCrewRole(event.target.value)}
                placeholder="Crew role"
                className="w-full rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm text-white outline-none ring-2 ring-white/5 placeholder:text-white/25 transition focus:ring-red-400/30"
              />
              <input
                value={crewRegisteredId}
                onChange={(event) => setCrewRegisteredId(event.target.value)}
                placeholder="Registered ID"
                className="w-full rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm text-white outline-none ring-2 ring-white/5 placeholder:text-white/25 transition focus:ring-red-400/30"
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
                className="w-full rounded-[18px] bg-[#1f1f1f] px-4 py-3 text-sm text-white outline-none ring-2 ring-white/5 placeholder:text-white/25 transition focus:ring-red-400/30"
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
                className="inline-flex items-center gap-2 rounded-full bg-[#1f1f1f] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#242424]"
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
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-red-500 px-5 py-3 text-sm font-bold text-white transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {addingCrew ? <BrandSpinner size={16} /> : <ImageIcon className="h-4 w-4" />}
              Add crew member
            </button>
          </form>
        </div>
      ) : null}
    </section>
  );
}
