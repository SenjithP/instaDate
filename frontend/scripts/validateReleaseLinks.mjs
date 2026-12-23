import { validateProductionApiUrl } from './validateProductionApiUrl.mjs';

if (process.argv.includes('--require-release') ||
    [process.env.EAS_BUILD_PROFILE, process.env.EXPO_PUBLIC_APP_ENV].includes('production')) {
  for (const key of ['TERMS', 'PRIVACY', 'ACCOUNT_DELETION', 'CHILD_SAFETY']) {
    const variable = 'EXPO_PUBLIC_' + key + '_URL';
    try {
      const url = new URL(process.env[variable]);
      validateProductionApiUrl(url.origin);
      if (url.username || url.password ||
          /(^|\.)(example\.(org|com|net)|invalid|test|example)$/i.test(url.hostname)) throw new Error();
    } catch {
      console.error(variable + ' requires a published public HTTPS URL.');
      process.exitCode = 1;
    }
  }
}
