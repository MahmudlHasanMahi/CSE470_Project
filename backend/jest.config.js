/** @type {import('jest').Config} */
const config = {
  moduleFileExtensions: ['js', 'json'],
  rootDir: 'src',
  testRegex: '.spec.js$',
  coverageDirectory: '../coverage',
  // @nestjs/* v12 packages ship as ES modules. .babelrc only applies to our own
  // files, so give babel-jest an explicit config and let it compile @nestjs too.
  transform: {
    '\\.js$': [
      'babel-jest',
      {
        babelrc: false,
        configFile: false,
        presets: [['@babel/preset-env', { targets: { node: 'current' } }]],
        plugins: [
          ['@babel/plugin-proposal-decorators', { version: 'legacy' }],
          require('node:path').join(__dirname, 'test/babel-import-meta.cjs'),
        ],
      },
    ],
  },
  transformIgnorePatterns: ['/node_modules/(?!@nestjs/)'],
};

module.exports = config;
