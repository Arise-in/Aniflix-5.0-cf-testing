"use client";

import React, { useMemo, useState } from "react";
import { cn } from "@nextui-org/react";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";
import { toast } from "sonner";
import { firestoreService } from "@/lib/firestoreService";

const importSources = [
  {
    value: "anilist",
    label: "AniList",
    eyebrow: "Fast sync",
    placeholder: "AniList username",
    description: "Pull the exact statuses you want from your AniList profile.",
    helper: "Uses your public AniList username and keeps the import native to AniList ids.",
    previewAction: "Preview AniList",
    logo: (className) => (
      <svg className={className} viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
        <path d="M321.92 323.27V136.6c0-10.698-5.887-16.602-16.558-16.602h-36.433c-10.672 0-16.561 5.904-16.561 16.602v88.651c0 2.497 23.996 14.089 24.623 16.541 18.282 71.61 3.972 128.92-13.359 131.6 28.337 1.405 31.455 15.064 10.348 5.731 3.229-38.209 15.828-38.134 52.049-1.406.31.317 7.427 15.282 7.87 15.282h85.545c10.672 0 16.558-5.9 16.558-16.6v-36.524c0-10.698-5.886-16.602-16.558-16.602z" fill="#02a9ff"/>
        <path d="M170.68 120 74.999 393h74.338l16.192-47.222h80.96L262.315 393h73.968l-95.314-273zm11.776 165.28 23.183-75.629 25.393 75.629z" fill="currentColor"/>
      </svg>
    )
  },
  {
    value: "mal",
    label: "MyAnimeList",
    eyebrow: "Public profile",
    placeholder: "MAL username or profile id",
    description: "Import from your public MyAnimeList profile by username or numeric id.",
    helper: "Private MAL lists cannot be imported. Numeric profile ids are resolved automatically.",
    previewAction: "Preview MAL",
    logo: (className) => (
      <svg className={className} viewBox="0 0 256 256" xmlns="http://www.w3.org/2000/svg">
        <path fill="currentColor" d="M30.639 88.41v68.706h17.76v-41.91l15.47 19.773 16.678-19.773v41.91h17.76V88.41h-17.76L63.87 109.823 48.4 88.41Zm151.859 0v68.706h39.08l3.783-14.657h-25.103v-54.05Zm-32.846 0c-21.643 0-35.067 10.21-39.37 25.392-4.199 14.818.342 34.371 10.288 53.789l14.857-10.475s-7.064-9.217-8.394-23.035h21.984v23.035h19.734v-51.68h-19.734v14.967H130.8c1.717-11.197 8.295-17.308 15.469-17.308h25.816l-5.123-14.686z"/>
      </svg>
    )
  },
];

const importStatusOptions = [
  { value: "planned", label: "Plan to watch", shortLabel: "Planned" },
  { value: "watching", label: "Watching", shortLabel: "Watching" },
  { value: "paused", label: "On hold", shortLabel: "On hold" },
  { value: "dropped", label: "Dropped", shortLabel: "Dropped" },
  { value: "completed", label: "Finished", shortLabel: "Finished" },
  { value: "rewatching", label: "Rewatching", shortLabel: "Rewatching" },
];

const statusToneMap = {
  planned: "border-white/15 bg-white/[0.06] text-white/72",
  watching: "border-emerald-400/25 bg-emerald-400/10 text-emerald-100",
  paused: "border-amber-400/25 bg-amber-400/10 text-amber-100",
  dropped: "border-rose-400/25 bg-rose-400/10 text-rose-100",
  completed: "border-sky-400/25 bg-sky-400/10 text-sky-100",
  rewatching: "border-orange-400/25 bg-orange-400/10 text-orange-100",
};

function getStatusMeta(status) {
  return importStatusOptions.find((entry) => entry.value === status) || importStatusOptions[0];
}

function getEntryListMeta(entry) {
  const statusMeta = getStatusMeta(entry?.status);
  return {
    key: String(entry?.sourceListKey || entry?.status || "library"),
    label: String(entry?.sourceListLabel || statusMeta.label || "Library").trim(),
    status: entry?.status || "planned",
  };
}

function buildPreviewListOptions(entries = []) {
  const map = new Map();
  const statusOrder = importStatusOptions.map((option) => option.value);

  entries.forEach((entry) => {
    const meta = getEntryListMeta(entry);
    const existing = map.get(meta.key);

    if (existing) {
      existing.count += 1;
      return;
    }

    map.set(meta.key, {
      ...meta,
      count: 1,
    });
  });

  return Array.from(map.values()).sort((left, right) => {
    const leftIndex = statusOrder.indexOf(left.status);
    const rightIndex = statusOrder.indexOf(right.status);
    const normalizedLeft = leftIndex === -1 ? Number.MAX_SAFE_INTEGER : leftIndex;
    const normalizedRight = rightIndex === -1 ? Number.MAX_SAFE_INTEGER : rightIndex;

    if (normalizedLeft !== normalizedRight) {
      return normalizedLeft - normalizedRight;
    }

    return left.label.localeCompare(right.label);
  });
}

function formatDetailCount(progress, episodes) {
  const watched = Number(progress) || 0;
  const total = Number(episodes) || 0;
  if (watched > 0 && total > 0) return `${watched}/${total} eps`;
  if (watched > 0) return `${watched} eps`;
  if (total > 0) return `${total} eps`;
  return "Library entry";
}

function buildImportSummaryText({ imported, hiddenCount, unmatchedCount, skipped }) {
  const parts = [`Imported ${imported} anime`];
  if (hiddenCount > 0) parts.push(`${hiddenCount} hidden`);
  if (unmatchedCount > 0) parts.push(`${unmatchedCount} unmatched`);
  if (skipped > 0) parts.push(`${skipped} skipped`);
  return parts.join(", ");
}

function SummaryBadge({ label, value, tone = "default" }) {
  const toneClass =
    tone === "accent"
      ? "bg-zinc-100 text-black shadow-lg"
      : tone === "warning"
        ? "bg-amber-400/10 text-amber-200"
        : "bg-white/[0.06] text-white/80";

  return (
    <div className={cn("rounded-[1.25rem] px-3.5 py-3 transition-all duration-300 flex flex-col justify-center", toneClass)}>
      <p className={cn(
        "text-[8px] uppercase tracking-wider mb-1 font-semibold",
        tone === 'accent' ? "text-black/50" : "text-white/40"
      )}>{label}</p>
      <p className={cn(
        "text-xl font-semibold",
        tone === 'accent' ? "text-black" : "text-white"
      )}>{value}</p>
    </div>
  );
}

function PreviewSkeleton() {
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-max gap-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="w-[138px] flex-none overflow-hidden rounded-[22px] bg-white/[0.06] shadow-xl sm:w-[154px] md:w-[168px]"
          >
            <div className="aspect-[0.72] animate-pulse bg-white/10" />
            <div className="space-y-2 p-3">
              <div className="h-3 animate-pulse rounded-full bg-white/10" />
              <div className="h-3 w-2/3 animate-pulse rounded-full bg-white/10" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyPreviewState({ source, hasLoadedPreview }) {
  return (
    <div className="flex min-h-[320px] flex-col justify-center items-center text-center rounded-[3rem] bg-white/[0.02] p-8 shadow-inner border border-white/[0.02]">
      <div className="max-w-md">
        <div className="w-16 h-16 rounded-full bg-white/[0.03] flex items-center justify-center mx-auto mb-6">
           <svg className="w-8 h-8 text-white/20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
           </svg>
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-primary/60 mb-3">
          Visual preview
        </p>
        <h4 className="text-2xl font-semibold text-white mb-3">
          {hasLoadedPreview ? "No anime matched" : "Ready for selection"}
        </h4>
        <p className="text-[13px] leading-relaxed text-white/30">
          {hasLoadedPreview
            ? "Try adjusting your filters on the left to find the titles you're looking for."
            : source === "mal"
              ? "Preview posters, progress, and status ribbons before you sync your MyAnimeList profile."
              : "Preview the AniList statuses you picked before they land in your Aniflix library."}
        </p>
      </div>
    </div>
  );
}

export default function LibraryImportPanel({ user, refreshUserProfile }) {
  const [importSource, setImportSource] = useState("anilist");
  const [importInputs, setImportInputs] = useState({ anilist: "", mal: "" });
  const [selectedImportStatuses, setSelectedImportStatuses] = useState(
    importStatusOptions.map((option) => option.value),
  );
  const [selectedPreviewLists, setSelectedPreviewLists] = useState([]);
  const [fetchingPreview, setFetchingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importEntries, setImportEntries] = useState([]);
  const [importSummary, setImportSummary] = useState(null);

  const activeSource = useMemo(
    () => importSources.find((source) => source.value === importSource) || importSources[0],
    [importSource],
  );
  const currentImportInput = importInputs[importSource] || "";
  const previewListOptions = useMemo(() => buildPreviewListOptions(importEntries), [importEntries]);
  const filteredImportEntries = useMemo(() => {
    if (!importEntries.length || selectedPreviewLists.length === 0) {
      return [];
    }

    const activeListKeys = new Set(selectedPreviewLists);
    return importEntries.filter((entry) => activeListKeys.has(getEntryListMeta(entry).key));
  }, [importEntries, selectedPreviewLists]);
  const previewEntries = filteredImportEntries.slice(0, 10);
  const remainingPreviewCount = Math.max(0, filteredImportEntries.length - previewEntries.length);
  const allPreviewListsSelected =
    previewListOptions.length > 0 && selectedPreviewLists.length === previewListOptions.length;

  const resetPreview = () => {
    setImportEntries([]);
    setImportSummary(null);
    setSelectedPreviewLists([]);
  };

  const syncSelectedPreviewLists = (entries) => {
    setSelectedPreviewLists(buildPreviewListOptions(entries).map((option) => option.key));
  };

  const toggleImportStatus = (value) => {
    setSelectedImportStatuses((current) => (
      current.includes(value)
        ? current.filter((entry) => entry !== value)
        : [...current, value]
    ));
    resetPreview();
  };

  const togglePreviewList = (value) => {
    setSelectedPreviewLists((current) => (
      current.includes(value)
        ? current.filter((entry) => entry !== value)
        : [...current, value]
    ));
  };

  const updateImportInput = (value) => {
    setImportInputs((current) => ({
      ...current,
      [importSource]: value,
    }));
    resetPreview();
  };

  const selectImportSource = (value) => {
    setImportSource(value);
    resetPreview();
  };

  const fetchImportPreview = async () => {
    const identity = String(currentImportInput || "").trim();

    if (!identity) {
      throw new Error(
        importSource === "mal"
          ? "Enter your MyAnimeList username or profile id"
          : "Enter your AniList username",
      );
    }

    if (selectedImportStatuses.length === 0) {
      throw new Error("Select at least one status to import");
    }

    const endpoint =
      importSource === "mal" ? "/api/mal/import-list" : "/api/anilist/import-list";
    const payload =
      importSource === "mal"
        ? { usernameOrId: identity, statuses: selectedImportStatuses }
        : { username: identity, statuses: selectedImportStatuses };

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const json = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(json?.error || "Failed to fetch import preview");
    }

    const entries = Array.isArray(json?.entries) ? json.entries : [];
    setImportEntries(entries);
    syncSelectedPreviewLists(entries);
    setImportSummary({
      source: importSource,
      accountLabel:
        json?.user?.name ||
        json?.user?.username ||
        (importSource === "mal" ? identity : identity),
      total: Number(json?.total ?? entries.length),
      hiddenCount: Number(json?.hiddenCount || 0),
      unmatchedCount: Number(json?.unmatchedCount || 0),
      resolvedCount: Number(json?.resolvedCount ?? entries.length),
      sourceTotal: Number(json?.sourceTotal ?? entries.length),
      user: json?.user || null,
    });

    return { entries, summary: json };
  };

  const handlePreview = async () => {
    setFetchingPreview(true);
    try {
      const { entries, summary } = await fetchImportPreview();
      if (entries.length === 0) {
        toast.message("No matching anime were found for this import selection");
        return;
      }

      const hiddenCount = Number(summary?.hiddenCount || 0);
      const unmatchedCount = Number(summary?.unmatchedCount || 0);
      const listCount = buildPreviewListOptions(entries).length;
      const suffixParts = [];
      if (hiddenCount > 0) suffixParts.push(`${hiddenCount} hidden`);
      if (unmatchedCount > 0) suffixParts.push(`${unmatchedCount} unmatched`);

      toast.success(
        `Loaded ${entries.length} anime across ${listCount} list${listCount === 1 ? "" : "s"}${suffixParts.length ? `, ${suffixParts.join(", ")}` : ""}`,
      );
    } catch (error) {
      toast.error(error?.message || "Failed to fetch import preview");
    } finally {
      setFetchingPreview(false);
    }
  };

  const handleImport = async () => {
    if (!user?.uid) {
      toast.error("Please sign in to import a library");
      return;
    }

    setImporting(true);

    try {
      let entries = filteredImportEntries;
      let summary = importSummary;

      if (!importEntries.length) {
        const result = await fetchImportPreview();
        entries = result.entries;
        summary = {
          hiddenCount: Number(result.summary?.hiddenCount || 0),
          unmatchedCount: Number(result.summary?.unmatchedCount || 0),
        };
      } else if (selectedPreviewLists.length === 0) {
        throw new Error("Choose at least one list to import");
      }

      if (!entries.length) {
        toast.message("No anime are currently selected for import");
        return;
      }

      const result = await firestoreService.importAnimeStatuses(user.uid, entries);
      await refreshUserProfile?.();

      const imported = Number(result?.imported || 0);
      const skipped = Number(result?.skipped || 0);
      const hiddenCount = Number(summary?.hiddenCount || 0);
      const unmatchedCount = Number(summary?.unmatchedCount || 0);

      toast.success(
        buildImportSummaryText({
          imported,
          hiddenCount,
          unmatchedCount,
          skipped,
        }),
      );
    } catch (error) {
      toast.error(error?.message || "Failed to import library");
    } finally {
      setImporting(false);
    }
  };

  const hasLoadedPreview = Boolean(importSummary);

  const visualPreviewContent = (
    <div className="rounded-[3rem] bg-black/40 px-2 py-6 md:p-8 shadow-2xl backdrop-blur-3xl">
      <div className="flex flex-col gap-5">
        {previewListOptions.length > 0 && (
          <div className="rounded-[2rem] bg-white/[0.04] p-6 shadow-lg">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/30">
                  Choose lists to import
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-white/40">
                  Toggle any list off to keep it out of your final import.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedPreviewLists(previewListOptions.map((option) => option.key))}
                  disabled={allPreviewListsSelected}
                  className="rounded-full bg-white/[0.08] px-4 py-2 text-[11px] font-semibold text-white/70 transition hover:bg-white/[0.15] disabled:cursor-not-allowed disabled:opacity-30"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPreviewLists([])}
                  disabled={selectedPreviewLists.length === 0}
                  className="rounded-full bg-white/[0.08] px-4 py-2 text-[11px] font-semibold text-white/50 transition hover:bg-white/[0.15] disabled:cursor-not-allowed disabled:opacity-30"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              {previewListOptions.map((option) => {
                const isActive = selectedPreviewLists.includes(option.key);
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => togglePreviewList(option.key)}
                    className={cn(
                      "rounded-full px-4 py-2.5 text-left text-[12px] font-semibold transition-all duration-500 shadow-md",
                      isActive
                        ? (statusToneMap[option.status] || "bg-primary text-white").replace('border-', 'ring-1 ring-')
                        : "bg-white/[0.05] text-white/40 hover:bg-white/[0.1] hover:text-white/60",
                    )}
                  >
                    <span>{option.label}</span>
                    <span className="ml-2 text-[11px] opacity-60 font-semibold">{option.count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <AnimatePresence mode="wait">
          {fetchingPreview ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <PreviewSkeleton />
            </motion.div>
          ) : filteredImportEntries.length > 0 ? (
            <motion.div
              key="preview"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <div className="overflow-x-auto pb-2">
                <div className="flex min-w-max gap-3">
                {previewEntries.map((entry, index) => {
                  const statusMeta = getStatusMeta(entry.status);
                  const listMeta = getEntryListMeta(entry);
                  return (
                    <motion.article
                      key={`${entry.animeId}-${entry.status}-${index}`}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.03 }}
                      className="group w-[110px] flex-none overflow-hidden rounded-[20px] bg-white/[0.04] sm:w-[124px] md:w-[134px] shadow-2xl transition-all hover:bg-white/[0.08]"
                    >
                      <div className="relative aspect-[0.72] overflow-hidden bg-white/5">
                        {entry.coverImage ? (
                          <Image
                            src={entry.coverImage}
                            alt={entry.title || "Anime cover"}
                            fill
                            sizes="134px"
                            className="object-cover transition-transform duration-700 group-hover:scale-110"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center bg-white/5 text-[11px] uppercase tracking-[0.22em] text-white/30">
                            No art
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t font-semibold via-black/20 to-transparent" />
                        <div
                          className={cn(
                            "absolute left-3 top-3 rounded-full px-2.5 py-1 text-[9px] font-semibold uppercase tracking-[0.15em] shadow-lg",
                            (statusToneMap[entry.status] || statusToneMap.planned).replace('border-', 'ring-1 ring-'),
                          )}
                        >
                          {statusMeta.shortLabel}
                        </div>
                        <div className="absolute bottom-0 left-0 right-0 p-4">
                          <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-white group-hover:text-primary transition-colors">
                            {entry.title || "Untitled anime"}
                          </p>
                          <div className="mt-2 flex items-center justify-between opacity-60">
                            <p className="text-[10px] font-semibold uppercase tracking-wider">
                              {listMeta.label}
                            </p>
                            <p className="text-[10px] font-semibold">
                              {formatDetailCount(entry.progress, entry.episodes)}
                            </p>
                          </div>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
                </div>
              </div>

              <div className="rounded-[1.5rem] bg-white/[0.04] px-5 py-4 text-[12px] text-white/40 shadow-inner">
                {importSummary?.sourceTotal > 0 ? (
                  <>
                    <span className="font-semibold text-white/70">{importSummary.sourceTotal}</span> source
                    entries checked, <span className="font-semibold text-white/70">{filteredImportEntries.length}</span> currently
                    selected for import from <span className="font-semibold text-white/70">{selectedPreviewLists.length}</span> list
                    {selectedPreviewLists.length === 1 ? "" : "s"}.
                    {remainingPreviewCount > 0 ? (
                      <>
                        {" "}The poster rail shows the first <span className="font-semibold text-white/70">{previewEntries.length}</span>,
                        with <span className="font-semibold text-white/70">+{remainingPreviewCount}</span> more still included in this
                        filtered selection.
                      </>
                    ) : null}
                  </>
                ) : (
                  "Your preview is ready."
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
            >
              <EmptyPreviewState source={importSource} hasLoadedPreview={hasLoadedPreview} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );

  return (
    <section className="relative overflow-hidden rounded-[3rem] bg-[radial-gradient(circle_at_top_left,rgba(var(--primary-color),0.12),transparent_40%),linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] p-2 md:p-8 shadow-2xl backdrop-blur-3xl">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_bottom_right,rgba(255,255,255,0.05),transparent_30%)]" />
      <div className="relative flex flex-col md:flex-row md:items-center gap-6">
        <div className="flex h-16 w-16 items-center justify-center rounded-[1.5rem] bg-primary/10 shadow-inner">
          <svg className="h-8 w-8 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 7h16M4 12h16M4 17h10" />
          </svg>
        </div>
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-primary/70">
            Tracker sync
          </p>
          <h3 className="text-3xl font-semibold text-white tracking-tight">
            Import library
          </h3>
          <p className="max-w-2xl text-[13px] leading-relaxed text-white/40 font-semibold">
            Seamlessly match your AniList or MyAnimeList library to Aniflix without any blind data dumps.
          </p>
        </div>
      </div>

      <div className="mt-6 space-y-6">
        {/* Step 1 & 2: Summary & Sources / Identity */}
        <div className="grid gap-5 xl:grid-cols-2">
          {/* Summary Header */}
          <div className="rounded-[2.5rem] bg-white/[0.03] p-6 md:p-8 shadow-inner flex flex-col justify-between">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-primary/70">
                  Import preview
                </p>
                <h4 className="mt-2 text-[22px] font-semibold text-white">
                  {importSummary?.accountLabel
                    ? `${importSummary.accountLabel}'s library`
                    : "Poster-ready selection"}
                </h4>
                <p className="mt-1 text-[13px] leading-relaxed text-white/40">
                  Review the preview, then keep only the lists you want to write into Aniflix.
                </p>
              </div>
              {hasLoadedPreview && (
                <div className="rounded-full bg-primary/10 px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-primary">
                  {activeSource.label}
                </div>
              )}
            </div>

            <div className="mt-6 grid gap-3 grid-cols-2 md:grid-cols-4">
              <SummaryBadge
                label="Selected"
                value={filteredImportEntries.length}
                tone="accent"
              />
              <SummaryBadge
                label="Lists"
                value={previewListOptions.length ? `${selectedPreviewLists.length}/${previewListOptions.length}` : "0"}
              />
              <SummaryBadge
                label="Hidden"
                value={importSummary?.hiddenCount ?? 0}
                tone={Number(importSummary?.hiddenCount || 0) > 0 ? "warning" : "default"}
              />
              <SummaryBadge
                label="Unmatched"
                value={importSummary?.unmatchedCount ?? 0}
              />
            </div>
          </div>

          {/* Source Selection Buttons */}
          <div className="grid gap-3 sm:grid-cols-2">
            {importSources.map((source) => {
              const isActive = source.value === importSource;
              return (
                <button
                  key={source.value}
                  type="button"
                  onClick={() => selectImportSource(source.value)}
                  className={cn(
                    "rounded-[1.5rem] px-5 py-4 text-left transition-all duration-500 relative overflow-hidden group",
                    isActive
                      ? "bg-zinc-100 text-black shadow-xl scale-[1.02]"
                      : "bg-white/[0.04] text-white/70 hover:bg-white/[0.08] hover:scale-[1.01] shadow-lg",
                  )}
                >
                  <div className="flex items-center justify-between gap-4 mb-2">
                    <p className={cn(
                      "text-[9px] font-semibold uppercase tracking-[0.2em]",
                      isActive ? "text-black/40" : "text-white/40"
                    )}>
                      {source.eyebrow}
                    </p>
                    {source.logo(cn("w-6 h-6 transition-transform group-hover:scale-110", isActive ? "text-black/80" : "text-white/80"))}
                  </div>
                  <p className="text-base font-semibold">{source.label}</p>
                  <p className={cn(
                    "mt-1.5 text-[11px] leading-relaxed",
                    isActive ? "text-black/60" : "text-white/40"
                  )}>
                    {source.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3: Account Identity (Full width or split) */}
        <div className="rounded-[2.5rem] bg-white/[0.03] p-5 md:p-7 shadow-inner">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/30">
                Account identity
              </p>
              <div className="flex items-center gap-3 mt-1.5">
                {activeSource.logo("w-5 h-5 text-white/80")}
                <p className="text-base font-semibold text-white">{activeSource.label}</p>
                <div className="rounded-full bg-white/[0.05] px-3 py-1 text-[9px] font-semibold uppercase tracking-wider text-white/40">
                  {selectedImportStatuses.length} selected
                </div>
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-white/40">{activeSource.helper}</p>
            </div>
          </div>

          <div className="mt-6 flex flex-col lg:flex-row gap-6">
            <div className="flex-1 space-y-4">
              <div className="rounded-[1.5rem] bg-white/[0.06] px-5 py-4 shadow-xl transition-all hover:bg-white/[0.08]">
                <input
                  value={currentImportInput}
                  onChange={(event) => updateImportInput(event.target.value)}
                  placeholder={activeSource.placeholder}
                  autoComplete="off"
                  className="w-full bg-transparent text-[16px] font-medium text-white outline-none placeholder:text-white/20"
                />
              </div>

              <div className="flex flex-wrap gap-2.5">
                {importStatusOptions.map((option) => {
                  const isActive = selectedImportStatuses.includes(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => toggleImportStatus(option.value)}
                      className={cn(
                        "rounded-full px-4 py-2.5 text-[12px] font-semibold transition-all duration-500 hover:scale-[1.05] shadow-lg",
                        isActive
                          ? "bg-zinc-100 text-black shadow-xl"
                          : "bg-white/[0.05] text-white/40 hover:bg-white/[0.1] hover:text-white/60",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:w-80 space-y-4">
              <div className="rounded-2xl bg-white/[0.03] px-4 py-3 border border-white/[0.02]">
                <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-white/30">
                  Next Step
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-white/40">
                  Generate the preview below to filter specific lists before final import.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={handlePreview}
                  disabled={fetchingPreview || importing}
                  className="inline-flex items-center justify-center rounded-2xl bg-white px-5 py-3.5 text-[13px] font-semibold text-black transition-all duration-500 hover:brightness-110 hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-40 shadow-xl"
                  style={{ boxShadow: "0 15px 35px -12px rgba(255, 255, 255, 0.3)" }}
                >
                  {fetchingPreview ? "Loading..." : activeSource.previewAction}
                </button>
                <button
                  type="button"
                  onClick={handleImport}
                  disabled={importing || fetchingPreview}
                  className="inline-flex items-center justify-center rounded-2xl bg-white/[0.06] px-5 py-3.5 text-[13px] font-semibold text-white transition-all duration-500 hover:bg-white/[0.1] hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-40 shadow-lg"
                >
                  {importing
                    ? "Importing..."
                    : importEntries.length > 0
                      ? `Import (${filteredImportEntries.length})`
                      : "Import to Aniflix"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Visual Preview Section (Now above 'Before you sync') */}
        {visualPreviewContent}
      </div>

      {/* Full Width Bottom Section */}
      <div className="mt-6 rounded-[2rem] bg-white/[0.04] p-5 md:p-6 shadow-xl">
        <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-white/30">
          Before you sync
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl bg-white/[0.04] px-4 py-4 shadow-sm border border-white/[0.02]">
            <p className="text-sm font-semibold text-white">Horizontal poster rail</p>
            <p className="mt-1 text-[12px] text-white/40 leading-relaxed">
              Scan your import visually without tall stacked cards breaking the layout.
            </p>
          </div>
          <div className="rounded-2xl bg-white/[0.04] px-4 py-4 shadow-sm border border-white/[0.02]">
            <p className="text-sm font-semibold text-white">List-safe import filter</p>
            <p className="mt-1 text-[12px] text-white/40 leading-relaxed">
              Preview everything first, then decide exactly which lists should actually be written.
            </p>
          </div>
          <div className="rounded-2xl bg-white/[0.04] px-4 py-4 shadow-sm border border-white/[0.02]">
            <p className="text-sm font-semibold text-white">Adult filter respected</p>
            <p className="mt-1 text-[12px] text-white/40 leading-relaxed">
              Your current content preference still applies during import.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
