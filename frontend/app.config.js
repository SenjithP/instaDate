module.exports = ({ config }) => {
  const plugins = (config.plugins ?? []).map((plugin) => {
    if (
      Array.isArray(plugin) &&
      plugin[0] === '@react-native-google-signin/google-signin'
    ) {
      return [
        plugin[0],
        {
          ...(plugin[1] ?? {}),
          iosUrlScheme:
            process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME ||
            plugin[1]?.iosUrlScheme,
        },
      ];
    }
    return plugin;
  });
  if (!plugins.includes('expo-audio')) {
    plugins.push('expo-audio');
  }

  const parsedVersionCode = Number(process.env.EXPO_PUBLIC_ANDROID_VERSION_CODE);
  const versionCode =
    Number.isInteger(parsedVersionCode) && parsedVersionCode > 0
      ? parsedVersionCode
      : config.android?.versionCode ?? 1;

  return {
    ...config,
    name: process.env.EXPO_PUBLIC_APP_NAME || config.name,
    scheme: process.env.EXPO_PUBLIC_APP_SCHEME || config.scheme,
    ios: {
      ...config.ios,
      bundleIdentifier:
        process.env.EXPO_PUBLIC_IOS_BUNDLE_ID || config.ios?.bundleIdentifier,
      googleServicesFile:
        process.env.EXPO_PUBLIC_IOS_GOOGLE_SERVICES_FILE ||
        config.ios?.googleServicesFile,
    },
    android: {
      ...config.android,
      package:
        process.env.EXPO_PUBLIC_ANDROID_PACKAGE || config.android?.package,
      versionCode,
      googleServicesFile:
        process.env.EXPO_PUBLIC_ANDROID_GOOGLE_SERVICES_FILE ||
        config.android?.googleServicesFile,
    },
    plugins,
    extra: {
      ...config.extra,
      eas: {
        ...config.extra?.eas,
        projectId:
          process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
          config.extra?.eas?.projectId,
      },
    },
  };
};
