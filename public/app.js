'use strict';

const $ = (id) => document.getElementById(id);

const els = {
  from: $('from'),
  to: $('to'),
  swap: $('swap'),
  input: $('input'),
  output: $('output'),
  convert: $('convert'),
  clear: $('clear'),
  copy: $('copy'),
  download: $('download'),
  open: $('open'),
  file: $('file'),
  fileName: $('file-name'),
  samples: $('samples'),
  infer: $('infer'),
  inferLabel: $('infer-label'),
  approachGroup: $('approach-group'),
  status: $('status'),
  inputTitle: $('input-title'),
  outputTitle: $('output-title'),
};

const LABELS = { json: 'JSON', xml: 'XML', yaml: 'YAML' };
const MIME = { json: 'application/json', xml: 'application/xml', yaml: 'application/yaml' };

const SAMPLES = [
  { label: 'Water bottles (XML)', file: 'bottles.xml', format: 'xml' },
  { label: 'Library (JSON)', file: 'library.json', format: 'json' },
  { label: 'Server config (YAML)', file: 'config.yaml', format: 'yaml' },
];

let lastOutputFormat = 'json';

function approach() {
  return document.querySelector('input[name="approach"]:checked').value;
}

function setStatus(message, kind = '') {
  els.status.textContent = message;
  els.status.className = `status ${kind}`.trim();
}

function refreshLabels() {
  els.inputTitle.textContent = `Input (${LABELS[els.from.value]})`;
  els.outputTitle.textContent = `Output (${LABELS[els.to.value]})`;
  const usesXml = els.from.value === 'xml' || els.to.value === 'xml';
  els.approachGroup.classList.toggle('disabled', !usesXml);
  els.approachGroup.querySelectorAll('input').forEach((radio) => { radio.disabled = !usesXml; });
  const fromXml = els.from.value === 'xml';
  els.inferLabel.classList.toggle('disabled', !fromXml);
  els.infer.disabled = !fromXml;
}

/** Guess the format of a text from its first characters. */
function sniff(text) {
  const t = text.trim();
  if (t.startsWith('<')) return 'xml';
  if (t.startsWith('{') || t.startsWith('[')) return 'json';
  if (/^[\w"'-][^\n]*:(\s|$)/m.test(t) || t.startsWith('- ')) return 'yaml';
  return null;
}

async function runConversion() {
  const content = els.input.value;
  if (content.trim() === '') {
    setStatus('Type, paste or load some data first.', 'error');
    els.output.value = '';
    return;
  }
  els.convert.disabled = true;
  try {
    const response = await fetch('/api/convert', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: els.from.value,
        to: els.to.value,
        content,
        approach: approach(),
        inferTypes: els.infer.checked && !els.infer.disabled,
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      els.output.value = '';
      setStatus(data.error || 'The conversion failed.', 'error');
      return;
    }
    els.output.value = data.output;
    lastOutputFormat = data.to;
    const how = data.approach ? ` (${data.approach === 'manual' ? 'manual parser' : 'library'})` : '';
    setStatus(`Done: ${LABELS[data.from]} to ${LABELS[data.to]}${how}.`, 'ok');
  } catch (error) {
    setStatus('Cannot reach the server. Is "npm start" running?', 'error');
  } finally {
    els.convert.disabled = false;
  }
}

function loadText(text, format, name = '') {
  els.input.value = text;
  if (format) els.from.value = format;
  els.fileName.textContent = name;
  els.output.value = '';
  refreshLabels();
  setStatus('');
}

function readFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const extension = file.name.split('.').pop().toLowerCase();
    const byExtension = { json: 'json', xml: 'xml', yaml: 'yaml', yml: 'yaml' }[extension];
    const text = String(reader.result);
    loadText(text, byExtension || sniff(text), file.name);
    runConversion();
  };
  reader.readAsText(file);
}

// --- events -----------------------------------------------------------------

els.convert.addEventListener('click', runConversion);

els.input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    runConversion();
  }
});

els.input.addEventListener('paste', () => {
  // after the pasted text has landed in the box
  setTimeout(() => {
    const guess = sniff(els.input.value);
    if (guess && guess !== els.from.value) {
      els.from.value = guess;
      refreshLabels();
    }
  }, 0);
});

els.from.addEventListener('change', refreshLabels);
els.to.addEventListener('change', refreshLabels);

els.swap.addEventListener('click', () => {
  const previousFrom = els.from.value;
  els.from.value = els.to.value;
  els.to.value = previousFrom;
  if (els.output.value.trim() !== '') {
    els.input.value = els.output.value;
    els.output.value = '';
    els.fileName.textContent = '';
  }
  refreshLabels();
  setStatus('');
});

els.clear.addEventListener('click', () => {
  els.input.value = '';
  els.output.value = '';
  els.fileName.textContent = '';
  setStatus('');
  els.input.focus();
});

els.open.addEventListener('click', () => els.file.click());
els.file.addEventListener('change', () => {
  if (els.file.files[0]) readFile(els.file.files[0]);
  els.file.value = '';
});

els.copy.addEventListener('click', async () => {
  if (els.output.value === '') {
    setStatus('There is nothing to copy yet.', 'error');
    return;
  }
  try {
    await navigator.clipboard.writeText(els.output.value);
    setStatus('Copied to the clipboard.', 'ok');
  } catch (error) {
    els.output.select();
    document.execCommand('copy');
    setStatus('Copied to the clipboard.', 'ok');
  }
});

els.download.addEventListener('click', () => {
  if (els.output.value === '') {
    setStatus('There is nothing to download yet.', 'error');
    return;
  }
  const blob = new Blob([els.output.value], { type: `${MIME[lastOutputFormat]};charset=utf-8` });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `converted.${lastOutputFormat === 'yaml' ? 'yaml' : lastOutputFormat}`;
  link.click();
  URL.revokeObjectURL(link.href);
});

// drag and drop a file on the input box
const inputPane = els.input.closest('.pane');
['dragenter', 'dragover'].forEach((name) => els.input.addEventListener(name, (event) => {
  event.preventDefault();
  inputPane.classList.add('drag');
}));
['dragleave', 'drop'].forEach((name) => els.input.addEventListener(name, (event) => {
  event.preventDefault();
  inputPane.classList.remove('drag');
}));
els.input.addEventListener('drop', (event) => {
  const file = event.dataTransfer.files[0];
  if (file) readFile(file);
});

// examples
SAMPLES.forEach((sample, index) => {
  const option = document.createElement('option');
  option.value = String(index);
  option.textContent = sample.label;
  els.samples.appendChild(option);
});
els.samples.addEventListener('change', async () => {
  if (els.samples.value === '') return;
  const sample = SAMPLES[Number(els.samples.value)];
  els.samples.value = '';
  try {
    const response = await fetch(`/samples/${sample.file}`);
    const text = await response.text();
    loadText(text, sample.format, sample.file);
    if (sample.format === els.to.value) {
      els.to.value = sample.format === 'json' ? 'xml' : 'json';
      refreshLabels();
    }
    runConversion();
  } catch (error) {
    setStatus('Cannot load the example.', 'error');
  }
});

// --- XSD tools ---------------------------------------------------------------

const xsdBox = $('xsd');
const xsdStatus = $('xsd-status');

function setXsdStatus(message, kind = '') {
  xsdStatus.textContent = message;
  xsdStatus.className = `status ${kind}`.trim();
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { ok: response.ok, data: await response.json() };
}

function needXmlInput() {
  if (els.from.value !== 'xml') {
    setXsdStatus('Set "From" to XML and put an XML document in the input box first.', 'error');
    return false;
  }
  return true;
}

$('xsd-generate').addEventListener('click', async () => {
  if (!needXmlInput()) return;
  try {
    const { ok, data } = await postJson('/api/xsd', { xml: els.input.value });
    if (!ok) return setXsdStatus(data.error, 'error');
    xsdBox.value = data.xsd;
    setXsdStatus('XSD generated from the input XML. Review it: it is only a first draft inferred from one document.', 'ok');
  } catch (error) {
    setXsdStatus('Cannot reach the server. Is "npm start" running?', 'error');
  }
});

$('xsd-validate').addEventListener('click', async () => {
  if (!needXmlInput()) return;
  try {
    const { ok, data } = await postJson('/api/validate', { xml: els.input.value, xsd: xsdBox.value });
    if (!ok) return setXsdStatus(data.error, 'error');
    if (data.valid) setXsdStatus('Valid: the XML respects the XSD schema.', 'ok');
    else setXsdStatus(`Not valid (${data.errors.length} error${data.errors.length > 1 ? 's' : ''}):\n- ${data.errors.join('\n- ')}`, 'error');
  } catch (error) {
    setXsdStatus('Cannot reach the server. Is "npm start" running?', 'error');
  }
});

$('xsd-sample').addEventListener('click', async () => {
  const [xml, xsd] = await Promise.all([
    fetch('/samples/bottles.xml').then((r) => r.text()),
    fetch('/samples/bottles.xsd').then((r) => r.text()),
  ]);
  loadText(xml, 'xml', 'bottles.xml');
  xsdBox.value = xsd;
  setXsdStatus('Example loaded: click "Validate input XML". Try changing a value (for example the contenance to "abc") to see an error.');
});

refreshLabels();
