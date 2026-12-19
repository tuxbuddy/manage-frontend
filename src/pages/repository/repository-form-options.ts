import { RepositoryArchitecture, RepositoryUpstreamProfile } from './types';

export type RepositoryUpstreamMode = 'custom' | 'profile';
export type OpenCloudOSChannel = 'BaseOS' | 'AppStream';
export type RepositoryPackageFormat = 'rpm' | 'deb';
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

const allArchitectures = [
  RepositoryArchitecture.X86_64,
  RepositoryArchitecture.AArch64,
  RepositoryArchitecture.Noarch,
];
const rpmArchitectures = [RepositoryArchitecture.X86_64, RepositoryArchitecture.AArch64];

/**
 * 内置上游模板（多发行版）。与 manage-service 启动种子（builtin_profiles.go）保持同名同构：
 * 服务端已种子化后 API 列表会带回内置行，这里的前端数组只作离线兜底与单测基线。
 * deb 模板（Ubuntu/Debian）走 apt dists 目录，URL 与架构无关，不带 {architecture} 占位；
 * 版本填套件代号（noble/jammy/bookworm/trixie 等），组件（main/universe…）由上游 Release 决定。
 */
export const builtInUpstreamProfiles: RepositoryUpstreamProfile[] = [
  // ---- OpenCloudOS ----
  {
    id: 'builtin-opencloudos-baseos',
    project_id: '0',
    name: 'OpenCloudOS BaseOS',
    description: 'OpenCloudOS 基础系统软件包官方源',
    system_product: 'OpenCloudOS',
    channel: 'BaseOS',
    url_template: 'https://mirrors.opencloudos.org/opencloudos/{version}/BaseOS/{architecture}/os/',
    package_format: 'rpm',
    supported_versions: [],
    supported_architectures: allArchitectures,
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
    package_format: 'rpm',
    supported_versions: [],
    supported_architectures: allArchitectures,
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
    package_format: 'rpm',
    supported_versions: [],
    supported_architectures: allArchitectures,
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
    package_format: 'rpm',
    supported_versions: [],
    supported_architectures: allArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  // ---- CentOS Stream / Rocky / AlmaLinux / EPEL / Kylin（rpm 系）----
  {
    id: 'builtin-centos-stream-baseos',
    project_id: '0',
    name: 'CentOS Stream BaseOS',
    description: 'CentOS Stream 基础系统官方源，版本填主版本号（9/10）',
    system_product: 'CentOS Stream',
    channel: 'BaseOS',
    url_template: 'https://stream.centos.org/{version}-stream/BaseOS/{architecture}/os/',
    package_format: 'rpm',
    supported_versions: ['9', '10'],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-centos-stream-appstream',
    project_id: '0',
    name: 'CentOS Stream AppStream',
    description: 'CentOS Stream 应用组件官方源',
    system_product: 'CentOS Stream',
    channel: 'AppStream',
    url_template: 'https://stream.centos.org/{version}-stream/AppStream/{architecture}/os/',
    package_format: 'rpm',
    supported_versions: ['9', '10'],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-rocky-baseos',
    project_id: '0',
    name: 'Rocky Linux BaseOS',
    description: 'Rocky Linux 基础系统官方源（CVE 公告流与 RHEL 同源）',
    system_product: 'Rocky Linux',
    channel: 'BaseOS',
    url_template: 'https://dl.rockylinux.org/pub/rocky/{version}/BaseOS/{architecture}/os/',
    package_format: 'rpm',
    supported_versions: ['8', '9', '10'],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-rocky-appstream',
    project_id: '0',
    name: 'Rocky Linux AppStream',
    description: 'Rocky Linux 应用组件官方源',
    system_product: 'Rocky Linux',
    channel: 'AppStream',
    url_template: 'https://dl.rockylinux.org/pub/rocky/{version}/AppStream/{architecture}/os/',
    package_format: 'rpm',
    supported_versions: ['8', '9', '10'],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-rocky-baseos-tuna',
    project_id: '0',
    name: 'Rocky Linux BaseOS 国内镜像',
    description: 'Rocky Linux 基础系统清华镜像源',
    system_product: 'Rocky Linux',
    channel: 'BaseOS',
    url_template: 'https://mirrors.tuna.tsinghua.edu.cn/rocky/{version}/BaseOS/{architecture}/os/',
    package_format: 'rpm',
    supported_versions: ['8', '9', '10'],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-almalinux-baseos',
    project_id: '0',
    name: 'AlmaLinux BaseOS',
    description: 'AlmaLinux 基础系统官方源',
    system_product: 'AlmaLinux',
    channel: 'BaseOS',
    url_template: 'https://repo.almalinux.org/almalinux/{version}/BaseOS/{architecture}/os/',
    package_format: 'rpm',
    supported_versions: ['8', '9', '10'],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-almalinux-appstream',
    project_id: '0',
    name: 'AlmaLinux AppStream',
    description: 'AlmaLinux 应用组件官方源',
    system_product: 'AlmaLinux',
    channel: 'AppStream',
    url_template: 'https://repo.almalinux.org/almalinux/{version}/AppStream/{architecture}/os/',
    package_format: 'rpm',
    supported_versions: ['8', '9', '10'],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-epel',
    project_id: '0',
    name: 'EPEL',
    description: 'EPEL 社区附加包源，版本与 RHEL 系主版本对应',
    system_product: 'EPEL',
    channel: 'EPEL',
    url_template: 'https://dl.fedoraproject.org/pub/epel/{version}/Everything/{architecture}/',
    package_format: 'rpm',
    supported_versions: ['8', '9', '10'],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-kylin-v10',
    project_id: '0',
    name: '银河麒麟 V10 基础源',
    description: '银河麒麟高级服务器版 V10 官方源，版本填 SP 号（如 V10SP3）',
    system_product: 'Kylin',
    channel: 'BaseOS',
    url_template: 'https://update.cs2c.com.cn/NS/V10/{version}/os/adv/lic/base/{architecture}/',
    package_format: 'rpm',
    supported_versions: ['V10SP3'],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  // ---- Ubuntu / Debian（deb 系：dists 模板，组件由 Release 决定）----
  {
    id: 'builtin-ubuntu-official',
    project_id: '0',
    name: 'Ubuntu 官方主源',
    description: 'Ubuntu 官方源，版本填套件代号（如 noble、jammy），同步 Release 全部组件',
    system_product: 'Ubuntu',
    channel: '',
    url_template: 'https://archive.ubuntu.com/ubuntu/dists/{version}/',
    package_format: 'deb',
    supported_versions: [],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-ubuntu-tuna',
    project_id: '0',
    name: 'Ubuntu 清华镜像',
    description: 'Ubuntu 清华镜像源，版本填套件代号（如 noble、jammy）',
    system_product: 'Ubuntu',
    channel: '',
    url_template: 'https://mirrors.tuna.tsinghua.edu.cn/ubuntu/dists/{version}/',
    package_format: 'deb',
    supported_versions: [],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-debian-official',
    project_id: '0',
    name: 'Debian 官方源',
    description: 'Debian 官方源（12 bookworm / 13 trixie），同步 Release 全部组件',
    system_product: 'Debian',
    channel: '',
    url_template: 'https://deb.debian.org/debian/dists/{version}/',
    package_format: 'deb',
    supported_versions: ['bookworm', 'trixie'],
    supported_architectures: rpmArchitectures,
    default_include_packages: [],
    default_exclude_packages: [],
    enabled: true,
    created_by: 'system',
    builtin: true,
  },
  {
    id: 'builtin-debian-tuna',
    project_id: '0',
    name: 'Debian 清华镜像',
    description: 'Debian 清华镜像源（12 bookworm / 13 trixie）',
    system_product: 'Debian',
    channel: '',
    url_template: 'https://mirrors.tuna.tsinghua.edu.cn/debian/dists/{version}/',
    package_format: 'deb',
    supported_versions: ['bookworm', 'trixie'],
    supported_architectures: rpmArchitectures,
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
  // 内置 rpm 模板的 noarch 目录没有独立元数据入口，统一落到 x86_64（守卫也按 x86_64 过）；
  // deb 模板不带 {architecture} 占位，替换是空操作。
  const builtinRpmNoarch =
    profile.builtin && profile.package_format !== 'deb' && architecture === RepositoryArchitecture.Noarch;
  const architectureValue = builtinRpmNoarch ? 'x86_64' : architecturePath(architecture);
  if (!version || !/^[A-Za-z0-9._-]+$/.test(version) || !architectureValue) return '';
  if (profile.supported_versions?.length && !profile.supported_versions.includes(version)) return '';
  const guardArchitecture = builtinRpmNoarch ? RepositoryArchitecture.X86_64 : architecture;
  if (profile.supported_architectures?.length && !profile.supported_architectures.includes(guardArchitecture)) {
    return '';
  }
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

/**
 * mergeUpstreamProfiles：合并 API 返回的上游模板与前端内置兜底数组。
 * 服务端种子化后列表会带回 project 0 的内置行（按名称幂等），同名内置行以服务端为准，
 * 前端兜底只补服务端还没种子到的条目；同时给老版本服务端的行补齐 supported_* 默认值，
 * 避免 resolveUpstreamProfileURL 读到 undefined。
 */
export function mergeUpstreamProfiles(apiProfiles: RepositoryUpstreamProfile[]): RepositoryUpstreamProfile[] {
  const apiByName = new Map<string, RepositoryUpstreamProfile>();
  apiProfiles.forEach((row) => {
    apiByName.set(row.name, {
      ...row,
      supported_versions: row.supported_versions ?? [],
      supported_architectures: row.supported_architectures ?? [],
      default_include_packages: row.default_include_packages ?? [],
      default_exclude_packages: row.default_exclude_packages ?? [],
      builtin: Boolean(row.builtin) || row.project_id === '0',
    });
  });
  const fallback = builtInUpstreamProfiles.filter((profile) => !apiByName.has(profile.name));
  return [...apiByName.values(), ...fallback];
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

/** upstreamProfileOptions：内置/自定义模板的下拉选项；channel 为空（deb）时跳过该段。 */
export function upstreamProfileOptions(profiles: RepositoryUpstreamProfile[]) {
  return profiles
    .filter((profile) => profile.enabled)
    .map((profile) => ({
      value: profile.id,
      label: [profile.system_product, profile.channel, profile.name]
        .filter(Boolean)
        .join(' · ') + (profile.builtin ? '（内置）' : ''),
    }));
}
