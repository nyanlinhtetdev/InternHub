// Test-only preload: prevent accidental loading of real .env files during tests.
// Tests must provide explicit environment variables (e.g. TEST_DATABASE_URL).
const Module = require('module');
const fs = require('node:fs');
const path = require('node:path');

// Prisma 6 embeds dotenv in its generated runtime. It reads the schema's
// .env synchronously during import and client construction, bypassing require().
// Supply an empty file in test processes only, before any filesystem access.
const readFileSync = fs.readFileSync;
fs.readFileSync = function (file, options) {
  if (typeof file === 'string' && path.basename(file) === '.env') {
    return (typeof options === 'string' || options?.encoding) ? '' : Buffer.alloc(0);
  }
  return readFileSync.apply(this, arguments);
};

const orig = Module.prototype.require;
Module.prototype.require = function (id) {
  if (id === 'dotenv' || id === 'dotenv/config') {
    return { config: () => ({ parsed: {} }), parse: () => ({}) };
  }
  return orig.apply(this, arguments);
};
