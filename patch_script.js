const fs = require('fs');

try {
  let pc = fs.readFileSync('src/components/videoplayer/PlayerComponent.js', 'utf8');
  pc = pc.replace(
    /\/\/\s*Also skip if bundleEpisode already contains this server[\s\S]*?if\s*\(autoSwitchedRef\.current === autoKey \|\| bundleHasServer\)\s*\{/,
    'if (autoSwitchedRef.current === autoKey) {'
  );
  fs.writeFileSync('src/components/videoplayer/PlayerComponent.js', pc);
  console.log('Patched PlayerComponent.js');

  let wc = fs.readFileSync('src/components/videoplayer/WatchInfoSection.js', 'utf8');

  // Fix isHindi definition
  wc = wc.replace(
    /const isAniflix = !!nowPlaying\?\.isAniflix;/g,
    'const isHindi = nowPlaying?.subtype === \'hindi\' || !!nowPlaying?.isAniflix;'
  );

  // Fix Hindi Dub download check
  wc = wc.replace(
    /\{\(isAniflix \|\| \(\!isAnimePahe && \!isAniflix && \!fallbackUrl\)\) && \(/g,
    '{isHindi && ('
  );

  // Fix Zoro download check
  wc = wc.replace(
    /\{\!isAnimePahe && \!isAniflix && fallbackUrl && \(/g,
    '{!isAnimePahe && !isHindi && fallbackUrl && ('
  );

  // Fix Nothing download check
  wc = wc.replace(
    /\{\!isAnimePahe && \!isAniflix && \!fallbackUrl && \(/g,
    '{!isAnimePahe && !isHindi && !fallbackUrl && ('
  );

  // Fix ServerDropdown tabs logic
  const serverDropdownPatch = `  const allServers = [...servers.filter(s => s.type === "aniflix"), ...servers.filter(s => s.type === "zoro"), ...servers.filter(s => s.type === "animepahe")];
  const grouped = useMemo(() => {
    const out = { hindi: [], eng: [], sub: [] };
    for (const s of allServers) {
      if (s.type === "aniflix") {
        out.hindi.push(s);
      } else {
        out.eng.push(s);
        out.sub.push(s);
      }
    }
    return out;
  }, [allServers]);
  const visible = grouped[category] || [];
  const descs = { Filemoon: "Hindi · Fast CDN", RpmShare: "Hindi · Multi quality", Cloudio: "Hindi · HLS stream", Zoro: "English dub / sub", AnimePahe: "English · High speed", Tank: "Hindi · Fast Server", Tusk: "Hindi · Backup Server" };

  const tabs = useMemo(() => {
    const hasHindi = grouped.hindi.length > 0;
    const hasEng = grouped.eng.length > 0;
    const hasSub = grouped.sub.length > 0;
    let t = [];
    if (hasHindi && hasEng && hasSub) {
      t = [ { key: "hindi", label: "HIN" }, { key: "eng", label: "ENG" }, { key: "sub", label: "JAP" } ];
    } else if (hasHindi && !hasEng && hasSub) {
      t = [ { key: "hindi", label: "DUB" }, { key: "sub", label: "SUB" } ];
    } else if (!hasHindi && hasEng && hasSub) {
      t = [ { key: "eng", label: "DUB" }, { key: "sub", label: "SUB" } ];
    } else {
      if (hasHindi) t.push({ key: "hindi", label: hasEng ? "HIN" : "DUB" });
      if (hasEng) t.push({ key: "eng", label: hasHindi ? "ENG" : "DUB" });
      if (hasSub) t.push({ key: "sub", label: "SUB" });
    }
    return t;
  }, [grouped]);`;

  wc = wc.replace(
    /const allServers = \[\.\.\.servers\.filter\(s => s\.type === "aniflix"\), \.\.\.servers\.filter\(s => s\.type === "zoro"\), \.\.\.servers\.filter\(s => s\.type === "animepahe"\)\];[\s\S]*?const descs = \{ Filemoon:[^\}]+\};/,
    serverDropdownPatch
  );

  // Fix rendering tabs in ServerDropdown
  wc = wc.replace(
    /\{\[\s*\{\s*key:\s*"hindi",\s*label:\s*"Hindi"\s*\},\s*\{\s*key:\s*"eng",\s*label:\s*"Eng"\s*\},\s*\{\s*key:\s*"sub",\s*label:\s*"Sub"\s*\},?\s*\]\.map\(\s*\(tab\)\s*=>\s*\(/,
    '{tabs.map((tab) => ('
  );

  // Fix MobileServerToast
  const mobileToastPatch = `  const allServers = [...servers.filter(s => s.type === "aniflix"), ...servers.filter(s => s.type === "zoro"), ...servers.filter(s => s.type === "animepahe")];
  const grouped = { hindi: [], eng: [], sub: [] };
  for (const s of allServers) {
    if (s.type === "aniflix") grouped.hindi.push(s);
    else { grouped.eng.push(s); grouped.sub.push(s); }
  }
  const visible = grouped[category] || [];
  const descs = { Filemoon: "Hindi · Fast CDN", RpmShare: "Hindi · Multi quality", Cloudio: "Hindi · HLS stream", Zoro: "English dub / sub", AnimePahe: "English · High speed", Tank: "Hindi · Fast Server", Tusk: "Hindi · Backup Server" };
  
  const hasHindi = grouped.hindi.length > 0;
  const hasEng = grouped.eng.length > 0;
  const hasSub = grouped.sub.length > 0;
  let tabs = [];
  if (hasHindi && hasEng && hasSub) {
    tabs = [ { key: "hindi", label: "HIN" }, { key: "eng", label: "ENG" }, { key: "sub", label: "JAP" } ];
  } else if (hasHindi && !hasEng && hasSub) {
    tabs = [ { key: "hindi", label: "DUB" }, { key: "sub", label: "SUB" } ];
  } else if (!hasHindi && hasEng && hasSub) {
    tabs = [ { key: "eng", label: "DUB" }, { key: "sub", label: "SUB" } ];
  } else {
    if (hasHindi) tabs.push({ key: "hindi", label: hasEng ? "HIN" : "DUB" });
    if (hasEng) tabs.push({ key: "eng", label: hasHindi ? "ENG" : "DUB" });
    if (hasSub) tabs.push({ key: "sub", label: "SUB" });
  }`;

  wc = wc.replace(
    /const allServers = \[\.\.\.servers\.filter\(s => s\.type === "aniflix"\), \.\.\.servers\.filter\(s => s\.type === "zoro"\), \.\.\.servers\.filter\(s => s\.type === "animepahe"\)\];\s*const descs = \{ Filemoon:[^\}]+\};/,
    mobileToastPatch
  );

  // Fix rendering tabs in MobileServerToast
  wc = wc.replace(
    /\{\[\s*\{\s*key:\s*"hindi",\s*label:\s*"Hindi"\s*\},\s*\{\s*key:\s*"eng",\s*label:\s*"Eng"\s*\},\s*\{\s*key:\s*"sub",\s*label:\s*"Sub"\s*\},?\s*\]\.map\(\s*\(tab\)\s*=>\s*\(/,
    '{tabs.map((tab) => ('
  );

  // Fix Desktop Dub Top Button
  wc = wc.replace(
    /className={`flex items-center gap-2 h-9 rounded-full text-\[13px\] font-semibold transition-all duration-300 px-4 \$\{isHindiSelected \? "bg-purple-600\/30 text-purple-200 border border-purple-500\/40" : "bg-white\/10 text-white hover:bg-white\/20"\}`}/g,
    'className={`group flex items-center h-9 rounded-full text-[13px] font-semibold transition-all duration-300 px-2.5 sm:hover:px-4 ${isHindiSelected ? "bg-purple-600/30 text-purple-200 border border-purple-500/40" : "bg-white/10 text-white sm:hover:bg-white/20"}`}'
  );

  wc = wc.replace(
    /<span className="whitespace-nowrap">\s*\{activeLanguage === "hindi" \? "Hindi" : activeLanguage === "english" \? "English" : "Sub"\}\s*<\/span>/,
    '<span className="whitespace-nowrap overflow-hidden max-w-0 sm:group-hover:max-w-[80px] sm:group-hover:ml-2 transition-all duration-300">{activeLanguage === "hindi" ? "Hindi" : activeLanguage === "english" ? "English" : "Sub"}</span>'
  );

  // Fix Mobile Dub Top Button
  wc = wc.replace(
    /className={`flex items-center gap-2 h-8 rounded-full text-\[12px\] font-semibold flex-shrink-0 transition-all duration-300 px-3 \$\{isHindiSelected \? "bg-purple-600\/30 text-purple-200 border border-purple-500\/40" : "bg-white\/10 text-white"\}`}/g,
    'className={`group flex items-center h-8 rounded-full text-[12px] font-semibold flex-shrink-0 transition-all duration-300 px-2.5 ${isHindiSelected ? "bg-purple-600/30 text-purple-200 border border-purple-500/40" : "bg-white/10 text-white"}`}'
  );

  wc = wc.replace(
    /<span className="whitespace-nowrap">\s*\{activeLanguage === "hindi" \? "Hindi" : activeLanguage === "english" \? "English" : "Sub"\}\s*<\/span>/,
    ''
  );

  fs.writeFileSync('src/components/videoplayer/WatchInfoSection.js', wc);
  console.log('Patched WatchInfoSection.js');

} catch (err) {
  console.error(err);
}
