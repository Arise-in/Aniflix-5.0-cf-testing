import AnimeDetails from '../../anime/info/[...infoid]/page';
import { generateMetadata as generateMetadataOriginal } from '../../anime/info/[...infoid]/page';

export const runtime = 'edge';

export async function generateMetadata({ params }) {
  // Map [aid] to the format expected by info page's [...infoid]
  const newParams = { infoid: [`a${params.aid}`] };
  return generateMetadataOriginal({ params: newParams });
}

export default async function Page({ params }) {
  // Map [aid] to the format expected by info page
  const newParams = { infoid: [`a${params.aid}`] };
  return <AnimeDetails params={newParams} />;
}
