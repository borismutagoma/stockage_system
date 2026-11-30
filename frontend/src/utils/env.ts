export const IS_DEMO_SANDBOX = import.meta.env.VITE_DEMO_SANDBOX === 'true';

/**
 * Resolves a public/ asset path safely for both root hosting ("/")
 * and GitHub Pages subpath hosting ("/<repo-name>/").
 */
export function assetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const clean = relativePath.startsWith('/') ? relativePath.slice(1) : relativePath;
  return `${base.endsWith('/') ? base : base + '/'}${clean}`;
}

/**
 * Builds a share URL that works on both BrowserRouter (local/server)
 * and HashRouter (GitHub Pages static hosting).
 */
export function buildShareUrl(token: string): string {
  if (IS_DEMO_SANDBOX) {
    const basePath = window.location.pathname.endsWith('/')
      ? window.location.pathname
      : window.location.pathname + '/';
    return `${window.location.origin}${basePath}#/share/${token}`;
  }
  return `${window.location.origin}/share/${token}`;
}
