'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/server');

let server;
let base;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

const post = (body) => fetch(`${base}/api/convert`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('POST /api/convert converts XML to JSON', async () => {
  const res = await post({ from: 'xml', to: 'json', approach: 'manual', content: '<a id="1">hi</a>' });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.deepEqual(JSON.parse(data.output), { a: { '@id': '1', '#text': 'hi' } });
  assert.equal(data.approach, 'manual');
});

test('POST /api/convert returns 400 with a message for bad input', async () => {
  const res = await post({ from: 'xml', to: 'json', content: '<a><b></a>' });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /XML error/);
});

test('POST /api/convert returns 400 for a malformed request body', async () => {
  const res = await post('{not json');
  assert.equal(res.status, 400);
});

test('GET /api/health and the web page work', async () => {
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Converter/);
});

test('POST /api/xsd then /api/validate', async () => {
  const xml = '<a id="1"><b>5</b></a>';
  const made = await (await fetch(`${base}/api/xsd`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ xml }) })).json();
  assert.match(made.xsd, /xsd:schema/);
  const ask = (doc) => fetch(`${base}/api/validate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ xml: doc, xsd: made.xsd }) }).then((r) => r.json());
  assert.equal((await ask(xml)).valid, true);
  assert.equal((await ask('<a id="1"><b>text</b></a>')).valid, false);
});
