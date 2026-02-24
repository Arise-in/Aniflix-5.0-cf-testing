"use client";
import PlayerEpisodeList from "./PlayerEpisodeList";

// Thin wrapper: renders PlayerEpisodeList in the desktop right pane.
// setwatchepdata is a no-op here — episode title data comes from AniZip server-side.
export default function DesktopEpisodeList({ id, data, provider, epNum }) {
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
