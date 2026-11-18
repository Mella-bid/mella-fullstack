const transform = { '^.+\\.ts$': ['ts-jest', { isolatedModules: true }] };

/** Two projects: fast unit tests, and e2e tests that hit the real Nest app + PostgreSQL. */
module.exports = {
  // Global option (Jest ignores it inside `projects`). E2E workflows hash several passwords per test.
  testTimeout: 60000,
  projects: [
    {
      displayName: 'unit',
      testEnvironment: 'node',
      transform,
      moduleFileExtensions: ['ts', 'js', 'json'],
      testMatch: ['<rootDir>/src/**/*.spec.ts'],
    },
    {
      displayName: 'e2e',
      testEnvironment: 'node',
      transform,
      moduleFileExtensions: ['ts', 'js', 'json'],
      testMatch: ['<rootDir>/test/**/*.e2e-spec.ts'],
      setupFiles: ['<rootDir>/test/setup-env.ts'],
    },
  ],
};
