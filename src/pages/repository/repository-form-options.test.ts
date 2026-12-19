import { describe, expect, it } from 'vitest';
import { RepositoryArchitecture } from './types';
import {
  builtInUpstreamProfiles,
  buildOpenCloudOSUpstreamURL,
  detectUpstreamProfile,
  detectOpenCloudOSChannel,
  mergePackagePatterns,
  mergeUpstreamProfiles,
  packagePresetsForUpstream,
  resolveUpstreamProfileURL,
  upstreamProfileOptions,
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

/** 多发行版内置模板（与 manage-service 种子同名同构）：rpm/deb 解析分流契约。 */
function registerMultiDistroContractGroup() {
  it('covers rpm distros beyond OpenCloudOS with version guards', () => {
    const rocky = builtInUpstreamProfiles.find((item) => item.id === 'builtin-rocky-baseos');
    const kylin = builtInUpstreamProfiles.find((item) => item.id === 'builtin-kylin-v10');
    expect(rocky && resolveUpstreamProfileURL(rocky, '9', RepositoryArchitecture.X86_64)).toBe(
      'https://dl.rockylinux.org/pub/rocky/9/BaseOS/x86_64/os/',
    );
    // 版本守卫：不在 supported_versions 内时解析为空。
    expect(rocky && resolveUpstreamProfileURL(rocky, '7', RepositoryArchitecture.X86_64)).toBe('');
    // 内置 rpm 模板沿用 OpenCloudOS 的 noarch→x86_64 元数据入口规则。
    expect(rocky && resolveUpstreamProfileURL(rocky, '9', RepositoryArchitecture.Noarch)).toBe(
      'https://dl.rockylinux.org/pub/rocky/9/BaseOS/x86_64/os/',
    );
    const kylinURL = resolveUpstreamProfileURL(kylin!, 'V10SP3', RepositoryArchitecture.AArch64);
    expect(kylinURL).toBe('https://update.cs2c.com.cn/NS/V10/V10SP3/os/adv/lic/base/aarch64/');
  });

  it('resolves deb dist templates without an architecture placeholder', () => {
    const ubuntu = builtInUpstreamProfiles.find((item) => item.id === 'builtin-ubuntu-official');
    const debian = builtInUpstreamProfiles.find((item) => item.id === 'builtin-debian-official');
    expect(ubuntu && resolveUpstreamProfileURL(ubuntu, 'noble', RepositoryArchitecture.X86_64)).toBe(
      'https://archive.ubuntu.com/ubuntu/dists/noble/',
    );
    // URL 与架构无关：x86_64 / aarch64 解析结果一致。
    expect(ubuntu && resolveUpstreamProfileURL(ubuntu, 'noble', RepositoryArchitecture.AArch64)).toBe(
      'https://archive.ubuntu.com/ubuntu/dists/noble/',
    );
    // Debian 版本守卫走套件代号。
    expect(debian && resolveUpstreamProfileURL(debian, 'bookworm', RepositoryArchitecture.X86_64)).toBe(
      'https://deb.debian.org/debian/dists/bookworm/',
    );
    expect(debian && resolveUpstreamProfileURL(debian, 'noble', RepositoryArchitecture.X86_64)).toBe('');
    // deb 模板不命中 dnf 通道预设。
    expect(
      packagePresetsForUpstream(includePackagePresets, ubuntu, 'noble', RepositoryArchitecture.X86_64),
    ).toEqual([]);
  });
}

/** API 行与前端内置兜底的合并/归一化契约（服务端种子化后的双源一致性）。 */
function registerMergeContractGroup() {
  it('merges api profiles over builtin fallback with normalization and dedupe', () => {
    // 服务端种子已带同名内置行：以服务端为准，前端兜底不重复出现。
    const seeded = builtInUpstreamProfiles.map((profile) => ({
      ...profile,
      id: String(100 + profile.id.length),
      project_id: '0',
    }));
    const merged = mergeUpstreamProfiles(seeded);
    expect(merged.filter((profile) => profile.name === 'OpenCloudOS BaseOS')).toHaveLength(1);
    expect(merged[0].builtin).toBe(true);

    // 老版本服务端的自定义行缺 supported_* 字段：归一化为数组，解析不再崩。
    const legacyRow = mergeUpstreamProfiles([
      {
        ...builtInUpstreamProfiles[0],
        id: '7',
        name: '项目自有源',
        project_id: '1',
        builtin: false,
        supported_versions: undefined as unknown as string[],
        supported_architectures: undefined as unknown as RepositoryArchitecture[],
      },
    ]);
    const custom = legacyRow.find((profile) => profile.name === '项目自有源');
    expect(custom?.supported_versions).toEqual([]);
    expect(custom?.supported_architectures).toEqual([]);
    expect(
      resolveUpstreamProfileURL(custom!, '9.6', RepositoryArchitecture.X86_64),
    ).toBe('https://mirrors.opencloudos.org/opencloudos/9.6/BaseOS/x86_64/os/');
  });

  it('labels options without an empty channel segment for deb profiles', () => {
    const ubuntu = builtInUpstreamProfiles.find((item) => item.id === 'builtin-ubuntu-official');
    const labels = upstreamProfileOptions([ubuntu!]);
    expect(labels[0].label).toBe('Ubuntu · Ubuntu 官方主源（内置）');
    const opencloudos = builtInUpstreamProfiles.find((item) => item.id === 'builtin-opencloudos-baseos');
    expect(upstreamProfileOptions([opencloudos!])[0].label).toBe('OpenCloudOS · BaseOS · OpenCloudOS BaseOS（内置）');
  });
}

describe('repository form options', () => {
  registerRepositoryContractGroup1();
  registerRepositoryContractGroup2();
  registerRepositoryContractGroup3();
  registerMultiDistroContractGroup();
  registerMergeContractGroup();
});
