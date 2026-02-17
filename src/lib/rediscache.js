// Redis is not available in Cloudflare's edge runtime (no stream/crypto/dns).
// Export null – all consumers already guard with `if (redis)`.
const redis = null;

export { redis };
