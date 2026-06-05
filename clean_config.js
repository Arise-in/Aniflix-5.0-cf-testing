const fs = require('fs');

// Clean serverConfig.js
let config = fs.readFileSync('src/utils/serverConfig.js', 'utf8');

config = config.replace(/let cachedAnimePaheKeys[\s\S]*?\}\n/g, '');
config = config.replace(/export function getAnimePaheKeys[\s\S]*?\}\n/g, '');
config = config.replace(/export function getRandomAnimePaheKey[\s\S]*?\}\n/g, '');
config = config.replace(/export function getAnimePaheServer[\s\S]*?\}\n/g, '');

config = config.replace(/if \(isServerEnabled\("SERVER_BERU_ENABLED"[\s\S]*?\}\n/g, '');

config = config.replace(/\/\/ Bellion visibility[\s\S]*?\/\/ Anikoto \(Iron\)/, '// Anikoto (Iron)');

config = config.replace(/export function isAnikaiEnabled[\s\S]*?\}\n/g, '');
config = config.replace(/export function isBellionEnabled[\s\S]*?\}\n/g, '');
config = config.replace(/export function getZoroServer[\s\S]*?\}\n/g, '');

fs.writeFileSync('src/utils/serverConfig.js', config);

// Clean getData.js
let data = fs.readFileSync('src/lib/getData.js', 'utf8');

const getRecentStart = data.indexOf('export async function getRecentEpisodesByPage(page = 1) {');
const getRecentEnd = data.indexOf('export async function getAnimeCharacters(id, role = "MAIN") {');

if (getRecentStart !== -1 && getRecentEnd !== -1) {
    const newFunc = `export async function getRecentEpisodesByPage(page = 1) {
  const safePage = Math.max(1, Number(page) || 1);
  const { fetchMiruroRecent } = await import('@/lib/miruro');
  const res = await fetchMiruroRecent(safePage, 15);
  return Array.isArray(res?.results) ? res.results : (Array.isArray(res) ? res : []);
}

`;
    data = data.substring(0, getRecentStart) + newFunc + data.substring(getRecentEnd);
}

// Remove fetchAnimePaheAiringPage definition
const paheStart = data.indexOf('export async function fetchAnimePaheAiringPage');
if (paheStart !== -1) {
    const paheEnd = data.indexOf('export async function getRecentEpisodesByPage', paheStart);
    if (paheEnd !== -1) {
        data = data.substring(0, paheStart) + data.substring(paheEnd);
    }
}

// Remove normalizeTitleForSlug and mapAnimePaheAiringItem
data = data.replace(/function mapAnimePaheAiringItem[\s\S]*?\}\n\n/g, '');
data = data.replace(/function normalizeTitleForSlug[\s\S]*?\}\n\n/g, '');

fs.writeFileSync('src/lib/getData.js', data);
