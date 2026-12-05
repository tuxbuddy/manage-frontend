import { describe, expect, it } from 'vitest';
import { RepositoryArchitecture } from './types';
import {
  builtInUpstreamProfiles,
  buildOpenCloudOSUpstreamURL,
  detectUpstreamProfile,
  detectOpenCloudOSChannel,
  mergePackagePatterns,
  packagePresetsForUpstream,
  resolveUpstreamProfileURL,
  includePackagePresets,
} from './repository-form-options';

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup1() {
  it('builds OpenCloudOS upstream URLs from existing repository fields', () => {
    expect(buildOpenCloudOSUpstreamURL('9.6', 'BaseOS', RepositoryArchitecture.X86_64)).toBe(
      'https://mirrors.opencloudos.org/opencloudos/9.6/BaseOS/x86_64/os/',
    );
    expect(buildOpenCloudOSUpstreamURL('9.6', 'AppStream', RepositoryArchitecture.AArch64)).toBe(
      'https://mirrors.opencloudos.org/opencloudos/9.6/AppStream/aarch64/os/',
    );
    expect(buildOpenCloudOSUpstreamURL('9.6', 'BaseOS', RepositoryArchitecture.Noarch)).toBe(
      'https://mirrors.opencloudos.org/opencloudos/9.6/BaseOS/x86_64/os/',
    );
  });

  it('recognizes official URLs without changing custom upstreams', () => {
    expect(
      detectOpenCloudOSChannel(
        'https://mirrors.opencloudos.tech/opencloudos/9.6/AppStream/x86_64/os/',
        '9.6',
        RepositoryArchitecture.X86_64,
      ),
    ).toBe('AppStream');
    expect(
      detectOpenCloudOSChannel('https://mirror.internal.example/oc9/', '9.6', RepositoryArchitecture.X86_64),
    ).toBeNull();
  });

  it('uses the verified OpenCloudOS metadata entry for noarch packages', () => {
    const appStreamURL = buildOpenCloudOSUpstreamURL('9.6', 'AppStream', RepositoryArchitecture.Noarch);
    expect(appStreamURL).toBe('https://mirrors.opencloudos.org/opencloudos/9.6/AppStream/x86_64/os/');
    expect(detectOpenCloudOSChannel(appStreamURL, '9.6', RepositoryArchitecture.Noarch)).toBe('AppStream');
  });

  it('adds preset patterns without removing custom values or creating duplicates', () => {
    expect(mergePackagePatterns(['custom-*', 'bash'], ['bash', ' rpm ', ''])).toEqual(['custom-*', 'bash', 'rpm']);
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup2() {
  it('only exposes package groups verified for the selected upstream channel', () => {
    const baseOS = packagePresetsForUpstream(
      includePackagePresets,
      builtInUpstreamProfiles[0],
      '9.6',
      RepositoryArchitecture.X86_64,
    );
    const appStream = packagePresetsForUpstream(
      includePackagePresets,
      builtInUpstreamProfiles[1],
      '9.6',
      RepositoryArchitecture.X86_64,
    );

    expect(baseOS.map(({ value }) => value)).toEqual(['base-tools', 'base-repository-tools']);
    expect(appStream.map(({ value }) => value)).toEqual(['appstream-repository-tools', 'container-tools']);
    expect(packagePresetsForUpstream(includePackagePresets, null, '9.6', RepositoryArchitecture.X86_64)).toEqual([]);
    expect(appStream.find(({ value }) => value === 'container-tools')?.patterns).not.toContain('podman*');
    expect(
      packagePresetsForUpstream(
        includePackagePresets,
        builtInUpstreamProfiles[0],
        '9.5',
        RepositoryArchitecture.X86_64,
      ),
    ).toEqual([]);
    expect(
      packagePresetsForUpstream(
        includePackagePresets,
        { ...builtInUpstreamProfiles[0], id: 'project-source', builtin: false },
        '9.6',
        RepositoryArchitecture.X86_64,
      ),
    ).toEqual([]);
    expect(
      packagePresetsForUpstream(
        includePackagePresets,
        builtInUpstreamProfiles[0],
        '9.6',
        RepositoryArchitecture.AArch64,
      ).map(({ value }) => value),
    ).toEqual(['base-tools', 'base-repository-tools']);
    expect(
      packagePresetsForUpstream(
        includePackagePresets,
        builtInUpstreamProfiles[0],
        '9.6',
        RepositoryArchitecture.Noarch,
      ).map(({ value }) => value),
    ).toEqual(['noarch-base-management']);
    expect(
      packagePresetsForUpstream(
        includePackagePresets,
        builtInUpstreamProfiles[1],
        '9.6',
        RepositoryArchitecture.Noarch,
      ).map(({ value }) => value),
    ).toEqual(['noarch-container-policy', 'noarch-build-tools']);
  });
}

/** 在原 describe 上下文中登记一组契约，保留测试名称、顺序和全部断言。 */
function registerRepositoryContractGroup3() {
  it('resolves and detects a configured upstream profile without persisting a profile dependency', () => {
    const profile = {
      ...builtInUpstreamProfiles[0],
      id: 'custom-profile',
      url_template: 'https://mirror.internal.example/{version}/base/{architecture}/',
      supported_versions: ['9.6'],
    };
    const resolved = resolveUpstreamProfileURL(profile, '9.6', RepositoryArchitecture.X86_64);
    expect(resolved).toBe('https://mirror.internal.example/9.6/base/x86_64/');
    expect(detectUpstreamProfile([profile], resolved, '9.6', RepositoryArchitecture.X86_64)?.id).toBe('custom-profile');
    expect(resolveUpstreamProfileURL(profile, '9.4', RepositoryArchitecture.X86_64)).toBe('');
  });

  it('exposes domestic mirror profiles with the same presets as the official source', () => {
    const baseOS = builtInUpstreamProfiles.find((item) => item.id === 'builtin-opencloudos-baseos-tech');
    const appStream = builtInUpstreamProfiles.find((item) => item.id === 'builtin-opencloudos-appstream-tech');

    expect(baseOS?.url_template).toContain('mirrors.opencloudos.tech');
    expect(appStream?.url_template).toContain('mirrors.opencloudos.tech');
    expect(baseOS && resolveUpstreamProfileURL(baseOS, '9.6', RepositoryArchitecture.X86_64)).toBe(
      'https://mirrors.opencloudos.tech/opencloudos/9.6/BaseOS/x86_64/os/',
    );
    expect(
      packagePresetsForUpstream(includePackagePresets, baseOS, '9.6', RepositoryArchitecture.X86_64).map(
        ({ value }) => value,
      ),
    ).toEqual(
      packagePresetsForUpstream(
        includePackagePresets,
        builtInUpstreamProfiles[0],
        '9.6',
        RepositoryArchitecture.X86_64,
      ).map(({ value }) => value),
    );
    expect(
      packagePresetsForUpstream(includePackagePresets, appStream, '9.6', RepositoryArchitecture.X86_64).map(
        ({ value }) => value,
      ),
    ).toEqual(
      packagePresetsForUpstream(
        includePackagePresets,
        builtInUpstreamProfiles[1],
        '9.6',
        RepositoryArchitecture.X86_64,
      ).map(({ value }) => value),
    );
  });
}

describe('repository form options', () => {
  registerRepositoryContractGroup1();
  registerRepositoryContractGroup2();
  registerRepositoryContractGroup3();
});
