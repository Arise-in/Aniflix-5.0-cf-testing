export const runtime = 'edge';
export const dynamic = 'force-dynamic';

function getApiKey() {
  return String(process.env.FREEIMAGE_HOST_API_KEY || '').trim();
}

export async function POST(req) {
  try {
    const apiKey = getApiKey();
    if (!apiKey) {
      return Response.json({ error: 'Image upload is not configured' }, { status: 503 });
    }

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
    upstream.set('key', apiKey);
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
