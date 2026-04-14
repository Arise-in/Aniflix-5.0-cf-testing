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
    previewAction: "Preview AniList library",
  },
  {
    value: "mal",
    label: "MyAnimeList",
    eyebrow: "Public profile",
    placeholder: "MAL username or profile id",
    description: "Import from your public MyAnimeList profile by username or numeric id.",
    helper: "Private MAL lists cannot be imported. Numeric profile ids are resolved automatically.",
    previewAction: "Preview MAL library",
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
      ? "border-primary/25 bg-primary/12 text-white"
      : tone === "warning"
        ? "border-amber-400/20 bg-amber-400/10 text-amber-100"
        : "border-white/10 bg-white/[0.04] text-white/78";

  return (
    <div className={cn("rounded-2xl border px-3 py-3", toneClass)}>
      <p className="text-[10px] uppercase tracking-[0.22em] text-white/45">{label}</p>
      <p className="mt-1 text-lg font-semibold text-white">{value}</p>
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
            className="w-[138px] flex-none overflow-hidden rounded-[22px] border border-white/8 bg-white/[0.04] sm:w-[154px] md:w-[168px]"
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
    <div className="flex min-h-[280px] flex-col justify-between rounded-[26px] border border-dashed border-white/10 bg-white/[0.03] p-5">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-primary/75">
          Visual preview
        </p>
        <h4 className="mt-3 text-xl font-semibold text-white">
          {hasLoadedPreview ? "No anime matched this import filter" : "Your selected titles will land here"}
        </h4>
        <p className="mt-2 max-w-[34rem] text-sm leading-relaxed text-white/62">
          {hasLoadedPreview
            ? "Try re-enabling one of the list filters or widening your import statuses."
            : source === "mal"
              ? "Preview posters, progress, and status ribbons before you sync a public MyAnimeList profile."
              : "Preview the AniList statuses you picked before they get written into your Aniflix library."}
        </p>
      </div>
      <div className="mt-6 grid grid-cols-3 gap-3">
        {["Poster rail", "List filter", "Ready to import"].map((item) => (
          <div
            key={item}
            className="rounded-2xl border border-white/8 bg-black/20 px-3 py-4 text-center text-[11px] font-medium text-white/55"
          >
            {item}
          </div>
        ))}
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

  return (
    <section className="relative overflow-hidden rounded-[30px] border border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(var(--primary-color),0.18),transparent_34%),linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0.03))] p-5 md:p-6">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_bottom_right,rgba(255,255,255,0.08),transparent_28%)]" />
      <div className="relative flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/20 bg-primary/14">
          <svg className="h-5 w-5 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 7h16M4 12h16M4 17h10" />
          </svg>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-primary/80">
            Tracker sync
          </p>
          <h3 className="text-[20px] font-semibold text-white md:text-[24px]">
            Import your anime library
          </h3>
          <p className="mt-1 max-w-[38rem] text-[12px] leading-relaxed text-white/62 md:text-[13px]">
            Match your existing AniList or MyAnimeList library to Aniflix without dumping blind data into your profile.
          </p>
        </div>
      </div>

      <div className="relative mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)]">
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            {importSources.map((source) => {
              const isActive = source.value === importSource;
              return (
                <button
                  key={source.value}
                  type="button"
                  onClick={() => selectImportSource(source.value)}
                  className={cn(
                    "rounded-[24px] border px-4 py-4 text-left transition-all duration-300",
                    isActive
                      ? "border-primary/35 bg-primary/12 text-white shadow-[0_20px_60px_-28px_rgba(var(--primary-color),0.65)]"
                      : "border-white/10 bg-white/[0.03] text-white/72 hover:border-white/15 hover:bg-white/[0.05]",
                  )}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-white/42">
                    {source.eyebrow}
                  </p>
                  <p className="mt-2 text-[17px] font-semibold text-white">{source.label}</p>
                  <p className="mt-2 text-[12px] leading-relaxed text-white/58">
                    {source.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="rounded-[26px] border border-white/10 bg-black/20 p-4 md:p-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/45">
                  Account identity
                </p>
                <p className="mt-2 text-[16px] font-semibold text-white">{activeSource.label}</p>
                <p className="mt-1 text-[12px] leading-relaxed text-white/58">{activeSource.helper}</p>
              </div>
              <div className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
                {selectedImportStatuses.length} statuses selected
              </div>
            </div>

            <div className="mt-4 rounded-[22px] border border-white/10 bg-white/[0.04] px-4 py-3.5">
              <input
                value={currentImportInput}
                onChange={(event) => updateImportInput(event.target.value)}
                placeholder={activeSource.placeholder}
                autoComplete="off"
                className="w-full bg-transparent text-[15px] text-white outline-none placeholder:text-white/28"
              />
            </div>

            <div className="mt-4 flex flex-wrap gap-2.5">
              {importStatusOptions.map((option) => {
                const isActive = selectedImportStatuses.includes(option.value);
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => toggleImportStatus(option.value)}
                    className={cn(
                      "rounded-full border px-3.5 py-2 text-[12px] font-medium transition-all duration-300",
                      isActive
                        ? statusToneMap[option.value]
                        : "border-white/10 bg-white/[0.03] text-white/48 hover:border-white/15 hover:bg-white/[0.06]",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 rounded-[22px] border border-white/10 bg-white/[0.03] px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/44">
                After preview
              </p>
              <p className="mt-1 text-[12px] leading-relaxed text-white/56">
                You can narrow the import again by specific list on the right before anything is written to Aniflix.
              </p>
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handlePreview}
                disabled={fetchingPreview || importing}
                className="inline-flex flex-1 items-center justify-center rounded-2xl border border-primary/20 bg-primary px-4 py-3 text-sm font-semibold text-white transition-all duration-300 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-55"
                style={{ boxShadow: "0 22px 50px -28px rgba(var(--primary-color), 0.95)" }}
              >
                {fetchingPreview ? "Loading preview..." : activeSource.previewAction}
              </button>
              <button
                type="button"
                onClick={handleImport}
                disabled={importing || fetchingPreview}
                className="inline-flex flex-1 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-3 text-sm font-semibold text-white transition-all duration-300 hover:border-primary/20 hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {importing
                  ? "Importing..."
                  : importEntries.length > 0
                    ? `Import ${filteredImportEntries.length} anime`
                    : "Import to Aniflix"}
              </button>
            </div>
          </div>

          <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-white/42">
              Before you sync
            </p>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <div className="rounded-2xl border border-white/8 bg-black/20 px-3 py-3">
                <p className="text-sm font-medium text-white">Horizontal poster rail</p>
                <p className="mt-1 text-[12px] text-white/52">
                  Scan your import visually without tall stacked cards breaking the layout.
                </p>
              </div>
              <div className="rounded-2xl border border-white/8 bg-black/20 px-3 py-3">
                <p className="text-sm font-medium text-white">List-safe import filter</p>
                <p className="mt-1 text-[12px] text-white/52">
                  Preview everything first, then decide exactly which lists should actually be written.
                </p>
              </div>
              <div className="rounded-2xl border border-white/8 bg-black/20 px-3 py-3">
                <p className="text-sm font-medium text-white">Adult filter respected</p>
                <p className="mt-1 text-[12px] text-white/52">
                  Your current content preference still applies during import.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-[28px] border border-white/10 bg-black/25 p-4 md:p-5">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.26em] text-primary/75">
                  Import preview
                </p>
                <h4 className="mt-2 text-[19px] font-semibold text-white">
                  {importSummary?.accountLabel
                    ? `${importSummary.accountLabel}'s library`
                    : "Poster-ready selection"}
                </h4>
                <p className="mt-1 text-[12px] leading-relaxed text-white/56">
                  Review the preview, then keep only the lists you want to write into Aniflix.
                </p>
              </div>
              {hasLoadedPreview && (
                <div className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-white/46">
                  {activeSource.label}
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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

            {previewListOptions.length > 0 && (
              <div className="rounded-[22px] border border-white/10 bg-white/[0.03] p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-white/44">
                      Choose lists to import
                    </p>
                    <p className="mt-1 text-[12px] leading-relaxed text-white/56">
                      Toggle any list off to keep it out of your final import.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPreviewLists(previewListOptions.map((option) => option.key))}
                      disabled={allPreviewListsSelected}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] font-semibold text-white/72 transition hover:border-white/15 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPreviewLists([])}
                      disabled={selectedPreviewLists.length === 0}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] font-semibold text-white/58 transition hover:border-white/15 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2.5">
                  {previewListOptions.map((option) => {
                    const isActive = selectedPreviewLists.includes(option.key);
                    return (
                      <button
                        key={option.key}
                        type="button"
                        onClick={() => togglePreviewList(option.key)}
                        className={cn(
                          "rounded-full border px-3.5 py-2 text-left text-[12px] font-medium transition-all duration-300",
                          isActive
                            ? statusToneMap[option.status] || "border-primary/25 bg-primary/12 text-white"
                            : "border-white/10 bg-white/[0.03] text-white/48 hover:border-white/15 hover:bg-white/[0.06]",
                        )}
                      >
                        <span>{option.label}</span>
                        <span className="ml-2 text-[11px] opacity-75">{option.count}</span>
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
                          className="group w-[138px] flex-none overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.04] sm:w-[154px] md:w-[168px]"
                        >
                          <div className="relative aspect-[0.72] overflow-hidden bg-white/5">
                            {entry.coverImage ? (
                              <Image
                                src={entry.coverImage}
                                alt={entry.title || "Anime cover"}
                                fill
                                sizes="168px"
                                className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center bg-white/5 text-[11px] uppercase tracking-[0.22em] text-white/30">
                                No art
                              </div>
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/15 to-transparent" />
                            <div
                              className={cn(
                                "absolute left-3 top-3 rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em]",
                                statusToneMap[entry.status] || statusToneMap.planned,
                              )}
                            >
                              {statusMeta.shortLabel}
                            </div>
                            <div className="absolute bottom-0 left-0 right-0 p-3">
                              <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-white">
                                {entry.title || "Untitled anime"}
                              </p>
                              <p className="mt-1 line-clamp-1 text-[11px] text-white/62">
                                {listMeta.label}
                              </p>
                              <p className="mt-1 text-[11px] text-white/56">
                                {formatDetailCount(entry.progress, entry.episodes)}
                              </p>
                            </div>
                          </div>
                        </motion.article>
                      );
                    })}
                    </div>
                  </div>

                  <div className="rounded-[22px] border border-white/10 bg-white/[0.03] px-4 py-3 text-[12px] text-white/58">
                    {importSummary?.sourceTotal > 0 ? (
                      <>
                        <span className="font-medium text-white/78">{importSummary.sourceTotal}</span> source
                        entries checked, <span className="font-medium text-white/78">{filteredImportEntries.length}</span> currently
                        selected for import from <span className="font-medium text-white/78">{selectedPreviewLists.length}</span> list
                        {selectedPreviewLists.length === 1 ? "" : "s"}.
                        {remainingPreviewCount > 0 ? (
                          <>
                            {" "}The poster rail shows the first <span className="font-medium text-white/78">{previewEntries.length}</span>,
                            with <span className="font-medium text-white/78">+{remainingPreviewCount}</span> more still included in this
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
      </div>
    </section>
  );
}
