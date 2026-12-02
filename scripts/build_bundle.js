'use strict';

const fs = require('node:fs');
const path = require('node:path');

const APPS_SCRIPT_DIR = path.join(__dirname, '..', 'apps_script');
const DIST_DIR = path.join(APPS_SCRIPT_DIR, 'dist');
const OUT_FILE = path.join(DIST_DIR, 'AlloOpsSystem.gs');

function buildBundle() {
  const gsFiles = fs
      .readdirSync(APPS_SCRIPT_DIR)
      .filter((f) => f.endsWith('.gs'))
      .sort();

  const header = [
    '// ============================================================================',
    '// Allo Innoware — Recurring Ops & Escalation System (Google Apps Script V8)',
    '// Auto-generated single-paste bundle from apps_script/*.gs',
    '// ============================================================================',
    '',
  ].join('\n');

  const chunks = gsFiles.map((file) => {
    const content = fs.readFileSync(path.join(APPS_SCRIPT_DIR, file), 'utf8').trim();
    return `// --- BEGIN ${file} ---\n${content}\n// --- END ${file} ---`;
  });

  fs.mkdirSync(DIST_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, `${header}${chunks.join('\n\n')}\n`, 'utf8');
  return { files: gsFiles, outFile: OUT_FILE };
}

if (require.main === module) {
  const result = buildBundle();
  console.log(`Built ${result.outFile} from ${result.files.length} modules: ${result.files.join(', ')}`);
}

module.exports = { buildBundle };
