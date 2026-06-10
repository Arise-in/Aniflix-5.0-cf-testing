import AnimeDetails from '../../anime/info/[...infoid]/page';
import { generateMetadata as generateMetadataOriginal } from '../../anime/info/[...infoid]/page';
import { notFound } from 'next/navigation';

export const runtime = 'edge';

export async function generateMetadata({ params }) {
  if (!params.aid || params.aid === "null" || params.aid === "undefined") {
    return { title: 'Anime Info' };
  }
  // Map [aid] to the format expected by info page's [...infoid]
  const newParams = { infoid: [`a${params.aid}`] };
  return generateMetadataOriginal({ params: newParams });
}

export default async function Page({ params }) {
  if (!params.aid || params.aid === "null" || params.aid === "undefined") {
    notFound();
  }
  // Map [aid] to the format expected by info page
  const newParams = { infoid: [`a${params.aid}`] };
  return <AnimeDetails params={newParams} />;
}
