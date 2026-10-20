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
  transformIgnorePatterns: ['packages/contracts/dist'],
  moduleNameMapper: {
    '^@nestjs/common$': '<rootDir>/__mocks__/@nestjs/common.ts',
    '^@nestjs/core$': '<rootDir>/__mocks__/@nestjs/core.ts',
    '^@nestjs/microservices$': '<rootDir>/__mocks__/@nestjs/microservices.ts',
    '^@nestjs/schedule$': '<rootDir>/__mocks__/@nestjs/schedule.ts',
  },
  testEnvironment: 'node',
};
