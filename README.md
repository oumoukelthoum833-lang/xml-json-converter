# JSON / XML / YAML Converter

A small Node.js application that converts data between **JSON**, **XML** and **YAML**, in every direction.
Mini project for the module *Data Exchange and Interoperability* (M1 Web Intelligence & Data Science, FSDM Fez).

![Interface](docs/interface.png)

## Features

- JSON to XML, XML to JSON (the main goal), plus **YAML** as a bonus: any format to any other.
- **Two approaches for XML**, selectable in the interface:
  - **Manual**: an XML parser and writer written from scratch, without any library (`src/manual/`).
  - **Library**: `fast-xml-parser` (`src/library/xmlLibrary.js`).
- YAML handled with `js-yaml` (`src/library/yaml.js`).
- Web interface: input and output panes, format selectors, swap, example files, open a file or drop it on the page, copy, download.
- Pretty-printed output, and clear error messages (the manual parser gives the line and column of an XML error).
- **XSD support**: validate an XML document against an XSD schema (real validator, `xmllint-wasm`) and generate a first XSD schema from an XML document (generator written by hand in `src/xsd.js`).
- REST API (`/api/convert`, `/api/validate`, `/api/xsd`) and a command-line tool.
- Automated tests (32) with the built-in Node.js test runner.

## Requirements

Node.js 18 or newer.

## Installation and start

```
npm install
npm start
```

Then open http://localhost:3000 in a browser. Use another port with `PORT=8080 npm start` (on Windows cmd: `set PORT=8080` then `npm start`).

## Run the tests

```
npm test
```

## Command line

```
node src/cli.js samples/bottles.xml --to json
node src/cli.js samples/library.json --to xml --approach manual
node src/cli.js samples/config.yaml --to json --out config.json
```

XSD from the command line:

```
node src/cli.js xsd samples/bottles.xml --out schema.xsd
node src/cli.js validate samples/bottles.xml samples/bottles.xsd
```

Options: `--from`, `--to`, `--approach manual|library`, `--infer`, `--out <file>`. The source format is guessed from the file extension.

## REST API

`POST /api/convert` with a JSON body:

```json
{ "from": "xml", "to": "json", "approach": "manual", "content": "<a id=\"1\">hi</a>" }
```

Answer `200`: `{ "output": "...", "from": "xml", "to": "json", "approach": "manual" }`.
Answer `400`: `{ "error": "XML error at line 3, column 4: ..." }`.

`POST /api/xsd` with `{ "xml": "..." }` returns `{ "xsd": "..." }`.
`POST /api/validate` with `{ "xml": "...", "xsd": "..." }` returns `{ "valid": true, "errors": [] }` (or the list of errors, with line numbers).

Optional field `inferTypes: true` turns `"12"` and `"true"` coming from XML into a number and a boolean.

## How XML and JSON are mapped

XML and JSON do not have the same model, so the application follows fixed conventions (the same in both approaches):

| XML | JSON |
|---|---|
| `<a id="7">` | `"a": { "@id": "7" }` (attribute = key starting with `@`) |
| `<a id="7">text</a>` | `"a": { "@id": "7", "#text": "text" }` |
| `<a>text</a>` | `"a": "text"` |
| `<b>1</b><b>2</b>` | `"b": ["1", "2"]` (same name = array) |
| `<e/>` | `"e": ""` |

- XML has no types, so values stay text unless "Detect numbers and booleans" is ticked.
- XML has a single root: a JSON document with several top-level keys is wrapped in `<root>`.
- Comments, the XML declaration and processing instructions are ignored when reading XML. Special characters (`& < > "`) are escaped and restored.
- JSON keys that are not valid XML names (for example with a space) are rejected with a clear message.

## XSD

- **Validate**: in the web page, put the XML in the input box, paste an XSD in the XSD box and click *Validate input XML*. Errors are listed with their line number (wrong type, missing element, unexpected element...).
- **Generate**: *Generate from input XML* builds a schema by looking at every element: its type (`xsd:integer`, `xsd:decimal`, `xsd:boolean` or `xsd:string`), whether it can repeat (`maxOccurs="unbounded"`), whether it is optional (`minOccurs="0"`) and which attributes are required. The result is a first draft inferred from a single document, to be reviewed by hand.
- `samples/bottles.xsd` is the schema of the sample file. `samples/etml.xsd` and `samples/etml.xml` are a hand-written schema (named types, enumerations, `simpleContent`) with a matching document, taken from the course exercises.

## Project structure

```
src/
  common.js            conventions shared by both approaches
  convert.js           convert(from, to, content, approach): parse, then write
  manual/xmlParser.js  XML parser written by hand
  manual/xmlWriter.js  XML writer written by hand
  library/             fast-xml-parser and js-yaml wrappers
  xsd.js               XSD validation and XSD generation
  server.js            Express server and /api/convert
  cli.js               command-line tool
public/                web interface (HTML, CSS, JavaScript)
samples/               example XML, JSON and YAML files
test/                  automated tests
```

Every conversion goes through a neutral JavaScript object: `input text -> parse -> object -> write -> output text`.
This is why any format can be converted to any other with only one parser and one writer per format.

## Author

Oumoukelthoum Souleimane, Pr. El Habib Nfaoui.
