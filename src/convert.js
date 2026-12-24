'use strict';

/**
 * The heart of the application: convert(JSON | XML | YAML) to (JSON | XML | YAML).
 *
 * Every conversion goes through the same neutral JavaScript object:
 *
 *     input text  --parse-->  JS object  --write-->  output text
 *
 * so any format can be converted to any other, and the XML side can be handled
 * either by the manual code (src/manual) or by a library (src/library).
 */

const { ConversionError, inferTypes } = require('./common');
const manualParser = require('./manual/xmlParser');
const manualWriter = require('./manual/xmlWriter');
const libraryXml = require('./library/xmlLibrary');
const { parseYaml, writeYaml } = require('./library/yaml');

const FORMATS = ['json', 'xml', 'yaml'];
const APPROACHES = ['manual', 'library'];

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new ConversionError(`JSON error: ${error.message}`);
  }
}

function convert({ from, to, content, approach = 'library', inferTypes: infer = false }) {
  if (!FORMATS.includes(from)) {
    throw new ConversionError(`Unknown source format "${from}". Use one of: ${FORMATS.join(', ')}.`);
  }
  if (!FORMATS.includes(to)) {
    throw new ConversionError(`Unknown target format "${to}". Use one of: ${FORMATS.join(', ')}.`);
  }
  if (!APPROACHES.includes(approach)) {
    throw new ConversionError(`Unknown approach "${approach}". Use "manual" or "library".`);
  }
  if (typeof content !== 'string' || content.trim() === '') {
    throw new ConversionError('The input is empty.');
  }

  const xml = approach === 'manual' ? { parse: manualParser.parseXml, write: manualWriter.writeXml }
    : { parse: libraryXml.parseXml, write: libraryXml.writeXml };

  // 1. text -> JavaScript object
  let model;
  if (from === 'json') model = parseJson(content);
  else if (from === 'xml') model = xml.parse(content);
  else model = parseYaml(content);

  if (from === 'xml' && infer) {
    model = inferTypes(model);
  }

  // 2. JavaScript object -> text
  let output;
  if (to === 'json') output = `${JSON.stringify(model, null, 2)}\n`;
  else if (to === 'xml') output = xml.write(model);
  else output = writeYaml(model);

  const usesXml = from === 'xml' || to === 'xml';
  return { output, from, to, approach: usesXml ? approach : null };
}

module.exports = { convert, FORMATS, APPROACHES, ConversionError };
