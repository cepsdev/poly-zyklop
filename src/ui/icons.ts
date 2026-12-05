import type { ItemId } from '../state';

const svg = (body: string, vb = '0 0 64 64') => `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  coin: svg(
    '<circle cx="32" cy="32" r="28" fill="#e5a417"/><circle cx="32" cy="32" r="24" fill="#ffd44d"/><circle cx="32" cy="32" r="18" fill="none" stroke="#e5a417" stroke-width="3"/><path d="M32 20v24M22 32h20" stroke="#c98a0d" stroke-width="5" stroke-linecap="round"/>',
  ),
  soundOn: svg(
    '<path d="M10 24h10l14-12v40L20 40H10z" fill="#fff3cf"/><path d="M42 22c4 5 4 15 0 20M48 16c8 9 8 23 0 32" stroke="#fff3cf" stroke-width="5" fill="none" stroke-linecap="round"/>',
  ),
  soundOff: svg(
    '<path d="M10 24h10l14-12v40L20 40H10z" fill="#fff3cf"/><path d="M42 24l14 16M56 24L42 40" stroke="#ff9b8a" stroke-width="5" stroke-linecap="round"/>',
  ),
  menu: svg('<path d="M12 18h40M12 32h40M12 46h40" stroke="#fff3cf" stroke-width="6" stroke-linecap="round"/>'),
  boxEmpty: svg('<rect x="6" y="6" width="52" height="52" rx="10" fill="#fff" stroke="#8a6a35" stroke-width="5"/>'),
  boxDone: svg(
    '<rect x="6" y="6" width="52" height="52" rx="10" fill="#fff" stroke="#8a6a35" stroke-width="5"/><path d="M16 33l11 11 22-26" stroke="#2e9d4f" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  ),
  wind: svg(
    '<path d="M4 18h30a8 8 0 1 0-8-8M4 30h44a8 8 0 1 1-8 8M4 42h22" stroke="#1d4fa3" stroke-width="5" fill="none" stroke-linecap="round"/>',
    '0 0 64 50',
  ),
  current: svg(
    '<path d="M60 16c-6-6-10 6-16 0s-10 6-16 0-10 6-16 0M60 30c-6-6-10 6-16 0s-10 6-16 0-10 6-16 0" stroke="#b3261e" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M14 38L4 44l10 6" stroke="#b3261e" stroke-width="5" fill="none" stroke-linecap="round"/>',
    '0 0 64 50',
  ),
};

export const ITEM_ICONS: Record<ItemId, string> = {
  bottle: svg(
    '<g transform="rotate(35 32 32)"><rect x="25" y="4" width="14" height="10" rx="2" fill="#a0703a"/><path d="M26 14h12v8c8 3 10 8 10 14v20a4 4 0 0 1-4 4H20a4 4 0 0 1-4-4V36c0-6 2-11 10-14z" fill="#5fc28a" fill-opacity="0.75" stroke="#2c7a50" stroke-width="3"/><rect x="22" y="32" width="20" height="18" rx="2" fill="#f4e2b0" stroke="#b08a4a" stroke-width="2"/><path d="M26 38h12M26 43h9" stroke="#8a6a35" stroke-width="2"/></g>',
  ),
  rope: svg(
    '<ellipse cx="32" cy="38" rx="26" ry="18" fill="#c8a061" stroke="#7a5525" stroke-width="3"/><ellipse cx="32" cy="36" rx="18" ry="11" fill="none" stroke="#7a5525" stroke-width="3"/><ellipse cx="32" cy="34" rx="10" ry="5" fill="#8a6230" stroke="#7a5525" stroke-width="3"/><path d="M50 30c8-6 10-16 4-22" stroke="#c8a061" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M50 30c8-6 10-16 4-22" stroke="#7a5525" stroke-width="2" fill="none" stroke-dasharray="3 4"/>',
  ),
  logs: svg(
    '<g stroke="#5a3417" stroke-width="3"><rect x="6" y="38" width="44" height="16" rx="8" fill="#a8693a"/><circle cx="50" cy="46" r="8" fill="#e8c38a"/><rect x="12" y="22" width="44" height="16" rx="8" fill="#b97a45"/><circle cx="56" cy="30" r="8" fill="#e8c38a"/><rect x="2" y="6" width="40" height="16" rx="8" fill="#a8693a"/><circle cx="42" cy="14" r="8" fill="#e8c38a"/></g><circle cx="50" cy="46" r="3" fill="none" stroke="#b08a4a" stroke-width="2"/><circle cx="56" cy="30" r="3" fill="none" stroke="#b08a4a" stroke-width="2"/>',
  ),
  sail: svg(
    '<path d="M30 4v54" stroke="#6b3a18" stroke-width="4"/><path d="M33 8c16 10 24 26 24 44H33z" fill="#f7f0de" stroke="#8a7a5a" stroke-width="3"/><path d="M27 14C14 24 8 36 8 50h19z" fill="#efe3c4" stroke="#8a7a5a" stroke-width="3"/><path d="M40 28l8 4M38 40l10 2" stroke="#c9b48a" stroke-width="3"/><path d="M6 58h52" stroke="#2b9fb8" stroke-width="4" stroke-linecap="round"/>',
  ),
  hat: svg(
    '<path d="M4 40c10-4 18-22 28-22s18 18 28 22c-6 8-18 12-28 12S10 48 4 40z" fill="#2a2420" stroke="#d9a63a" stroke-width="3"/><path d="M18 32c4-12 9-18 14-18s10 6 14 18" fill="#3a322c"/><circle cx="32" cy="34" r="6" fill="#f3efe6"/><circle cx="30" cy="33" r="1.5"/><circle cx="34" cy="33" r="1.5"/>',
  ),
  cannonballs: svg(
    '<g stroke="#15171a" stroke-width="2.5"><circle cx="19" cy="44" r="13" fill="#3a3d42"/><circle cx="45" cy="44" r="13" fill="#3a3d42"/><circle cx="32" cy="22" r="13" fill="#4a4e55"/></g><g fill="#fff" fill-opacity=".45"><circle cx="14" cy="39" r="4"/><circle cx="40" cy="39" r="4"/><circle cx="27" cy="17" r="4"/></g>',
  ),
  chart: svg(
    '<path d="M6 13l15-5 22 6 15-5v43l-15 5-22-6-15 5z" fill="#f1dfb0" stroke="#8a6a35" stroke-width="3" stroke-linejoin="round"/><path d="M21 8v43M43 14v43" stroke="#c9ad74" stroke-width="2"/><path d="M13 44c6-4 8-14 16-14s10 6 16 2" stroke="#7a5525" stroke-width="2.5" fill="none" stroke-dasharray="4 3"/><circle cx="13" cy="44" r="3.5" fill="#2e9d4f"/><path d="M41 22l9 9M50 22l-9 9" stroke="#c0392b" stroke-width="4.5" stroke-linecap="round"/>',
  ),
  bill: svg(
    '<path d="M12 4h40v54l-6.7-4-6.6 4-6.7-4-6.7 4-6.6-4-6.7 4z" fill="#fbf3dc" stroke="#8a6a35" stroke-width="3" stroke-linejoin="round"/><path d="M18 14h18M18 23h14M18 32h16M18 41h12" stroke="#8a6a35" stroke-width="2.5" stroke-linecap="round"/><path d="M41 14h6M44 11v6M41 32h6" stroke="#c0392b" stroke-width="3" stroke-linecap="round"/><ellipse cx="44" cy="32" rx="7" ry="5.5" fill="none" stroke="#c0392b" stroke-width="2"/><path d="M40 43h7" stroke="#c0392b" stroke-width="3" stroke-linecap="round"/>',
  ),
  sabre: svg(
    '<path d="M17 46Q42 32 59 4Q52 34 21 51z" fill="#e3e9f0" stroke="#6b7886" stroke-width="2.5" stroke-linejoin="round"/><path d="M15 51L6 60" stroke="#5a3417" stroke-width="6" stroke-linecap="round"/><path d="M10 43l13 13" stroke="#d9a63a" stroke-width="5" stroke-linecap="round"/><path d="M10 43q-7 9-2 16" stroke="#d9a63a" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="6" cy="60" r="3" fill="#d9a63a"/>',
  ),
  licence: svg(
    '<rect x="11" y="10" width="42" height="42" rx="3" fill="#f6e7bf" stroke="#8a6a35" stroke-width="3"/><path d="M8 6h48a4 4 0 0 1 0 8H8a4 4 0 0 1 0-8z" fill="#e8d29a" stroke="#8a6a35" stroke-width="3"/><path d="M18 24h28M18 31h22M18 38h12" stroke="#8a6a35" stroke-width="2.5" stroke-linecap="round"/><path d="M37 52l-3 10 7-4 7 4-3-10" fill="#c0392b"/><circle cx="41" cy="47" r="8" fill="#c0392b" stroke="#7d1414" stroke-width="2"/><path d="M37 47h8" stroke="#f6e7bf" stroke-width="2" stroke-linecap="round"/>',
  ),
};
