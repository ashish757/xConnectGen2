type NavigateFn = (path: string) => void;

let customNavigate: NavigateFn | null = null;

export function setCustomNavigate(fn: NavigateFn | null): void {
  customNavigate = fn;
}

export function navigateToLogin(): void {
  if (customNavigate) {
    customNavigate('/login');
  } else if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
}
