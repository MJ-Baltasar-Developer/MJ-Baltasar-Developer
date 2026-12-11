const API = 'https://api.github.com';

// Real fetchJson for collectStats. Throws on any non-OK response, so a
// rate limit or outage can never turn into zeros on the page.
export function makeFetchJson(token) {
  const headers = { 'User-Agent': 'profile-dials', Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return async (path) => {
    const res = await fetch(API + path, { headers });
    if (!res.ok) throw new Error(`GitHub ${res.status} ${res.statusText} for ${path}`);
    return res.json();
  };
}

// Counts the user's own public, non-fork repos (minus `exclude`), the
// releases across them, and the distinct languages GitHub detects in them.
export async function collectStats(fetchJson, user, { exclude = [] } = {}) {
  const repos = await fetchJson(`/users/${user}/repos?per_page=100&type=owner`);
  if (!Array.isArray(repos)) throw new Error('unexpected repos response from GitHub');
  const own = repos.filter((r) => !r.fork && !r.private && !exclude.includes(r.name));
  // An empty list would draw zero dials and overwrite the good ones; refuse instead.
  if (own.length === 0) throw new Error(`GitHub lists no public repos for ${user}; refusing to draw zero dials`);

  const [releaseLists, languageMaps] = await Promise.all([
    Promise.all(own.map((r) => fetchJson(`/repos/${user}/${r.name}/releases?per_page=100`))),
    Promise.all(own.map((r) => fetchJson(`/repos/${user}/${r.name}/languages`))),
  ]);

  return {
    projects: own.length,
    releases: releaseLists.reduce((sum, list) => sum + list.length, 0),
    languages: new Set(languageMaps.flatMap((m) => Object.keys(m))).size,
  };
}