#!/usr/bin/env node
'use strict';

/**
 * Command line:
 *   node src/cli.js <file> --to json|xml|yaml [--from json|xml|yaml]
 *                   [--approach manual|library] [--infer] [--out result.txt]
 * The source format is guessed from the file extension when --from is missing.
 */

const fs = require('fs');
const path = require('path');
const { convert, ConversionError, FORMATS } = require('./convert');
const { validateXml, generateXsd } = require('./xsd');

const USAGE = `Usage: node src/cli.js <file> --to json|xml|yaml [options]

   or: node src/cli.js xsd <file.xml> [--out schema.xsd]        generate an XSD schema from an XML file
   or: node src/cli.js validate <file.xml> <schema.xsd>         check an XML file against an XSD schema

Options:
  --from <format>      json, xml or yaml (default: guessed from the file extension)
  --to <format>        json, xml or yaml (required)
  --approach <name>    manual (parser written from scratch) or library (default)
  --infer              turn "12" and "true" from XML into numbers and booleans
  --out <file>         write the result to a file instead of the screen
  -h, --help           show this help`;

function parseArguments(argv) {
  const options = { approach: 'library', infer: false };
  const positional = [];
  for (let k = 0; k < argv.length; k++) {
    const arg = argv[k];
    if (arg === '-h' || arg === '--help') options.help = true;
    else if (arg === '--infer') options.infer = true;
    else if (['--from', '--to', '--approach', '--out'].includes(arg)) {
      const value = argv[++k];
      if (value === undefined) throw new ConversionError(`The option ${arg} needs a value.`);
      options[arg.slice(2)] = value;
    } else if (arg.startsWith('--')) {
      throw new ConversionError(`Unknown option ${arg}.`);
    } else {
      positional.push(arg);
    }
  }
  options.file = positional[0];
  return options;
}

function guessFormat(file) {
  const extension = path.extname(file).slice(1).toLowerCase();
  if (extension === 'yml') return 'yaml';
  return FORMATS.includes(extension) ? extension : undefined;
}

async function xsdCommand(args) {
  const [command, file, schema] = args;
  const read = (name) => {
    if (!name || !fs.existsSync(name)) throw new ConversionError(`File not found: ${name || '(missing)'}`);
    return fs.readFileSync(name, 'utf8');
  };
  if (command === 'xsd') {
    const out = generateXsd(read(file));
    const outIndex = args.indexOf('--out');
    if (outIndex !== -1 && args[outIndex + 1]) {
      fs.writeFileSync(args[outIndex + 1], out, 'utf8');
      console.log(`Written to ${args[outIndex + 1]}`);
    } else {
      process.stdout.write(out);
    }
  } else {
    const result = await validateXml(read(file), read(schema));
    if (result.valid) {
      console.log(`${file} is valid against ${schema}`);
    } else {
      console.error(`${file} is NOT valid:`);
      result.errors.forEach((e) => console.error(`  - ${e}`));
      process.exitCode = 1;
    }
  }
}

function main() {
  try {
    if (['xsd', 'validate'].includes(process.argv[2])) {
      xsdCommand(process.argv.slice(2)).catch((error) => {
        if (!(error instanceof ConversionError)) throw error;
        console.error(error.message);
        process.exit(1);
      });
      return;
    }
    const options = parseArguments(process.argv.slice(2));
    if (options.help || !options.file) {
      console.log(USAGE);
      process.exit(options.help ? 0 : 1);
    }
    if (!fs.existsSync(options.file)) {
      throw new ConversionError(`File not found: ${options.file}`);
    }
    const from = options.from || guessFormat(options.file);
    if (!from) {
      throw new ConversionError('Cannot guess the source format: use --from json|xml|yaml.');
    }
    const content = fs.readFileSync(options.file, 'utf8');
    const { output } = convert({
      from,
      to: options.to,
      content,
      approach: options.approach,
      inferTypes: options.infer,
    });
    if (options.out) {
      fs.writeFileSync(options.out, output, 'utf8');
      console.log(`Written to ${options.out}`);
    } else {
      process.stdout.write(output);
    }
  } catch (error) {
    if (error instanceof ConversionError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}

main();
