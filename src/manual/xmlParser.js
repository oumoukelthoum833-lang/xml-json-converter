'use strict';

/**
 * Manual approach, part 1: an XML parser written from scratch (no library).
 *
 * It reads the text character by character and builds a small tree
 * ({ name, attrs, children, text }), then converts that tree to a JavaScript
 * object using the conventions of common.js.
 *
 * Supported: declaration, comments, processing instructions, DOCTYPE (skipped),
 * attributes, self-closing tags, CDATA, the 5 predefined entities and
 * numeric character references.
 */

const { ATTR, TEXT, ConversionError, setProp } = require('../common');

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function locate(src, index) {
  let line = 1;
  let col = 1;
  for (let k = 0; k < index && k < src.length; k++) {
    if (src[k] === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
  }
  return { line, col };
}

function parseXml(input) {
  const src = String(input).replace(/^\uFEFF/, '');
  let i = 0;

  const fail = (message, at = i) => {
    const { line, col } = locate(src, at);
    throw new ConversionError(`XML error at line ${line}, column ${col}: ${message}`, { line, col });
  };

  const eof = () => i >= src.length;
  const isWs = (ch) => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r';
  const skipWs = () => {
    while (!eof() && isWs(src[i])) i++;
  };

  function readName() {
    const start = i;
    while (!eof() && /[^\s/>=<"'&]/.test(src[i])) i++;
    return src.slice(start, i);
  }

  function skipUntil(marker, what, startAt) {
    const end = src.indexOf(marker, i);
    if (end === -1) fail(`${what} is never closed (missing "${marker}")`, startAt);
    i = end + marker.length;
  }

  function skipDoctype() {
    const startAt = i;
    i += '<!DOCTYPE'.length;
    let depth = 0;
    while (!eof()) {
      const ch = src[i];
      if (ch === '[') depth++;
      else if (ch === ']') depth--;
      else if (ch === '>' && depth <= 0) {
        i++;
        return;
      }
      i++;
    }
    fail('DOCTYPE is never closed', startAt);
  }

  /** Skips whitespace, comments, processing instructions and DOCTYPE. */
  function skipMisc() {
    for (;;) {
      skipWs();
      if (src.startsWith('<?', i)) {
        const startAt = i;
        i += 2;
        skipUntil('?>', 'Processing instruction', startAt);
      } else if (src.startsWith('<!--', i)) {
        const startAt = i;
        i += 4;
        skipUntil('-->', 'Comment', startAt);
      } else if (src.startsWith('<!DOCTYPE', i)) {
        skipDoctype();
      } else {
        return;
      }
    }
  }

  function decode(raw, at) {
    if (!raw.includes('&')) return raw;
    return raw.replace(/&[^;&<\s]{0,12};|&/g, (match, offset) => {
      if (match === '&') {
        fail('Unescaped "&" (write &amp; instead)', at + offset);
      }
      const body = match.slice(1, -1);
      if (Object.prototype.hasOwnProperty.call(ENTITIES, body)) return ENTITIES[body];
      let code = NaN;
      if (/^#x[0-9a-fA-F]+$/.test(body)) code = parseInt(body.slice(2), 16);
      else if (/^#\d+$/.test(body)) code = parseInt(body.slice(1), 10);
      if (Number.isNaN(code) || code > 0x10ffff) {
        fail(`Unknown entity ${match}`, at + offset);
      }
      return String.fromCodePoint(code);
    });
  }

  function parseElement() {
    const startAt = i;
    i++; // "<"
    const name = readName();
    if (!name) fail('Invalid element name after "<"', startAt);

    const attrs = {};
    let selfClosing = false;
    for (;;) {
      skipWs();
      if (eof()) fail(`The start tag <${name}> is never closed`, startAt);
      if (src[i] === '/' && src[i + 1] === '>') {
        i += 2;
        selfClosing = true;
        break;
      }
      if (src[i] === '>') {
        i++;
        break;
      }
      const attrAt = i;
      const attrName = readName();
      if (!attrName) fail(`Invalid attribute syntax in <${name}>`);
      skipWs();
      if (src[i] !== '=') fail(`The attribute "${attrName}" in <${name}> needs a value (name="value")`);
      i++;
      skipWs();
      const quote = src[i];
      if (quote !== '"' && quote !== "'") fail(`The value of "${attrName}" must be in quotes`);
      const end = src.indexOf(quote, i + 1);
      if (end === -1) fail(`The value of "${attrName}" is never closed`, i);
      const raw = src.slice(i + 1, end);
      if (raw.includes('<')) fail(`The value of "${attrName}" cannot contain "<"`, i);
      if (Object.prototype.hasOwnProperty.call(attrs, attrName)) {
        fail(`Duplicate attribute "${attrName}" in <${name}>`, attrAt);
      }
      attrs[attrName] = decode(raw, i + 1);
      i = end + 1;
    }

    const children = [];
    const textParts = [];

    if (!selfClosing) {
      for (;;) {
        if (eof()) fail(`Missing closing tag </${name}>`, startAt);
        if (src.startsWith('</', i)) {
          const closeAt = i;
          i += 2;
          const closeName = readName();
          skipWs();
          if (src[i] !== '>') fail(`The closing tag </${closeName} is never closed`, closeAt);
          i++;
          if (closeName !== name) {
            fail(`Mismatched closing tag: expected </${name}> but found </${closeName}>`, closeAt);
          }
          break;
        } else if (src.startsWith('<!--', i)) {
          const at = i;
          i += 4;
          skipUntil('-->', 'Comment', at);
        } else if (src.startsWith('<![CDATA[', i)) {
          const at = i;
          i += 9;
          const end = src.indexOf(']]>', i);
          if (end === -1) fail('CDATA section is never closed (missing "]]>")', at);
          textParts.push(src.slice(i, end));
          i = end + 3;
        } else if (src.startsWith('<?', i)) {
          const at = i;
          i += 2;
          skipUntil('?>', 'Processing instruction', at);
        } else if (src[i] === '<') {
          children.push(parseElement());
        } else {
          let next = src.indexOf('<', i);
          if (next === -1) next = src.length;
          textParts.push(decode(src.slice(i, next), i));
          i = next;
        }
      }
    }

    return { name, attrs, children, text: textParts.join('').trim() };
  }

  function toValue(element) {
    const attrNames = Object.keys(element.attrs);
    if (attrNames.length === 0 && element.children.length === 0) {
      return element.text;
    }
    const obj = {};
    for (const name of attrNames) {
      setProp(obj, ATTR + name, element.attrs[name]);
    }
    if (element.text !== '') {
      setProp(obj, TEXT, element.text);
    }
    for (const child of element.children) {
      const value = toValue(child);
      if (Object.prototype.hasOwnProperty.call(obj, child.name)) {
        if (!Array.isArray(obj[child.name])) {
          setProp(obj, child.name, [obj[child.name]]);
        }
        obj[child.name].push(value);
      } else {
        setProp(obj, child.name, value);
      }
    }
    return obj;
  }

  // --- the document itself: prolog, one root element, then only comments ---
  skipMisc();
  if (eof()) fail('The document is empty: no root element found', 0);
  if (src[i] !== '<') fail('Text found outside of the root element');
  const root = parseElement();
  skipMisc();
  if (!eof()) {
    fail('Unexpected content after the root element (an XML document has only one root)');
  }
  const result = {};
  setProp(result, root.name, toValue(root));
  return result;
}

module.exports = { parseXml };
