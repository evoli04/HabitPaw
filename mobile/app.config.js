const appJson = require('./app.json');

module.exports = () => {
  const base = appJson.expo;
  const plugins = (base.plugins || []).filter((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    return name !== 'expo-build-properties';
  });

  if (process.env.HABITPAW_ALLOW_CLEARTEXT === '1') {
    plugins.push([
      'expo-build-properties',
      {
        android: {
          usesCleartextTraffic: true,
        },
      },
    ]);
  }

  return {
    ...base,
    plugins,
  };
};
