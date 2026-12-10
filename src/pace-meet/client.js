const base = (import.meta.env.VITE_PACEMATE_DEV_PROXY || import.meta.env.VITE_API_URL ||
  `${(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/$/, '')}/functions/v1/pacemate`).replace(/\/$/, '');
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export async function paceMeetRequest(path, { token, method = 'GET', body } = {}) {
  if (!key) throw new Error('PaceMeet’s server connection is unavailable.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  const headers = { apikey: key };
  if (token) headers['x-pace-meet-token'] = token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  try {
    const response = await fetch(base + path, {
      method, headers, signal: controller.signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error(data?.error || 'PaceMeet is unavailable. Try again shortly.'), { status: response.status });
    if (!data) throw new Error('PaceMeet couldn’t read the server response.');
    return data;
  } catch (error) {
    if (error.name === 'AbortError' || error instanceof TypeError) throw new Error('PaceMeet couldn’t reach the server. Try again.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
