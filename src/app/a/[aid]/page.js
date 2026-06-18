import AnimeDetails from '../../anime/info/[...infoid]/page';
import { generateMetadata as generateMetadataOriginal } from '../../anime/info/[...infoid]/page';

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
    return (
      <div className="min-h-[calc(100vh-70px)] flex items-center justify-center px-6">
        <div className="max-w-xl rounded-[28px] border border-white/10 bg-white/[0.03] px-6 py-8 text-center">
          <h2 className="text-xl font-semibold text-white">Invalid Anime ID</h2>
          <p className="mt-3 text-sm leading-6 text-white/60">
            The anime ID provided is invalid. Please check the URL and try again.
          </p>
        </div>
      </div>
    );
  }
  // Map [aid] to the format expected by info page
  const newParams = { infoid: [`a${params.aid}`] };
  return <AnimeDetails params={newParams} />;
}
