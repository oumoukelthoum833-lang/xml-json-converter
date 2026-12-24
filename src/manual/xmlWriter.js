'use strict';

/**
 * Manual approach, part 2: writes a JavaScript object as an indented XML
 * document, without any library. It follows the conventions of common.js.
 */

const { ATTR, TEXT, wrapRoot, checkModelForXml } = require('../common');

function escapeText(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttribute(text) {
  return escapeText(text).replace(/"/g, '&quot;');
}

function writeXml(model, { indent = 2 } = {}) {
  const root = wrapRoot(model);
  checkModelForXml(root);

  const lines = [];
  const unit = ' '.repeat(indent);

  function writeElement(name, value, depth) {
    const pad = unit.repeat(depth);

    if (Array.isArray(value)) {
      for (const item of value) {
        writeElement(name, item, depth);
      }
      return;
    }

    if (value === null || value === undefined) {
      lines.push(`${pad}<${name}/>`);
      return;
    }

    if (typeof value !== 'object') {
      const text = String(value);
      lines.push(text === '' ? `${pad}<${name}/>` : `${pad}<${name}>${escapeText(text)}</${name}>`);
      return;
    }

    let attributes = '';
    let text = '';
    const children = [];
    for (const [key, child] of Object.entries(value)) {
      if (key === TEXT) {
        text = child === null || child === undefined ? '' : String(child);
      } else if (key.startsWith(ATTR)) {
        attributes += ` ${key.slice(1)}="${escapeAttribute(String(child))}"`;
      } else {
        children.push([key, child]);
      }
    }

    const open = `${pad}<${name}${attributes}`;
    if (children.length === 0) {
      lines.push(text === '' ? `${open}/>` : `${open}>${escapeText(text)}</${name}>`);
      return;
    }

    lines.push(`${open}>`);
    if (text !== '') {
      lines.push(`${pad}${unit}${escapeText(text)}`);
    }
    for (const [key, child] of children) {
      writeElement(key, child, depth + 1);
    }
    lines.push(`${pad}</${name}>`);
  }

  const [rootName] = Object.keys(root);
  writeElement(rootName, root[rootName], 0);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${lines.join('\n')}\n`;
}

module.exports = { writeXml };
