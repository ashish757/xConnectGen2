import { describe, expect, it, vi, afterEach } from 'vitest';
import { getBaseAwarePath, navigateToLogin, setCustomNavigate } from './navigationHelper';

describe('navigationHelper', () => {
  afterEach(() => {
    setCustomNavigate(null);
  });

  it('builds root and /admin/ sub-path aware URLs cleanly', () => {
    expect(getBaseAwarePath('/login', '/')).toBe('/login');
    expect(getBaseAwarePath('/login', '/admin/')).toBe('/admin/login');
    expect(getBaseAwarePath('login', '/admin')).toBe('/admin/login');
  });

  it('delegates to customNavigate with router-relative /login when registered', () => {
    const nav = vi.fn();
    setCustomNavigate(nav);
    navigateToLogin();
    expect(nav).toHaveBeenCalledWith('/login');
  });
});
