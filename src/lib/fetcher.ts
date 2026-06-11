/**
 * lib/fetcher.ts
 *
 * Resilient HTTP client with:
 *   1. Per-request AbortController timeouts
 *   2. Keep-alive connection pooling (Node.js only)
 *   3. Circuit breaker per provider (fail fast after repeated outages)
 *
 * WHY EACH PIECE MATTERS:
 *
 * (1) TIMEOUTS — Without a hard timeout, a provider that starts hanging (network
 *     issue, upstream overload) blocks your entire route indefinitely.  A 3–5 s
 *     ceiling means you always respond within budget regardless of upstream health.
 *
 * (2) CONNECTION POOLING — Every new TCP connection costs 100–300 ms in RTT
 *     (SYN → SYN-ACK → ACK) plus TLS negotiation on HTTPS (~150–350 ms extra).
 *     With keep-alive the OS reuses an existing open socket, shaving 250–650 ms
 *     per provider call.  On a route that calls 6 APIs that's potentially 3–4 s
 *     of savings from this single change alone.
 *
 * (3) CIRCUIT BREAKER — If Miruro goes down, without a breaker every request
 *     waits 3 s for the timeout, wasting CPU and holding the response hostage.
 *     After 3 consecutive failures the breaker "opens" and the provider is
 *     skipped instantly for 30 s, letting your API return in <1 s even during
 *     an upstream outage.
 */

// ─── Connection pool agents (Node.js runtime only) ───────────────────────────
//
// Next.js Edge runtime does not expose Node's `http` module; guard accordingly.
// These are module-level singletons so connections persist across requests.

// Module-level agent singletons - updated to force rebuild
let httpAgent: any;
let httpsAgent: any;

if (typeof process !== "undefined" && process.versions?.node) {
    try {
        const req = eval("require");
        const http = req("http");
        const https = req("https");
        httpAgent = new http.Agent({ keepAlive: true, maxSockets: 50, scheduling: "fifo" });
        httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 50, scheduling: "fifo" });
    } catch (e) {
        // Ignored
    }
}

// ─── Circuit breaker state ────────────────────────────────────────────────────

interface BreakerState {
    failures: number;
    lastFailure: number;   // ms timestamp
    open: boolean;
}

const breakers = new Map<string, BreakerState>();

const BREAKER_FAILURE_THRESHOLD = 3;       // open after N consecutive failures
const BREAKER_RESET_TIMEOUT_MS = 30_000;  // try again after 30 s

function getBreakerState(provider: string): BreakerState {
    if (!breakers.has(provider)) {
        breakers.set(provider, { failures: 0, lastFailure: 0, open: false });
    }
    return breakers.get(provider)!;
}

function recordSuccess(provider: string): void {
    const s = getBreakerState(provider);
    s.failures = 0;
    s.open = false;
}

function recordFailure(provider: string): void {
    const s = getBreakerState(provider);
    s.failures++;
    s.lastFailure = Date.now();
    if (s.failures >= BREAKER_FAILURE_THRESHOLD) s.open = true;
}

/** Returns true if the circuit is open (provider should be skipped) */
export function isBreakerOpen(provider: string): boolean {
    const s = getBreakerState(provider);
    if (!s.open) return false;
    // Auto-reset after timeout — give the provider another chance
    if (Date.now() - s.lastFailure > BREAKER_RESET_TIMEOUT_MS) {
        s.open = false;
        s.failures = 0;
        return false;
    }
    return true;
}

// ─── Core fetch wrapper ───────────────────────────────────────────────────────

export interface FetchWithTimeoutOptions extends RequestInit {
    /** Milliseconds before the request is aborted. Default: 5000 */
    timeout?: number;
    /** Provider name for circuit-breaker tracking. */
    provider?: string;
}

/**
 * fetch() with:
 *  - Hard AbortController timeout
 *  - Keep-alive agent injection (Node.js)
 *  - Circuit-breaker success/failure tracking
 */
export async function fetchWithTimeout(
    url: string,
    options: FetchWithTimeoutOptions = {},
): Promise<Response> {
    const { timeout = 5000, provider, ...fetchOptions } = options;

    // Circuit breaker: skip immediately if provider is in open state
    if (provider && isBreakerOpen(provider)) {
        throw new Error(`[circuit-open] ${provider} is temporarily unavailable`);
    }

    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), timeout);

    // Inject keep-alive agent on Node.js runtimes
    // `node-fetch` and native Node fetch both accept the `agent` option.
    const agentOption: Record<string, unknown> = {};
    if (httpAgent && httpsAgent) {
        agentOption["agent"] = url.startsWith("https://") ? httpsAgent : httpAgent;
    }

    try {
        const res = await fetch(url, {
            ...fetchOptions,
            ...agentOption,
            signal: controller.signal,
        });
        clearTimeout(timerId);
        if (provider) recordSuccess(provider);
        return res;
    } catch (err) {
        clearTimeout(timerId);
        if (provider) recordFailure(provider);
        throw err;
    }
}

// ─── Convenience: fetch + parse JSON with graceful null fallback ──────────────

/**
 * Fetch a JSON endpoint.  Returns null (never throws) on any failure —
 * timeout, network error, bad status, invalid JSON.
 */
export async function fetchJSON<T = unknown>(
    url: string,
    options: FetchWithTimeoutOptions = {},
): Promise<T | null> {
    try {
        const res = await fetchWithTimeout(url, options);
        if (!res.ok) return null;
        return (await res.json()) as T;
    } catch {
        return null;
    }
}

// ─── Promise.allSettled race helpers ─────────────────────────────────────────

/** Extract the fulfilled value from a PromiseSettledResult, or return fallback. */
export function settled<T>(result: PromiseSettledResult<T>, fallback: T): T {
    return result.status === "fulfilled" ? result.value : fallback;
}

/**
 * Like Promise.allSettled but adds a global wall-clock deadline.
 * Providers that haven't resolved by `deadlineMs` receive their fallback.
 */
export async function allSettledWithDeadline<T extends readonly unknown[]>(
    promises: [...{ [K in keyof T]: Promise<T[K]> }],
    deadlineMs: number,
): Promise<{ [K in keyof T]: PromiseSettledResult<T[K]> }> {
    const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("global deadline")), deadlineMs),
    );

    // Race each individual promise against the deadline
    const raced = promises.map((p) =>
        Promise.race([p, timeout]).catch((err) => {
            throw err;
        }),
    );

    return Promise.allSettled(raced) as Promise<{ [K in keyof T]: PromiseSettledResult<T[K]> }>;
}