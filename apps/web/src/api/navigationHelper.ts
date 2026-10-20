type NavigateFunction = (path: string, options?: { replace?: boolean; state?: any }) => void;

let customNavigate: NavigateFunction | null = null;

export function registerNavigator(navigate: NavigateFunction): void {
  customNavigate = navigate;
}

export function navigateTo(path: string, options?: { replace?: boolean; state?: any }): void {
  if (customNavigate) {
    customNavigate(path, options);
  } else if (typeof window !== 'undefined') {
    if (window.location.pathname !== path) {
      window.location.assign(path);
    }
  }
}

export function navigateToLogin(): void {
  navigateTo('/login');
}
