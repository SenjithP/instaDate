module.exports = {
  preset: 'jest-expo',
  maxWorkers: 2,
  testMatch: ['<rootDir>/__tests__/**/*.test.{ts,tsx}'],
  testPathIgnorePatterns: ['/node_modules/', '/e2e/', '/dist-e2e-web/'],
};
