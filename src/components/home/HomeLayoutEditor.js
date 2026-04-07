"use client";

import React, { useEffect, useMemo } from "react";
import { AnimatePresence, motion, Reorder } from "framer-motion";
import { ChevronDown, ChevronUp, GripVertical, Eye, EyeOff, LayoutGrid, Sparkles, X } from "lucide-react";
import { useStore } from "zustand";

import { useHomeLayoutEditor, useSettings } from "@/lib/store";
import {
  HOME_LAYOUT_MODES,
  HOME_SECTION_BY_ID,
  HOME_SECTION_ORDER,
  normalizeHomeLayoutSettings,
} from "@/lib/homeLayout";

function updateHomeLayout(currentSettings, patch = {}) {
  const next = normalizeHomeLayoutSettings(currentSettings);
  return {
    ...patch,
    homeLayoutMode: patch.homeLayoutMode || next.mode,
    homeLayoutOrder: patch.homeLayoutOrder || next.order,
    homeLayoutHidden: patch.homeLayoutHidden || next.hidden,
  };
}

function ModePill({ active, label, description, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex-1 rounded-[16px] px-4 py-3 text-left transition-all duration-200 ${
        active ? "bg-white/[0.10] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]" : "bg-white/[0.03] text-white/72 hover:bg-white/[0.06]"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-[14px] font-semibold tracking-[-0.02em]">{label}</span>
        {active ? <span className="h-2 w-2 rounded-full bg-primary shadow-[0_0_12px_rgba(var(--primary-color),0.65)]" /> : null}
      </div>
      <p className="mt-1 text-[11px] leading-snug text-white/45">{description}</p>
    </button>
  );
}

function SectionRow({
  section,
  index,
  isVisible,
  isCustom,
  onToggle,
  onMoveUp,
  onMoveDown,
}) {
  const baseRowClass =
    "group flex items-center gap-3 rounded-[18px] border border-white/[0.04] bg-white/[0.02] px-3 py-3 transition-all duration-200 hover:bg-white/[0.05]";
  const activeRowClass = isVisible
    ? "opacity-100"
    : "opacity-40 saturate-50";

  return (
    <div className={`${baseRowClass} ${activeRowClass}`}>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-white/[0.06] text-white/55">
        {isCustom ? <GripVertical size={18} /> : <LayoutGrid size={18} />}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-[14px] font-semibold text-white">{section.label}</p>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] ${isVisible ? "bg-emerald-500/15 text-emerald-200" : "bg-white/8 text-white/45"}`}>
            {isVisible ? "On" : "Off"}
          </span>
        </div>
        <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-white/45">{section.description}</p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={!isCustom || index === 0}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/8 bg-white/[0.04] text-white/70 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
          aria-label={`Move ${section.label} up`}
        >
          <ChevronUp size={15} />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={!isCustom || index === HOME_SECTION_ORDER.length - 1}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/8 bg-white/[0.04] text-white/70 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
          aria-label={`Move ${section.label} down`}
        >
          <ChevronDown size={15} />
        </button>
        <button
          type="button"
          onClick={onToggle}
          disabled={!isCustom}
          className={`inline-flex h-9 min-w-[72px] items-center justify-center gap-1 rounded-full border px-3 text-[11px] font-semibold transition ${
            isVisible
              ? "border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/[0.08]"
              : "border-primary/30 bg-primary/15 text-primary/80 hover:bg-primary/20"
          } disabled:cursor-not-allowed disabled:opacity-35`}
        >
          {isVisible ? <Eye size={14} /> : <EyeOff size={14} />}
          <span>{isVisible ? "Shown" : "Hidden"}</span>
        </button>
      </div>
    </div>
  );
}

export default function HomeLayoutEditor() {
  const isOpen = useHomeLayoutEditor((state) => state.isOpen);
  const close = useHomeLayoutEditor((state) => state.close);
  const settings = useStore(useSettings, (state) => state.settings);
  const updateSettings = useSettings((state) => state.updateSettings);

  const layout = useMemo(() => normalizeHomeLayoutSettings(settings ?? {}), [settings]);

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return undefined;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
    };
  }, [isOpen]);

  const orderedSections = useMemo(
    () => layout.order.map((id) => HOME_SECTION_BY_ID[id]).filter(Boolean),
    [layout.order],
  );

  const visibleCount = orderedSections.filter((section) => layout.mode !== "custom" || layout.hidden?.[section.id] !== true).length;

  const setDefaultMode = () => {
    updateSettings({ homeLayoutMode: "default" });
  };

  const enableCustomMode = () => {
    updateSettings((current) => {
      const next = normalizeHomeLayoutSettings({
        homeLayoutMode: "custom",
        homeLayoutOrder: current?.homeLayoutOrder,
        homeLayoutHidden: current?.homeLayoutHidden,
      });
      return updateHomeLayout(current, {
        homeLayoutMode: "custom",
        homeLayoutOrder: next.order,
        homeLayoutHidden: next.hidden,
      });
    });
  };

  const handleReorder = (nextOrder) => {
    if (layout.mode !== "custom") return;
    updateSettings((current) => updateHomeLayout(current, {
      homeLayoutMode: "custom",
      homeLayoutOrder: nextOrder,
    }));
  };

  const toggleSection = (id) => {
    if (layout.mode !== "custom") return;
    updateSettings((current) => {
      const next = normalizeHomeLayoutSettings(current);
      const hidden = { ...next.hidden };
      if (hidden[id]) {
        delete hidden[id];
      } else {
        hidden[id] = true;
      }
      return updateHomeLayout(current, {
        homeLayoutMode: "custom",
        homeLayoutHidden: hidden,
      });
    });
  };

  const moveSection = (id, direction) => {
    if (layout.mode !== "custom") return;
    updateSettings((current) => {
      const next = normalizeHomeLayoutSettings(current);
      const order = [...next.order];
      const fromIndex = order.indexOf(id);
      if (fromIndex === -1) return current;
      const toIndex = Math.max(0, Math.min(order.length - 1, fromIndex + direction));
      if (fromIndex === toIndex) return current;
      const [item] = order.splice(fromIndex, 1);
      order.splice(toIndex, 0, item);
      return updateHomeLayout(current, {
        homeLayoutMode: "custom",
        homeLayoutOrder: order,
      });
    });
  };

  const panel = (
    <motion.aside
      role="dialog"
      aria-modal="true"
      aria-label="Home layout editor"
      initial={{ opacity: 0, y: 18, x: 24 }}
      animate={{ opacity: 1, y: 0, x: 0 }}
      exit={{ opacity: 0, y: 18, x: 24 }}
      transition={{ duration: 0.24, ease: [0.2, 0.9, 0.2, 1] }}
      className="relative pointer-events-auto flex h-[min(88svh,820px)] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[28px] border border-white/[0.08] bg-black/60 shadow-[0_28px_100px_rgba(0,0,0,0.6)] backdrop-blur-[32px] md:h-[calc(100svh-2rem)] md:w-[min(92vw,520px)] md:rounded-l-[28px] md:rounded-tr-none"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(var(--primary-color),0.12),transparent_40%),radial-gradient(circle_at_bottom_left,rgba(255,255,255,0.03),transparent_40%)]" />

      <div className="relative z-10 flex items-center justify-between gap-4 border-b border-white/[0.05] px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/8 bg-white/[0.04] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.24em] text-white/55">
            <Sparkles size={12} />
            Home Layout
          </div>
          <h2 className="mt-3 text-[22px] font-semibold tracking-[-0.03em] text-white">
            Arrange the home screen
          </h2>
          <p className="mt-1 max-w-[42ch] text-[13px] leading-snug text-white/50">
            Keep the default order or switch to custom and move every section into place.
          </p>
        </div>

        <button
          type="button"
          onClick={close}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/8 bg-white/[0.04] text-white/70 transition hover:bg-white/[0.08] hover:text-white"
          aria-label="Close layout editor"
        >
          <X size={18} />
        </button>
      </div>

      <div className="relative z-10 border-b border-white/[0.05] px-4 py-4 sm:px-5">
        <div className="flex gap-2 rounded-[18px] bg-white/[0.03] p-1.5 border border-white/[0.05]">
          {HOME_LAYOUT_MODES.map((option) => (
            <ModePill
              key={option.value}
              active={layout.mode === option.value}
              label={option.label}
              description={option.description}
              onClick={option.value === "custom" ? enableCustomMode : setDefaultMode}
            />
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 text-[12px] text-white/45">
          <span>{layout.mode === "custom" ? `${visibleCount} sections visible` : "Default mode is active"}</span>
          <span>{HOME_SECTION_ORDER.length} total sections</span>
        </div>
      </div>

      <div className="relative z-10 flex-1 min-h-0 overflow-y-auto px-3 py-3 sm:px-4 custom-scrollbar" data-lenis-prevent>
        <div className="mb-3 rounded-[20px] border border-white/[0.05] bg-white/[0.02] px-4 py-3 text-[12px] leading-snug text-white/50">
          <strong className="font-semibold text-white/75">Tip:</strong> drag the grip to reorder. Hidden sections stay in your custom layout so you can turn them back on later.
        </div>

        {layout.mode === "custom" ? (
          <Reorder.Group
            axis="y"
            values={layout.order}
            onReorder={handleReorder}
            className="space-y-2"
            layoutScroll
          >
            {orderedSections.map((section, index) => (
              <Reorder.Item
                key={section.id}
                value={section.id}
                dragElastic={0.12}
                whileDrag={{ scale: 1.01 }}
                className="cursor-grab active:cursor-grabbing"
              >
                <SectionRow
                  section={section}
                  index={index}
                  isVisible={layout.hidden?.[section.id] !== true}
                  isCustom
                  onToggle={() => toggleSection(section.id)}
                  onMoveUp={() => moveSection(section.id, -1)}
                  onMoveDown={() => moveSection(section.id, 1)}
                />
              </Reorder.Item>
            ))}
          </Reorder.Group>
        ) : (
          <div className="space-y-2">
            {orderedSections.map((section, index) => (
              <SectionRow
                key={section.id}
                section={section}
                index={index}
                isVisible={true}
                isCustom={false}
                onToggle={() => {}}
                onMoveUp={() => {}}
                onMoveDown={() => {}}
              />
            ))}
          </div>
        )}
      </div>
    </motion.aside>
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center md:items-stretch md:justify-end">
          <motion.button
            type="button"
            aria-label="Close home layout editor backdrop"
            className="absolute inset-0 bg-black/65 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
          />
          <div className="relative z-10 flex h-full w-full items-end justify-center p-0 md:items-stretch md:justify-end md:p-4">
            {panel}
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
