export const runtime = 'edge';
export const dynamic = 'force-dynamic';

function getApiKey() {
  return (
    process.env.FREEIMAGE_HOST_API_KEY ||
    process.env.NEXT_PUBLIC_FREEIMAGE_HOST_API_KEY ||
    '6d207e02198a847aa98d0a2a901485a5'
  );
}

export async function POST(req) {
  try {
    const contentType = req.headers.get('content-type') || '';
    let source = null;
    let sourceUrl = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      source = formData.get('source') || formData.get('file') || null;
      sourceUrl = formData.get('sourceUrl') || null;
    } else {
      const body = await req.json().catch(() => ({}));
      sourceUrl = body?.sourceUrl || body?.url || null;
    }

    if (!source && !sourceUrl) {
      return Response.json({ error: 'Missing image source' }, { status: 400 });
    }

    const upstream = new FormData();
    upstream.set('key', getApiKey());
    upstream.set('action', 'upload');
    upstream.set('format', 'json');

    if (source) {
      upstream.set('source', source);
    } else {
      upstream.set('source', sourceUrl);
    }

    const response = await fetch('https://freeimage.host/api/1/upload', {
      method: 'POST',
      body: upstream,
    });

    const data = await response.json().catch(() => null);
    const url = data?.image?.url || data?.image?.display_url || data?.image?.medium?.url || null;

    if (!response.ok || !url) {
      return Response.json(
        { error: data?.status_txt || 'Image upload failed' },
        { status: response.status || 500 },
      );
    }

    return Response.json(
      {
        url,
        image: data.image,
      },
      { status: 200 },
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'Upload failed' },
      { status: 500 },
    );
  }
}
