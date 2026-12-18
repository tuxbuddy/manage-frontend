import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOGIN_TARGET,
  OIDC_ERROR_MESSAGES,
  OIDC_LOGOUT_URL,
  SSO_CALLBACK_PATH,
  SSO_REDIRECT_PATH,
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
    expect(safePostLoginTarget(undefined)).toBe('/manage/dashboard');
  });
});
