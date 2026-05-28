"use client";
import { memo, useCallback, useEffect, useState } from "react";
import PlayerEpisodeList from "./PlayerEpisodeList";

// Thin wrapper: renders PlayerEpisodeList in the desktop right pane.
// setwatchepdata is a no-op here — episode title data comes from AniZip server-side.
function DesktopEpisodeList({ id, data, provider, epNum, initialAnizipEpisodes }) {
  const noopSetWatchEpisodeData = useCallback(() => {}, []);

  return (
      <PlayerEpisodeList
        id={id}
        data={data}
        setwatchepdata={noopSetWatchEpisodeData}
        onprovider={provider}
        epnum={epNum}
        initialAnizipEpisodes={initialAnizipEpisodes}
      />
  );
}

export default memo(DesktopEpisodeList);
