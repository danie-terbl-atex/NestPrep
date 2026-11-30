export const PAGE_LINK_MAX = 2048;

const PRIVATE_SUFFIXES = [
  '.localhost',
  '.local',
  '.lan',
  '.home',
  '.internal',
  '.intranet',
  '.corp',
  '.home.arpa',
  '.arpa',
] as const;

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'igshid', 'mc_cid', 'mc_eid']);

export function pageLink(raw: string): string | null {
  if (!URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (url.href.length > PAGE_LINK_MAX) return null;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username !== '' || url.password !== '' || url.port !== '') return null;
  return isPublicHost(url.hostname) ? url.href : null;
}

export function pageLinkKey(link: string): string {
  const url = new URL(link);
  const kept = [...url.searchParams].filter(([name]) => !isTrackingParam(name.toLowerCase()));
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/\/+$/, '');
  const query = kept.length === 0 ? '' : `?${new URLSearchParams(kept).toString()}`;
  return `${url.protocol}//${host}${path}${query}`;
}

function isTrackingParam(name: string): boolean {
  return name.startsWith('utm_') || TRACKING_PARAMS.has(name);
}

// A frame sits on the family's home network, and a phone fetches what a stranger's page may link: routers, NAS boxes and other LAN pages stay out.
function isPublicHost(hostname: string): boolean {
  const host = hostname.endsWith('.') ? hostname.slice(0, -1) : hostname;
  if (host.startsWith('[') || IPV4.test(host) || !host.includes('.')) return false;
  if (host === 'localhost') return false;
  return !PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix));
}
