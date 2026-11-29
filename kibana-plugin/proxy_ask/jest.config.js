// Run through the Kibana checkout: `node scripts/jest --config plugins/proxy_ask/jest.config.js`.
module.exports = {
  preset: '@kbn/test',
  rootDir: '../..',
  roots: ['<rootDir>/plugins/proxy_ask'],
};
