import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOGIN_TARGET,
  OIDC_ERROR_MESSAGES,
  OIDC_LOGOUT_URL,
  SSO_CALLBACK_PATH,
  SSO_REDIRECT_PATH,
  arkConsoleLink,
  oidcErrorMessage,
  oidcLoginUrl,
  safePostLoginTarget,
  sanitizeReturnTo,
  ssoRedirectLocation,
} from './oidc';

describe('OIDC helpers', () => {
  it('maps every whitelisted sso_error code to a readable message', () => {
    [
      'sso_disabled',
      'state_invalid',
      'idp_error',
      'exchange_failed',
      'id_token_invalid',
      'provider_unavailable',
      'account_disabled',
      'account_link_denied',
      'internal_error',
    ].forEach((code) => {
      expect(OIDC_ERROR_MESSAGES[code]).toBeTruthy();
      expect(oidcErrorMessage(code)).toBe(OIDC_ERROR_MESSAGES[code]);
    });
    expect(oidcErrorMessage('unknown_code')).toBe(OIDC_ERROR_MESSAGES.internal_error);
    expect(oidcErrorMessage(undefined)).toBe(OIDC_ERROR_MESSAGES.internal_error);
    expect(oidcErrorMessage('constructor')).toBe(OIDC_ERROR_MESSAGES.internal_error);
  });

  it('does not send the callback into another login or SSO flow', () => {
    ['/manage/sso/redirect?redirect=/manage/login', '/manage/SSO/callback/', '/login', '/manage/login#x'].forEach((target) => {
      expect(safePostLoginTarget(target)).toBe(DEFAULT_LOGIN_TARGET);
    });
    expect(safePostLoginTarget('/manage/instances?project_id=4&view=ownership')).toBe(
      '/manage/instances?project_id=4&view=ownership',
    );
  });

  it('opens only the configured Ark SSO entry for authorized members with SSO enabled', () => {
    const origin = 'https://ark.example.org:30743';
    expect(arkConsoleLink(`${origin}/`, true, true)).toBe(`${origin}/#/sso/redirect`);
    expect(arkConsoleLink(origin, true, true, 13)).toBe(`${origin}/#/sso/redirect?project_id=13`);
    expect(arkConsoleLink(origin, true, false, 13)).toBe('');
    [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1].forEach((invalid) => {
      expect(arkConsoleLink(origin, true, true, invalid)).toBe('');
    });
    expect(arkConsoleLink(origin, false, true)).toBe('');
    expect(arkConsoleLink(origin, true, false)).toBe('');
    [
      undefined, '', '//ark.example.org', 'http://ark.example.org', 'https://x@ark.example.org',
      'https://ark.example.org:65536', 'https://ark.example.org:0', `${origin}/other`,
      `${origin}?next=x`, `${origin}#x`, `${origin}\\x`, `${origin}/..`, ['javascript', 'alert(1)'].join(':'),
    ].forEach((value) => expect(arkConsoleLink(value, true, true)).toBe(''));
  });

  it('sanitizes return_to to station-relative paths only', () => {
    expect(sanitizeReturnTo('/manage/dashboard?project_id=1')).toBe('/manage/dashboard?project_id=1');
    expect(sanitizeReturnTo('//evil.example/x')).toBe('');
    expect(sanitizeReturnTo('https://evil.example')).toBe('');
    expect(sanitizeReturnTo('/a\\b')).toBe('');
    expect(sanitizeReturnTo('/a\nb')).toBe('');
    expect(sanitizeReturnTo(undefined)).toBe('');
  });

  it('builds the SSO login URL with an encoded redirect parameter', () => {
    expect(oidcLoginUrl('/manage/dashboard?project_id=1')).toBe(
      '/api/v1/auth/oidc/login?redirect=%2Fmanage%2Fdashboard%3Fproject_id%3D1',
    );
    expect(oidcLoginUrl('//evil.example')).toBe('/api/v1/auth/oidc/login');
    expect(oidcLoginUrl('')).toBe('/api/v1/auth/oidc/login');
  });

  it('exposes the logout relay URL', () => {
    expect(OIDC_LOGOUT_URL).toBe('/api/v1/auth/oidc/logout');
  });

  it('builds SSO transition/callback locations and safe fallbacks', () => {
    expect(SSO_REDIRECT_PATH).toBe('/manage/sso/redirect');
    expect(SSO_CALLBACK_PATH).toBe('/manage/sso/callback');
    expect(ssoRedirectLocation('/manage/instances/1?tab=overview')).toEqual({
      path: '/manage/sso/redirect',
      query: { redirect: '/manage/instances/1?tab=overview' },
    });
    expect(ssoRedirectLocation('//evil.example')).toEqual({ path: '/manage/sso/redirect', query: {} });
    expect(ssoRedirectLocation('')).toEqual({ path: '/manage/sso/redirect', query: {} });
    expect(safePostLoginTarget('/manage/instances/1')).toBe('/manage/instances/1');
    expect(safePostLoginTarget('//evil.example')).toBe(DEFAULT_LOGIN_TARGET);
    expect(safePostLoginTarget(undefined)).toBe('/manage/workbench');
  });
});
