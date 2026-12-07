module.exports = ({ config } = {}) => {
  const base = config || require('./app.json').expo;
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

  const updateChannel = process.env.HABITPAW_UPDATE_CHANNEL?.trim() || 'production';

  return {
    ...base,
    plugins,
    updates: {
      ...(base.updates || {}),
      requestHeaders: {
        ...(base.updates?.requestHeaders || {}),
        'expo-channel-name': updateChannel,
      },
    },
  };
};
