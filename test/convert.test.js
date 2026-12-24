'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { convert } = require('../src/convert');

const sample = (name) => fs.readFileSync(path.join(__dirname, '..', 'samples', name), 'utf8');
const toJson = (xml, approach, extra = {}) => JSON.parse(convert({ from: 'xml', to: 'json', content: xml, approach, ...extra }).output);

for (const approach of ['manual', 'library']) {
  test(`[${approach}] XML to JSON: attributes, text, arrays`, () => {
    const xml = '<a x="1"><b>t</b><b>u</b><c y="2">z</c><d/></a>';
    assert.deepEqual(toJson(xml, approach), {
      a: { '@x': '1', b: ['t', 'u'], c: { '@y': '2', '#text': 'z' }, d: '' },
    });
  });

  test(`[${approach}] JSON to XML and back gives the same data`, () => {
    const data = JSON.parse(sample('library.json'));
    const xml = convert({ from: 'json', to: 'xml', content: JSON.stringify(data), approach }).output;
    assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
    assert.deepEqual(toJson(xml, approach), data);
  });

  test(`[${approach}] special characters are escaped and restored`, () => {
    const data = { note: { '@by': 'A "quoted" <name>', '#text': 'a < b & c > d' } };
    const xml = convert({ from: 'json', to: 'xml', content: JSON.stringify(data), approach }).output;
    assert.deepEqual(toJson(xml, approach), data);
  });

  test(`[${approach}] type detection is optional`, () => {
    const xml = '<r><n>12</n><f>3.5</f><b>true</b><s>007</s></r>';
    assert.deepEqual(toJson(xml, approach).r, { n: '12', f: '3.5', b: 'true', s: '007' });
    assert.deepEqual(toJson(xml, approach, { inferTypes: true }).r, { n: 12, f: 3.5, b: true, s: '007' });
  });

  test(`[${approach}] several top-level keys are wrapped in <root>`, () => {
    const xml = convert({ from: 'json', to: 'xml', content: '{"a":1,"b":2}', approach }).output;
    assert.deepEqual(toJson(xml, approach), { root: { a: '1', b: '2' } });
  });

  test(`[${approach}] invalid XML is rejected`, () => {
    for (const bad of ['<a><b></a>', '<a>', 'hello', '<a></a><b></b>']) {
      assert.throws(() => convert({ from: 'xml', to: 'json', content: bad, approach }), /XML error/, bad);
    }
  });

  test(`[${approach}] invalid names are rejected when writing XML`, () => {
    assert.throws(() => convert({ from: 'json', to: 'xml', content: '{"a":{"bad name":1}}', approach }), /not a valid XML element name/);
  });
}

test('manual and library parsers agree on the sample files', () => {
  const xml = sample('bottles.xml');
  assert.deepEqual(toJson(xml, 'manual'), toJson(xml, 'library'));
});

test('manual and library writers give the same XML text', () => {
  const content = sample('library.json');
  const a = convert({ from: 'json', to: 'xml', content, approach: 'manual' }).output;
  const b = convert({ from: 'json', to: 'xml', content, approach: 'library' }).output;
  assert.equal(a, b);
});

test('manual parser handles prolog, comments, CDATA, entities and self-closing tags', () => {
  const xml = `<?xml version="1.0"?>
<!-- comment -->
<root a='1'>
  <![CDATA[<raw> & text]]>
  <e>&lt;&amp;&#65;&#x42;</e>
  <empty/>
</root>`;
  assert.deepEqual(toJson(xml, 'manual'), {
    root: { '@a': '1', '#text': '<raw> & text', e: '<&AB', empty: '' },
  });
});

test('manual parser reports the line number of an error', () => {
  assert.throws(
    () => convert({ from: 'xml', to: 'json', content: '<a>\n  <b>\n  </c>\n</a>', approach: 'manual' }),
    /line 3.*expected <\/b> but found <\/c>/,
  );
});

test('YAML to JSON and JSON to YAML', () => {
  const json = JSON.parse(convert({ from: 'yaml', to: 'json', content: sample('config.yaml') }).output);
  assert.equal(json.server.port, 8080);
  assert.deepEqual(json.users[0].roles, ['admin', 'editor']);
  const yaml = convert({ from: 'json', to: 'yaml', content: JSON.stringify(json) }).output;
  const again = JSON.parse(convert({ from: 'yaml', to: 'json', content: yaml }).output);
  assert.deepEqual(again, json);
});

test('XML to YAML and YAML to XML', () => {
  const yaml = convert({ from: 'xml', to: 'yaml', content: '<a x="1"><b>t</b><b>u</b></a>', approach: 'manual' }).output;
  assert.match(yaml, /'@x': '1'/);
  const xml = convert({ from: 'yaml', to: 'xml', content: yaml, approach: 'manual' }).output;
  assert.deepEqual(toJson(xml, 'manual'), { a: { '@x': '1', b: ['t', 'u'] } });
});

test('clear errors for bad JSON, bad YAML, bad options and empty input', () => {
  assert.throws(() => convert({ from: 'json', to: 'xml', content: '{bad' }), /JSON error/);
  assert.throws(() => convert({ from: 'yaml', to: 'json', content: 'a: [1, 2' }), /YAML error/);
  assert.throws(() => convert({ from: 'csv', to: 'json', content: 'x' }), /Unknown source format/);
  assert.throws(() => convert({ from: 'json', to: 'xml', content: '  ' }), /empty/);
  assert.throws(() => convert({ from: 'json', to: 'xml', content: '{}', approach: 'magic' }), /Unknown approach/);
});

test('a "__proto__" key does not pollute objects', () => {
  const data = toJson('<r><__proto__>x</__proto__></r>', 'manual');
  assert.equal(({}).x, undefined);
  assert.equal(Object.keys(data.r).length, 1);
});

const { validateXml, generateXsd } = require('../src/xsd');

test('XSD: a schema generated from a document validates that document', async () => {
  const xml = sample('bottles.xml');
  const result = await validateXml(xml, generateXsd(xml));
  assert.deepEqual(result, { valid: true, errors: [] });
});

test('XSD: the shipped example schema accepts the sample and rejects wrong data', async () => {
  const xml = sample('bottles.xml');
  const xsd = sample('bottles.xsd');
  assert.equal((await validateXml(xml, xsd)).valid, true);
  const bad = await validateXml(xml.replace('>150<', '>abc<'), xsd);
  assert.equal(bad.valid, false);
  assert.match(bad.errors[0], /contenance/);
});

test('XSD: generator finds optional elements, arrays and numeric types', () => {
  const xsd = generateXsd('<r><i><n>1</n></i><i><n>2</n><o>x</o></i></r>');
  assert.match(xsd, /name="i" maxOccurs="unbounded"/);
  assert.match(xsd, /name="o" type="xsd:string" minOccurs="0"/);
  assert.match(xsd, /name="n" type="xsd:integer"/);
});

test('XSD: an invalid schema or invalid XML gives a clear error', async () => {
  await assert.rejects(validateXml('<a/>', 'not a schema'), /XSD error/);
  await assert.rejects(validateXml('<a><b></a>', sample('bottles.xsd')), /XML error/);
});

test('XSD: hand-written schema with named types, enumerations and simpleContent (course example ETML)', async () => {
  const xml = sample('etml.xml');
  const xsd = sample('etml.xsd');
  assert.equal((await validateXml(xml, xsd)).valid, true);
  const bad = await validateXml(xml.replace('type="course"', 'type="golf"'), xsd);
  assert.equal(bad.valid, false);
});
