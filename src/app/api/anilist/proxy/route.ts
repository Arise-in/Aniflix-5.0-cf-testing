// src/app/api/anilist/proxy/route.ts
import { NextResponse } from 'next/server';
export const runtime = 'edge';

/**
 * Proxy endpoint that forwards GraphQL requests to AniList.
 * It receives a POST request with { query, variables } and forwards it
 * to https://graphql.anilist.co. The response is returned directly to the
 * client. This avoids CORS issues and keeps the AniList endpoint hidden.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const response = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();
    // Forward the exact status from AniList
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    console.error('AniList proxy error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
