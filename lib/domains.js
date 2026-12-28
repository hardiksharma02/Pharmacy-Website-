// Each shop can have its own domain. All of them reach this one server, which picks the shop from the address.
export function cleanDomain(input) {
  const host = input.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '').replace(/\.$/, '');
  if (!host) return '';
  const ok = host.length <= 253 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(host);
  if (!ok) throw new Error('Enter only the domain, for example sharmamedical.in.');
  return host;
}

export const hostOf = (req) => (req.get('host') ?? '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');

/** Opens the domain over HTTPS and looks for this shop's own marker, so a wrong or unfinished setup is never switched on. */
export async function checkDomain(domain, marker, fetcher = fetch) {
  let res;
  try {
    res = await fetcher(`https://${domain}/domain-check`, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
  } catch {
    return 'The domain does not reach this server over HTTPS yet. Check its DNS record. A new record can take a few hours to work.';
  }
  const found = res.status === 200 && (await res.text()).slice(0, 200) === marker;
  return found ? '' : 'The domain opens a different website. Point its DNS record to this server and check again.';
}
