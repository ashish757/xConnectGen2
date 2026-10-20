module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': [
      'ts-jest',
      {
        tsconfig: {
          allowJs: true,
          types: ['jest', 'node'],
        },
      },
    ],
  },
  transformIgnorePatterns: [
    'node_modules/(?!(@nestjs|jose)/)',
    'packages/contracts/dist',
    'packages/common/dist',
  ],
  moduleNameMapper: {
    '^@nestjs/microservices$': '<rootDir>/__mocks__/@nestjs/microservices.ts',
    '.*/load-package\\.util\\.js$': '<rootDir>/__mocks__/load-package.util.js',
  },
  testEnvironment: 'node',
};
