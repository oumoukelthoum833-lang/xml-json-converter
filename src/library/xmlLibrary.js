'use strict';

/**
 * Library approach for XML: the fast-xml-parser package, configured so that it
 * follows exactly the same conventions as the manual approach (see common.js).
 */

const { XMLParser, XMLBuilder, XMLValidator } = require('fast-xml-parser');
const { ConversionError, wrapRoot, checkModelForXml } = require('../common');

const SHARED_OPTIONS = {
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
};

function parseXml(text) {
  const verdict = XMLValidator.validate(text);
  if (verdict !== true) {
    const { msg, line, col } = verdict.err;
    throw new ConversionError(`XML error at line ${line}, column ${col}: ${msg}`, { line, col });
  }
  const parser = new XMLParser({
    ...SHARED_OPTIONS,
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    ignoreDeclaration: true,
    ignorePiTags: true,
  });
  return parser.parse(text);
}

function writeXml(model) {
  const root = wrapRoot(model);
  checkModelForXml(root);
  const builder = new XMLBuilder({
    ...SHARED_OPTIONS,
    format: true,
    indentBy: '  ',
    suppressEmptyNode: true,
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n${builder.build(root).trimEnd()}\n`;
}

module.exports = { parseXml, writeXml };
