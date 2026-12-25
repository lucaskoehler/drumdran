'use strict';
// Kopiert jsPDF in der festgelegten Version nach web/vendor (danach committen)
const fs = require('node:fs');
const path = require('node:path');
const from = path.join(__dirname, '..', 'node_modules', 'jspdf');
const to = path.join(__dirname, '..', 'web', 'vendor');
fs.mkdirSync(to, { recursive: true });
fs.writeFileSync(path.join(to, 'jspdf.umd.min.js'), fs.readFileSync(path.join(from, 'dist', 'jspdf.umd.min.js'), 'utf8').replace(/\n?\/\/# sourceMappingURL=.*\s*$/, '\n'));
fs.copyFileSync(path.join(from, 'LICENSE'), path.join(to, 'LICENSE-jspdf.txt'));
