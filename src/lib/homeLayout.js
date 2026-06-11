export const HOME_LAYOUT_MODES = [
  {
    value: "default",
    label: "Default",
    description: "Keeps the curated home order.",
  },
  {
    value: "custom",
    label: "Custom",
    description: "Unlocks drag, hide, and reorder controls.",
  },
];

export const HOME_SECTION_DEFS = [
  {
    id: "social-prompt",
    label: "Social Prompt",
    description: "Community prompt and sharing entry point.",
  },
  {
    id: "hero",
    label: "Hero Spotlight",
    description: "Featured banner and play action.",
  },
  {
    id: "new-on-aniflix",
    label: "New On Aniflix",
    description: "Freshly added titles with adaptive thumbnails.",
  },
  {
    id: "home-banners",
    label: "Promo Banners",
    description: "Sliding promotional banners.",
  },
  {
    id: "exclusives",
    label: "Aniflix Exclusives",
    description: "Curated spotlight carousel.",
  },
  {
    id: "continue-watching",
    label: "Continue Watching",
    description: "Resume where you left off.",
  },
  {
    id: "explore-anime",
    label: "Explore Anime",
    description: "Trending, popular, top rated, and upcoming picks.",
  },
  {
    id: "schedule",
    label: "Schedule",
    description: "Community schedule and genre highlights.",
  },
  {
    id: "movies",
    label: "Movies",
    description: "Movie picks from the catalog.",
  },
  {
    id: "recent-updates",
    label: "Recently Updated",
    description: "Latest episode feed.",
  },
  {
    id: "featured-grid",
    label: "Featured Grid",
    description: "Mixed discovery grid.",
  },
];

export const HOME_SECTION_ORDER = HOME_SECTION_DEFS.map((section) => section.id);

export const HOME_SECTION_BY_ID = HOME_SECTION_DEFS.reduce((acc, section) => {
  acc[section.id] = section;
  return acc;
}, {});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeOrder(order) {
  const seen = new Set();
  const next = [];

  for (const id of Array.isArray(order) ? order : []) {
    const key = String(id || "").trim();
    if (!key || !HOME_SECTION_BY_ID[key] || seen.has(key)) continue;
    seen.add(key);
    next.push(key);
  }

  for (const id of HOME_SECTION_ORDER) {
    if (seen.has(id)) continue;
    seen.add(id);
    next.push(id);
  }

  return next;
}

function normalizeHiddenMap(hidden) {
  if (!isPlainObject(hidden)) return {};
  return Object.entries(hidden).reduce((acc, [id, value]) => {
    const key = String(id || "").trim();
    if (!key || !HOME_SECTION_BY_ID[key]) return acc;
    if (value === true) acc[key] = true;
    return acc;
  }, {});
}

export function createDefaultHomeLayout() {
  return {
    mode: "default",
    order: [...HOME_SECTION_ORDER],
    hidden: {},
  };
}

export function normalizeHomeLayoutSettings(settings = {}) {
  const mode = settings?.homeLayoutMode === "custom" ? "custom" : "default";
  const order = normalizeOrder(settings?.homeLayoutOrder);
  const hidden = normalizeHiddenMap(settings?.homeLayoutHidden);

  return {
    mode,
    order: mode === "custom" ? order : [...HOME_SECTION_ORDER],
    hidden: mode === "custom" ? hidden : {},
  };
}

export function getHomeSection(id) {
  return HOME_SECTION_BY_ID[String(id || "").trim()] || null;
}

export function isHomeSectionVisible(id, layoutState) {
  if (!layoutState || layoutState.mode !== "custom") return true;
  return layoutState.hidden?.[id] !== true;
}
