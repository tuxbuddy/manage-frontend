import { RepositoryArchitecture, RepositoryUpstreamProfile } from './types';

export type RepositoryUpstreamMode = 'custom' | 'profile';
export type OpenCloudOSChannel = 'BaseOS' | 'AppStream';
export type RepositorySyncScope = 'all' | 'filtered';

/** PackageFilterPreset：按上游来源和架构提供的包筛选预设。 */
export type PackageFilterPreset = {
  value: string;
  label: string;
  patterns: string[];
  channels?: string[];
  verifiedVersions?: string[];
  verifiedArchitectures?: RepositoryArchitecture[];
};

export const upstreamModeOptions = [
  { value: 'profile', label: '快捷选择' },
  { value: 'custom', label: '自定义地址' },
];

export const openCloudOSChannelOptions = [
  { value: 'BaseOS', label: 'BaseOS（基础系统）' },
  { value: 'AppStream', label: 'AppStream（应用组件）' },
];

export const builtInUpstreamProfiles: RepositoryUpstreamProfile[] = [
  {
    id: 'builtin-opencloudos-baseos',
    project_id: '0',
    name: 'OpenCloudOS BaseOS',
    description: 'OpenCloudOS 基础系统软件包官方源',
    system_product: 'OpenCloudOS',
    channel: 'BaseOS',
    url_template: 'https://mirrors.opencloudos.org/opencloudos/{version}/BaseOS/{architecture}/os/',
    supported_versions: [],
    supported_architectures: [
      RepositoryArchitecture.X86_64,
      RepositoryArchitecture.AArch64,
      RepositoryArchitecture.Noarch,
    ],
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-opencloudos-appstream',
    project_id: '0',
    name: 'OpenCloudOS AppStream',
    description: 'OpenCloudOS 应用与运行时组件官方源',
    system_product: 'OpenCloudOS',
    channel: 'AppStream',
    url_template: 'https://mirrors.opencloudos.org/opencloudos/{version}/AppStream/{architecture}/os/',
    supported_versions: [],
    supported_architectures: [
      RepositoryArchitecture.X86_64,
      RepositoryArchitecture.AArch64,
      RepositoryArchitecture.Noarch,
    ],
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-opencloudos-baseos-tech',
    project_id: '0',
    name: 'OpenCloudOS BaseOS 国内镜像',
    description: 'OpenCloudOS 基础系统软件包国内镜像源，与官方源同构',
    system_product: 'OpenCloudOS',
    channel: 'BaseOS',
    url_template: 'https://mirrors.opencloudos.tech/opencloudos/{version}/BaseOS/{architecture}/os/',
    supported_versions: [],
    supported_architectures: [
      RepositoryArchitecture.X86_64,
      RepositoryArchitecture.AArch64,
      RepositoryArchitecture.Noarch,
    ],
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-opencloudos-appstream-tech',
    project_id: '0',
    name: 'OpenCloudOS AppStream 国内镜像',
    description: 'OpenCloudOS 应用与运行时组件国内镜像源，与官方源同构',
    system_product: 'OpenCloudOS',
    channel: 'AppStream',
    url_template: 'https://mirrors.opencloudos.tech/opencloudos/{version}/AppStream/{architecture}/os/',
    supported_versions: [],
    supported_architectures: [
      RepositoryArchitecture.X86_64,
      RepositoryArchitecture.AArch64,
      RepositoryArchitecture.Noarch,
    ],
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
];

export const syncScopeOptions = [
  { value: 'all', label: '全部软件包' },
  { value: 'filtered', label: '按规则筛选' },
];

export const includePackagePresets: PackageFilterPreset[] = [
  {
    value: 'base-tools',
    label: '基础系统工具',
    patterns: ['bash', 'coreutils', 'rpm', 'dnf', 'curl'],
    channels: ['BaseOS'],
    verifiedVersions: ['9.6'],
    verifiedArchitectures: [RepositoryArchitecture.X86_64, RepositoryArchitecture.AArch64],
  },
  {
    value: 'base-repository-tools',
    label: '仓库客户端与签名工具',
    patterns: ['dnf-plugins-core', 'rpm-sign', 'gnupg2'],
    channels: ['BaseOS'],
    verifiedVersions: ['9.6'],
    verifiedArchitectures: [RepositoryArchitecture.X86_64, RepositoryArchitecture.AArch64],
  },
  {
    value: 'appstream-repository-tools',
    label: '仓库元数据与下载工具',
    patterns: ['createrepo_c', 'createrepo_c-libs', 'wget'],
    channels: ['AppStream'],
    verifiedVersions: ['9.6'],
    verifiedArchitectures: [RepositoryArchitecture.X86_64, RepositoryArchitecture.AArch64],
  },
  {
    value: 'container-tools',
    label: '容器工具',
    patterns: ['buildah', 'skopeo', 'container-selinux', 'crun', 'runc'],
    channels: ['AppStream'],
    verifiedVersions: ['9.6'],
    verifiedArchitectures: [RepositoryArchitecture.X86_64, RepositoryArchitecture.AArch64],
  },
  {
    value: 'noarch-base-management',
    label: '平台无关系统管理组件',
    patterns: ['dnf', 'dnf-data', 'dnf-plugins-core', 'opencloudos-release', 'python3-dnf-plugin-versionlock'],
    channels: ['BaseOS'],
    verifiedVersions: ['9.6'],
    verifiedArchitectures: [RepositoryArchitecture.Noarch],
  },
  {
    value: 'noarch-container-policy',
    label: '平台无关容器策略',
    patterns: ['container-selinux'],
    channels: ['AppStream'],
    verifiedVersions: ['9.6'],
    verifiedArchitectures: [RepositoryArchitecture.Noarch],
  },
  {
    value: 'noarch-build-tools',
    label: '平台无关构建工具',
    patterns: ['cmake-data', 'meson', 'python3-pip'],
    channels: ['AppStream'],
    verifiedVersions: ['9.6'],
    verifiedArchitectures: [RepositoryArchitecture.Noarch],
  },
];

export const excludePackagePresets: PackageFilterPreset[] = [
  {
    value: 'debug-packages',
    label: '调试包',
    patterns: ['*-debuginfo', '*-debugsource'],
  },
  {
    value: 'development-packages',
    label: '开发包',
    patterns: ['*-devel', '*-static'],
  },
  {
    value: 'documentation-packages',
    label: '文档和语言包',
    patterns: ['*-doc', '*-docs', '*-langpack-*'],
  },
];

/** architecturePath：封装本页面复用的数据转换或交互步骤。 */
export function architecturePath(architecture: RepositoryArchitecture): string {
  if (architecture === RepositoryArchitecture.X86_64) return 'x86_64';
  if (architecture === RepositoryArchitecture.AArch64) return 'aarch64';
  if (architecture === RepositoryArchitecture.Noarch) return 'noarch';
  return '';
}

/** resolveUpstreamProfileURL：按既有规则解析当前操作所需的值。 */
export function resolveUpstreamProfileURL(
  profile: RepositoryUpstreamProfile,
  productVersion: string,
  architecture: RepositoryArchitecture,
): string {
  const version = productVersion.trim();
  const architectureValue =
    profile.builtin && profile.system_product === 'OpenCloudOS' && architecture === RepositoryArchitecture.Noarch
      ? 'x86_64'
      : architecturePath(architecture);
  if (!version || !/^[A-Za-z0-9._-]+$/.test(version) || !architectureValue) return '';
  if (profile.supported_versions.length && !profile.supported_versions.includes(version)) return '';
  if (!profile.supported_architectures.includes(architecture)) return '';
  return profile.url_template.replaceAll('{version}', version).replaceAll('{architecture}', architectureValue);
}

/** detectUpstreamProfile：封装本页面复用的数据转换或交互步骤。 */
export function detectUpstreamProfile(
  profiles: RepositoryUpstreamProfile[],
  upstreamURL: string,
  productVersion: string,
  architecture: RepositoryArchitecture,
): RepositoryUpstreamProfile | null {
  const normalizedURL = upstreamURL.trim().replace(/\/+$/, '');
  if (!normalizedURL) return null;
  return (
    profiles.find(
      (profile) =>
        resolveUpstreamProfileURL(profile, productVersion, architecture).replace(/\/+$/, '') === normalizedURL,
    ) || null
  );
}

/** buildOpenCloudOSUpstreamURL：根据当前表单和服务端数据生成请求参数。 */
export function buildOpenCloudOSUpstreamURL(
  productVersion: string,
  channel: OpenCloudOSChannel,
  architecture: RepositoryArchitecture,
): string {
  const profile = builtInUpstreamProfiles.find((item) => item.channel === channel);
  return profile ? resolveUpstreamProfileURL(profile, productVersion, architecture) : '';
}

/** detectOpenCloudOSChannel：封装本页面复用的数据转换或交互步骤。 */
export function detectOpenCloudOSChannel(
  upstreamURL: string,
  productVersion: string,
  architecture: RepositoryArchitecture,
): OpenCloudOSChannel | null {
  const normalizedURL = upstreamURL.trim().replace(/\/+$/, '');
  if (!normalizedURL) return null;
  return (
    (['BaseOS', 'AppStream'] as OpenCloudOSChannel[]).find((channel) => {
      const generatedURL = buildOpenCloudOSUpstreamURL(productVersion, channel, architecture);
      if (!generatedURL) return false;
      const candidates = ['org', 'tech'].map((domain) =>
        generatedURL.replace('mirrors.opencloudos.org', `mirrors.opencloudos.${domain}`).replace(/\/+$/, ''),
      );
      return candidates.includes(normalizedURL);
    }) || null
  );
}

/** mergePackagePatterns：封装本页面复用的数据转换或交互步骤。 */
export function mergePackagePatterns(current: string[], added: string[]): string[] {
  return [...new Set([...current, ...added].map((pattern) => pattern.trim()).filter(Boolean))];
}

/** packagePresetOptions：封装本页面复用的数据转换或交互步骤。 */
export function packagePresetOptions(presets: PackageFilterPreset[]) {
  return presets.map(({ value, label }) => ({ value, label }));
}

/** packagePresetsForUpstream：封装本页面复用的数据转换或交互步骤。 */
export function packagePresetsForUpstream(
  presets: PackageFilterPreset[],
  profile: RepositoryUpstreamProfile | null | undefined,
  productVersion: string,
  architecture: RepositoryArchitecture,
): PackageFilterPreset[] {
  if (!profile?.builtin) return [];
  return presets.filter(
    (preset) =>
      (!preset.channels?.length || preset.channels.includes(profile.channel)) &&
      (!preset.verifiedVersions?.length || preset.verifiedVersions.includes(productVersion.trim())) &&
      (!preset.verifiedArchitectures?.length || preset.verifiedArchitectures.includes(architecture)),
  );
}

/** upstreamProfileOptions：封装本页面复用的数据转换或交互步骤。 */
export function upstreamProfileOptions(profiles: RepositoryUpstreamProfile[]) {
  return profiles
    .filter((profile) => profile.enabled)
    .map((profile) => ({
      value: profile.id,
      label: `${profile.system_product} · ${profile.channel} · ${profile.name}${profile.builtin ? '（内置）' : ''}`,
    }));
}
