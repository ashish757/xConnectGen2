type NavigateFn = (path: string) => void;

let customNavigate: NavigateFn | null = null;

export function setCustomNavigate(fn: NavigateFn | null): void {
  customNavigate = fn;
}

export function getBaseAwarePath(path: string, baseUrl: string = import.meta.env.BASE_URL || '/'): string {
  const normalizedBase = baseUrl.replace(/\/$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${normalizedBase}${normalizedPath}`;
}

export function navigateToLogin(): void {
  if (customNavigate) {
    customNavigate('/login');
  } else if (typeof window !== 'undefined') {
    const loginPath = getBaseAwarePath('/login');
    if (window.location.pathname !== loginPath) {
      window.location.href = loginPath;
    }
  }
}
