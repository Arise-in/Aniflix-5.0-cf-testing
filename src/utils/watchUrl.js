const ANIKAI_CANONICAL_NAME = "Anikai";


const ANIKAI_SERVER_SLUGS = new Set([
  "zoro",
  "hianime",
  "anikai",
  "animekai",
  "aniflixkai",
  "bellion",
  "anikoto",
]);

const SERVER_SLUG_TO_NAME = {
  // Hindi provider aliases (preferred in URLs)
  igris: "Filemoon",
  tusk: "RpmShare",
  tank: "Cloudio",
  "dd-1": "DesiDub 1",
  "dd-2": "DesiDub 2",
  "dd-3": "DesiDub 3",
  "dd-4": "DesiDub 4",
  "desidub-1": "DesiDub 1",
  "desidub-2": "DesiDub 2",
  "desidub-3": "DesiDub 3",
  "desidub-4": "DesiDub 4",
  vmoly: "Vmoly",
  vidmoly: "Vmoly",
  greed: "Vmoly",
  mirror: "Mirror",

  kamish: "Kamish",
  jima: "Jima",

  // Backward compatibility: provider-name slugs
  filemoon: "Filemoon",
  rpmshare: "RpmShare",
  cloudio: "Cloudio",

  // English provider aliases
  zoro: ANIKAI_CANONICAL_NAME,
  hianime: ANIKAI_CANONICAL_NAME,
  anikai: ANIKAI_CANONICAL_NAME,
  animekai: ANIKAI_CANONICAL_NAME,
  aniflixkai: ANIKAI_CANONICAL_NAME,
  bellion: ANIKAI_CANONICAL_NAME,


  anikoto: "Anikoto",
  iron: "Anikoto",

  // Miruro provider mappings
  zenith: "Zenith",
  ally: "Zenith",
  titan: "Titan",
  bonk: "Titan",
  phantom: "Phantom",
  bee: "Phantom",
  eclipse: "Eclipse",
  kiwi: "Eclipse",
  hop: "Hop",
  dune: "Dune",
  moo: "Moo",
  nexus: "Nexus",
  bun: "Nexus",
  vortex: "Vortex",
  nun: "Vortex",
  nova: "Nova",
  twin: "Nova",
};

const SERVER_NAME_TO_ALIAS_SEGMENT = {
  filemoon: "igris",
  igris: "igris",
  rpmshare: "tusk",
  tusk: "tusk",
  cloudio: "tank",
  tank: "tank",
  "desidub-1": "dd-1",
  "desidub-2": "dd-2",
  "desidub-3": "dd-3",
  "desidub-4": "dd-4",
  "dd-1": "dd-1",
  "dd-2": "dd-2",
  "dd-3": "dd-3",
  "dd-4": "dd-4",
  vmoly: "greed",
  vidmoly: "greed",
  greed: "greed",
  mirror: "mirror",

  kamish: "kamish",
  jima: "jima",
  zoro: "bellion",
  hianime: "bellion",
  anikai: "bellion",
  animekai: "bellion",
  aniflixkai: "bellion",
  bellion: "bellion",


  anikoto: "iron",
  iron: "iron",

  // Miruro aliases mapping
  zenith: "zenith",
  ally: "zenith",
  titan: "titan",
  bonk: "titan",
  phantom: "phantom",
  bee: "phantom",
  eclipse: "eclipse",
  kiwi: "eclipse",
  hop: "hop",
  dune: "dune",
  moo: "moo",
  nexus: "nexus",
  bun: "nexus",
  vortex: "vortex",
  nun: "vortex",
  nova: "nova",
  twin: "nova",
};

const WATCH_TYPE_ALIASES = {
  hindi: "hindi",
  hin: "hindi",
  hi: "hindi",
  dub: "dub",
  english: "dub",
  eng: "dub",
  sub: "sub",
  jap: "sub",
  japanese: "sub",
  jp: "sub",
  jpn: "sub",
};

const DEFAULT_SERVER_SEGMENT_BY_TYPE = {
  hindi: "igris",
  dub: "beru",
  sub: "beru",
};

function firstValue(value) {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function decodeSegment(value) {
  if (value === null || value === undefined) return null;
  const input = String(value);
  try {
    return decodeURIComponent(input);  } catch {
    return "";
  }
}
