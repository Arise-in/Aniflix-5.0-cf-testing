const providersToTry = ['gplinks', 'adrino'];

// Simulated fetch
const fetchShortUrl = async (pKey) => {
  if (pKey === 'gplinks') throw new Error('gplinks failed');
  return { shortenedUrl: 'https://adrino.com/short', provider: pKey };
};

let result = null;
let lastError = null;

try {
  result = await Promise.any(
    providersToTry.map(async (pKey) => {
      try {
        return await fetchShortUrl(pKey);
      } catch (err) {
        console.error(`[shorten] ${pKey} failed:`, err.message);
        throw err;
      }
    })
  );
} catch (aggregateError) {
  lastError = new Error(aggregateError.errors.map(e => e.message).join(', '));
}

console.log(result);
console.log(lastError);
