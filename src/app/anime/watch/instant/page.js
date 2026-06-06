export const runtime = 'edge';
import PlayerComponent from "@/components/videoplayer/PlayerComponent";

export default function InstantWatchPage({ searchParams }) {
  // Use directStreamData with empty array to force instant player state
  return <PlayerComponent isInstant={true} id={searchParams.id} epNum={searchParams.ep} directStreamData={[]} />;
}
