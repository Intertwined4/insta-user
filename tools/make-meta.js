#!/usr/bin/env node
// Erzeugt zu jeder *.user.js eine *.meta.js, die nur den Kopf (==UserScript==) enthält.
// Userscript-Manager laden zum Prüfen auf Updates nur diese kleine Datei.
// Aufruf im Hauptordner des Repos:  node tools/make-meta.js
'use strict';
const fs = require('fs');
const path = require('path');

const dir = path.resolve(__dirname, '..');
for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.user.js'))) {
  const src = fs.readFileSync(path.join(dir, file), 'utf8');
  const m = src.match(/\/\/ ==UserScript==[\s\S]*?\/\/ ==\/UserScript==/);
  if (!m) { console.error('Kein Kopf in', file); process.exitCode = 1; continue; }
  const out = file.replace(/\.user\.js$/, '.meta.js');
  fs.writeFileSync(path.join(dir, out), m[0] + '\n');
  const version = (m[0].match(/@version\s+(\S+)/) || [])[1];
  console.log(`${out}  (Version ${version})`);
}
