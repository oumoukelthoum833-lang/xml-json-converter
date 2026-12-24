'use strict';

/**
 * Conventions shared by both XML approaches (manual and library), so that the
 * JSON produced from an XML document is the same whichever one is used:
 *
 *   <book id="7">          {  "book": {
 *     <title>Dune</title>        "@id": "7",
 *     <tag>a</tag>               "title": "Dune",
 *     <tag>b</tag>               "tag": ["a", "b"]
 *   </book>                 } }
 *
 *  - an attribute becomes a key starting with "@"
 *  - the text of an element that also has attributes or children becomes "#text"
 *  - sibling elements with the same name become an array
 */

const ATTR = '@';
const TEXT = '#text';

class ConversionError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'ConversionError';
    Object.assign(this, details);
  }
}

const NAME_RE = /^[\p{L}_:][\p{L}\p{N}_.:\-\u00B7]*$/u;

function isValidName(name) {
  return typeof name === 'string' && NAME_RE.test(name);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Set a property without ever touching the prototype (even for a key like "__proto__"). */
function setProp(obj, key, value) {
  Object.defineProperty(obj, key, { value, enumerable: true, writable: true, configurable: true });
}

/**
 * An XML document has exactly one root element. If the JSON does not already
 * have the shape { "root": ... }, it is wrapped in a <root> element.
 */
function wrapRoot(model, rootName = 'root') {
  if (isPlainObject(model)) {
    const keys = Object.keys(model);
    if (keys.length === 1 && keys[0] !== TEXT && !keys[0].startsWith(ATTR) && !Array.isArray(model[keys[0]])) {
      return model;
    }
    return { [rootName]: model };
  }
  if (Array.isArray(model)) {
    return { [rootName]: { item: model } };
  }
  return { [rootName]: model };
}

function describePath(path) {
  return path || '(root)';
}

/** Checks that a JSON value can be written as XML, with a clear message when it cannot. */
function checkModelForXml(value, path = '') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      if (Array.isArray(item)) {
        throw new ConversionError(`Nested arrays cannot be written as XML (at ${describePath(path)}[${index}]).`);
      }
      checkModelForXml(item, `${path}[${index}]`);
    });
    return;
  }
  if (!isPlainObject(value)) {
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    const here = path ? `${path}.${key}` : key;
    if (key === TEXT) {
      if (child !== null && typeof child === 'object') {
        throw new ConversionError(`"#text" must be a simple value (at ${here}).`);
      }
    } else if (key.startsWith(ATTR)) {
      if (!isValidName(key.slice(1))) {
        throw new ConversionError(`"${key.slice(1)}" is not a valid XML attribute name (at ${here}).`);
      }
      if (child === null || typeof child === 'object') {
        throw new ConversionError(`The attribute "${key}" must be a string, a number or a boolean (at ${here}).`);
      }
    } else {
      if (!isValidName(key)) {
        throw new ConversionError(`"${key}" is not a valid XML element name (at ${here}). Names must start with a letter, "_" or ":" and contain no spaces.`);
      }
      checkModelForXml(child, here);
    }
  }
}

/** Turns "12", "3.5" and "true" into numbers and booleans (optional step after XML parsing). */
function inferTypes(value) {
  if (Array.isArray(value)) {
    return value.map(inferTypes);
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      setProp(out, key, inferTypes(child));
    }
    return out;
  }
  if (typeof value === 'string') {
    if (value === 'true') return true;
    if (value === 'false') return false;
    if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(value)) {
      const number = Number(value);
      if (Number.isSafeInteger(number) || value.includes('.')) {
        return number;
      }
    }
  }
  return value;
}

module.exports = {
  ATTR,
  TEXT,
  ConversionError,
  isValidName,
  isPlainObject,
  setProp,
  wrapRoot,
  checkModelForXml,
  inferTypes,
};
