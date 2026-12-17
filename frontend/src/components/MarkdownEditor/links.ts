/** Resolve user-friendly website addresses without allowing executable URL schemes. */
export function normalizeHref(raw: string): string | null {
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;
  const value = raw.trim();
  if (!value || /\s|\\/.test(value)) return null;
  if (value.startsWith('#') || (value.startsWith('/') && !value.startsWith('//'))) return value;
  if (/^mailto:/i.test(value)) return value.length > 7 ? value : null;
  const explicit = /^https?:\/\//i.test(value);
  const networkPath = value.startsWith('//');
  try {
    const url = new URL(explicit ? value : networkPath ? `https:${value}` : `https://${value}`);
    if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
    if (explicit || networkPath) return explicit ? value : `https:${value}`;
    const labels = url.hostname.split('.');
    const isIP = /^\d+(\.\d+){3}$/.test(url.hostname) || url.hostname.startsWith('[');
    if (!isIP && url.hostname !== 'localhost') {
      if (labels.length < 2 || labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label)) || !/^[a-z-]{2,}$/i.test(labels[labels.length - 1])) return null;
      const countryDomain = labels.length === 3 && /^(co|com|org|net|ac|gov)$/.test(labels[1]) && labels[2].length === 2;
      if (!url.hostname.startsWith('www.') && (labels.length === 2 || countryDomain)) url.hostname = `www.${url.hostname}`;
    }
    const normalized = url.toString();
    return /[/?#]/.test(value) ? normalized : normalized.replace(/\/$/, '');
  } catch {
    return null;
  }
}

/** Validation and every navigation path share one resolution policy. */
export function isValidHref(url: string): boolean {
  return normalizeHref(url) !== null;
}

/** Браузер может положить в text/plain подпись, а сам адрес — в text/uri-list. */
export function pastedHref(data: DataTransfer | null): string | null {
  if (!data || data.files.length) return null;
  const urls = data.getData('text/uri-list').split(/\r?\n/).filter((line) => line && !line.startsWith('#'));
  const value = (urls.length ? urls.join('\n') : data.getData('text/plain')).trim();
  return isValidHref(value) ? value : null;
}
