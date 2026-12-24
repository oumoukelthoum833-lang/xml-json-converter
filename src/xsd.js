'use strict';

/**
 * XSD support:
 *   - validateXml(xml, xsd): checks an XML document against an XSD schema
 *   - generateXsd(xml): builds a first XSD schema from an XML document
 *
 * Validation uses xmllint-wasm (the real libxml2 validator, compiled to WebAssembly).
 * Generation is our own code: it reads the XML with the manual parser, then looks at
 * every element to decide its type, how many times it can appear, and which attributes
 * are required.
 */

const { validateXML } = require('xmllint-wasm');
const { ATTR, TEXT, ConversionError, isPlainObject } = require('./common');
const { parseXml } = require('./manual/xmlParser');

async function validateXml(xml, xsd) {
  if (typeof xml !== 'string' || xml.trim() === '') {
    throw new ConversionError('The XML document is empty.');
  }
  if (typeof xsd !== 'string' || xsd.trim() === '') {
    throw new ConversionError('The XSD schema is empty.');
  }
  // Report a plain syntax error clearly, before asking the validator.
  parseXml(xml);

  let result;
  try {
    result = await validateXML({
      xml: [{ fileName: 'document.xml', contents: xml }],
      schema: [{ fileName: 'schema.xsd', contents: xsd }],
    });
  } catch (error) {
    throw new ConversionError(`XSD error: ${String(error.message || error).split('\n')[0]}`);
  }
  if (result.valid) {
    return { valid: true, errors: [] };
  }
  const errors = result.errors.map((e) => {
    const line = e.loc && e.loc.lineNumber ? `line ${e.loc.lineNumber}: ` : '';
    return line + String(e.message).replace(/^.*?: (?:Element|Schemas validity error|Schemas parser error)\s*:?\s*/, '').trim();
  });
  return { valid: false, errors };
}

// ---------------------------------------------------------------------------
// XSD generation
// ---------------------------------------------------------------------------

function newShape() {
  return { count: 0, attrs: new Map(), children: new Map(), texts: [], hasText: false };
}

function typeOfValues(values) {
  const nonEmpty = values.filter((v) => v !== '');
  if (nonEmpty.length === 0) return 'xsd:string';
  if (nonEmpty.every((v) => /^-?\d+$/.test(v))) return 'xsd:integer';
  if (nonEmpty.every((v) => /^-?\d+(\.\d+)?$/.test(v))) return 'xsd:decimal';
  if (nonEmpty.every((v) => v === 'true' || v === 'false')) return 'xsd:boolean';
  return 'xsd:string';
}

function addInstance(shape, value) {
  shape.count++;
  if (!isPlainObject(value)) {
    shape.texts.push(value === null || value === undefined ? '' : String(value));
    shape.hasText = true;
    return;
  }
  const seen = new Map();
  let ownText = null;
  for (const [key, child] of Object.entries(value)) {
    if (key === TEXT) {
      ownText = String(child);
    } else if (key.startsWith(ATTR)) {
      const name = key.slice(1);
      if (!shape.attrs.has(name)) shape.attrs.set(name, { values: [], present: 0 });
      const attr = shape.attrs.get(name);
      attr.values.push(String(child));
      attr.present++;
    } else {
      const list = Array.isArray(child) ? child : [child];
      seen.set(key, list.length);
      if (!shape.children.has(key)) {
        shape.children.set(key, { shape: newShape(), present: 0, max: 0 });
      }
      const entry = shape.children.get(key);
      entry.present++;
      entry.max = Math.max(entry.max, list.length);
      list.forEach((item) => addInstance(entry.shape, item));
    }
  }
  if (ownText !== null) {
    shape.texts.push(ownText);
    shape.hasText = true;
  }
}

function render(name, shape, indent, occurs = '') {
  const pad = '  '.repeat(indent);
  const hasAttrs = shape.attrs.size > 0;
  const hasChildren = shape.children.size > 0;

  if (!hasAttrs && !hasChildren) {
    const type = shape.hasText ? typeOfValues(shape.texts) : 'xsd:string';
    return `${pad}<xsd:element name="${name}" type="${type}"${occurs}/>\n`;
  }

  let out = `${pad}<xsd:element name="${name}"${occurs}>\n${pad}  <xsd:complexType>\n`;
  const attributesXml = [...shape.attrs.entries()]
    .map(([attrName, attr]) => {
      const use = attr.present === shape.count ? 'required' : 'optional';
      return `<xsd:attribute name="${attrName}" type="${typeOfValues(attr.values)}" use="${use}"/>`;
    });

  if (!hasChildren) {
    out += `${pad}    <xsd:simpleContent>\n${pad}      <xsd:extension base="${typeOfValues(shape.texts)}">\n`;
    attributesXml.forEach((a) => { out += `${pad}        ${a}\n`; });
    out += `${pad}      </xsd:extension>\n${pad}    </xsd:simpleContent>\n`;
  } else {
    out += `${pad}    <xsd:sequence>\n`;
    for (const [childName, entry] of shape.children) {
      const min = entry.present === shape.count ? 1 : 0;
      const max = entry.max > 1 ? 'unbounded' : 1;
      let attrsText = '';
      if (min !== 1) attrsText += ` minOccurs="${min}"`;
      if (max !== 1) attrsText += ` maxOccurs="${max}"`;
      out += render(childName, entry.shape, indent + 3, attrsText);
    }
    out += `${pad}    </xsd:sequence>\n`;
    attributesXml.forEach((a) => { out += `${pad}    ${a}\n`; });
  }
  out += `${pad}  </xsd:complexType>\n${pad}</xsd:element>\n`;
  return out;
}

function generateXsd(xml) {
  const model = parseXml(xml);
  const [rootName] = Object.keys(model);
  const shape = newShape();
  addInstance(shape, model[rootName]);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<xsd:schema xmlns:xsd="http://www.w3.org/2001/XMLSchema" elementFormDefault="qualified">\n${render(rootName, shape, 1)}</xsd:schema>\n`;
}

module.exports = { validateXml, generateXsd };
