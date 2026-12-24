'use strict';

/**
 * YAML support (bonus), with the js-yaml package.
 * The CORE schema keeps dates as plain text, so every YAML value can become JSON.
 */

const yaml = require('js-yaml');
const { ConversionError } = require('../common');

function parseYaml(text) {
  try {
    const value = yaml.load(text, { schema: yaml.CORE_SCHEMA });
    return value === undefined ? null : value;
  } catch (error) {
    const where = error.mark ? ` at line ${error.mark.line + 1}, column ${error.mark.column + 1}` : '';
    throw new ConversionError(`YAML error${where}: ${error.reason || error.message}`);
  }
}

function writeYaml(model) {
  return yaml.dump(model, { indent: 2, lineWidth: -1, noRefs: true });
}

module.exports = { parseYaml, writeYaml };
