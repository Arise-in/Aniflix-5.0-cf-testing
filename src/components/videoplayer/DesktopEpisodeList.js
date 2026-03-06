"use client";
import { useEffect, useState } from "react";
import PlayerEpisodeList from "./PlayerEpisodeList";

// Thin wrapper: renders PlayerEpisodeList in the desktop right pane.
// setwatchepdata is a no-op here — episode title data comes from AniZip server-side.
export default function DesktopEpisodeList({ id, data, provider, epNum }) {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const sync = () => setIsDesktop(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  if (!isDesktop) return null;

  return (
    <PlayerEpisodeList
      id={id}
      data={data}
      setwatchepdata={() => {}}
      onprovider={provider}
      epnum={epNum}
    />
  );
}
