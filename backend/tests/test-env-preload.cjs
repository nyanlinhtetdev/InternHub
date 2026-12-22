// Test-only preload: prevent accidental loading of real .env files during tests.
// Tests must provide explicit environment variables (e.g. TEST_DATABASE_URL).
const Module = require('module');
const orig = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === 'dotenv' || id === 'dotenv/config') {
    return { config: () => ({ parsed: {} }), parse: () => ({}) };
  }
  return orig.apply(this, arguments);
};
