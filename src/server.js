'use strict';

/**
 * Small web server (Express):
 *   GET  /              the web page (public/)
 *   GET  /samples/...   example files
 *   GET  /api/health    quick check
 *   POST /api/convert   { from, to, content, approach, inferTypes } -> { output, ... }
 *   POST /api/validate  { xml, xsd }  -> { valid, errors }
 *   POST /api/xsd       { xml }       -> { xsd }
 */

const path = require('path');
const express = require('express');
const { convert, ConversionError, FORMATS, APPROACHES } = require('./convert');
const { validateXml, generateXsd } = require('./xsd');

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/samples', express.static(path.join(__dirname, '..', 'samples')));

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', formats: FORMATS, approaches: APPROACHES });
});

app.post('/api/convert', (req, res) => {
  try {
    const { from, to, content, approach, inferTypes } = req.body || {};
    const result = convert({ from, to, content, approach: approach || 'library', inferTypes: Boolean(inferTypes) });
    res.json(result);
  } catch (error) {
    if (error instanceof ConversionError) {
      res.status(400).json({ error: error.message });
    } else {
      console.error(error);
      res.status(500).json({ error: 'Unexpected error while converting.' });
    }
  }
});

function handle(work) {
  return async (req, res) => {
    try {
      res.json(await work(req.body || {}));
    } catch (error) {
      if (error instanceof ConversionError) {
        res.status(400).json({ error: error.message });
      } else {
        console.error(error);
        res.status(500).json({ error: 'Unexpected error.' });
      }
    }
  };
}

app.post('/api/validate', handle(({ xml, xsd }) => validateXml(xml, xsd)));
app.post('/api/xsd', handle(({ xml }) => {
  if (typeof xml !== 'string' || xml.trim() === '') throw new ConversionError('The XML document is empty.');
  return { xsd: generateXsd(xml) };
}));

// A request body that is not valid JSON, or too large
app.use((error, req, res, next) => {
  if (error && (error.type === 'entity.parse.failed' || error.type === 'entity.too.large')) {
    const message = error.type === 'entity.too.large' ? 'The input is too large (2 MB maximum).' : 'The request body is not valid JSON.';
    return res.status(error.status || 400).json({ error: message });
  }
  return next(error);
});

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '127.0.0.1';
  app.listen(port, host, () => {
    console.log(`Converter running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
  });
}

module.exports = app;
