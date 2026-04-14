/**
 * Aniflix API Base URL Helper
 * Provides the correct API endpoint for both client and server environments
 * 
 * In production: https://api.aniflix.in
 * In local dev: http://localhost:8787 (set via NEXT_PUBLIC_API_BASE_URL env var)
 */

export function getAPIBaseURL() {
  // Client-side: use environment variable
  if (typeof window !== 'undefined') {
    return process.env.NEXT_PUBLIC_API_BASE_URL || 'https://api.aniflix.in';
  }

  // Server-side: use the same or a different URL if needed
  return process.env.NEXT_PUBLIC_API_BASE_URL || 'https://api.aniflix.in';
}

/**
 * Build a full API URL with query parameters
 * @param {string} endpoint - e.g., '/anime/episodes' or 'aniflix/search'
 * @param {object} params - Query parameters object
 * @returns {string} Full URL with query string
 */
export function buildAPIURL(endpoint, params = {}) {
  const base = getAPIBaseURL();
  const url = new URL(endpoint, base);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== null && value !== undefined) {
      url.searchParams.append(key, value);
    }
  });
  return url.toString();
}

/**
 * Fetch from Aniflix API with automatic URL resolution
 * @param {string} endpoint - API endpoint (e.g., '/anime/episodes')
 * @param {object} options - Fetch options (method, headers, body, etc.)
 * @param {object} queryParams - Query parameters to append
 * @returns {Promise<Response>} Fetch response
 */
export async function fetchAPI(endpoint, options = {}, queryParams = {}) {
  const url = buildAPIURL(endpoint, queryParams);
  return fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
}

/**
 * Proxy URL for HLS streams
 * @param {string} streamUrl - Original stream URL
 * @returns {string} Proxied URL
 */
export function getProxyURL(streamUrl) {
  const base = getAPIBaseURL();
  return `${base}/hls?url=${encodeURIComponent(streamUrl)}`;
}

/**
 * Proxy URL for images (with edge caching)
 * @param {string} imageUrl - Original image URL
 * @returns {string} Proxied URL
 */
export function getImageProxyURL(imageUrl) {
  const base = getAPIBaseURL();
  return `${base}/img?url=${encodeURIComponent(imageUrl)}`;
}
