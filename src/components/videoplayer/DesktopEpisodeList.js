"use client";
import { memo, useCallback, useEffect, useState } from "react";
import PlayerEpisodeList from "./PlayerEpisodeList";

// Thin wrapper: renders PlayerEpisodeList in the desktop right pane.
// setwatchepdata is a no-op here — episode title data comes from AniZip server-side.
function DesktopEpisodeList({ id, data, provider, epNum }) {
  const [isDesktop, setIsDesktop] = useState(false);
  const noopSetWatchEpisodeData = useCallback(() => {}, []);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  if (!isDesktop) return null;

  return (
    <div className="min-h-0">
      <PlayerEpisodeList
        id={id}
        data={data}
        setwatchepdata={noopSetWatchEpisodeData}
        onprovider={provider}
        epnum={epNum}
      />
    </div>
  );
}

export default memo(DesktopEpisodeList);
