type DevProxyEnv = {
  VITE_FOOTSTONE_TARGET?: string;
  VITE_SYSDIAGNOSE_TARGET?: string;
};

const resolveDevProxyTargets = (env: DevProxyEnv) => ({
  footstone: env.VITE_FOOTSTONE_TARGET || 'http://127.0.0.1:21000',
  sysdiagnose: env.VITE_SYSDIAGNOSE_TARGET || 'http://127.0.0.1:21006',
});

export default resolveDevProxyTargets;
