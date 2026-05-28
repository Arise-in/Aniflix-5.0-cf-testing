export const runtime = 'edge';

import InstantWatchPage from './InstantClient';

export default function Page({ params }) {
    return <InstantWatchPage params={params} />;
}
