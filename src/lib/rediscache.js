import { Redis } from "ioredis";

const REDIS_URL = process.env.REDIS_URL;
let redis;

if (REDIS_URL) {
  try {
    redis = new Redis(REDIS_URL, {
      maxRetriesPerRequest: 1,
      connectTimeout: 5000, // 5 seconds timeout for connection
      commandTimeout: 3000, // 3 seconds timeout for commands
      retryStrategy: (times) => {
        if (times > 2) return null; // Fewer retries for dev speed
        return Math.min(times * 50, 1000);
      }
    });
    redis.on("error", (err) => {
      console.error("Redis error: ", err);
    });
  } catch (err) {
    console.error("Failed to initialize Redis:", err);
    redis = null;
  }
} else {
  console.warn("REDIS_URL is not defined. Redis caching will be disabled.");
}

export { redis };