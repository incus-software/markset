// Markset: the desktop app's CSP and file-system capability (security review
// of 7 Dec 2026). No inline script, network only to the hosts the app calls,
// and the fs plugin without read-all/write-all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(app, f), 'utf8');
const config = JSON.parse(read('src-tauri/tauri.conf.json'));

function directives(csp) {
  return Object.fromEntries(csp.split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([k, ...v]) => [k, v]));
}
const csp = directives(config.app.security.csp);

test('the CSP allows no inline or eval script', () => {
  for (const bad of ["'unsafe-inline'", "'unsafe-eval'", "'unsafe-hashes'", '*', 'https:', 'http:', 'data:']) {
    assert.ok(!csp['script-src'].includes(bad), `script-src has ${bad}`);
  }
  assert.deepEqual(csp['object-src'], ["'none'"]);
});

// <style> elements only from the app's own files: injected CSS (an SVG, a
// plugin, a crafted document) can't restyle the UI. style="" attributes stay
// allowed (Solid templates and upstream use hundreds of them). Plugins add CSS
// through document.adoptedStyleSheets (Markset Pro 0.8.2 and later).
test('the CSP blocks inline <style> elements', () => {
  assert.deepEqual(csp['style-src'], ["'self'"]);
  assert.deepEqual(csp['style-src-elem'], ["'self'"]);
  assert.deepEqual(csp['style-src-attr'], ["'unsafe-inline'"]);
  assert.doesNotMatch(read('index.html'), /<style[\s>]/i, 'index.html has an inline <style>');
  assert.doesNotMatch(read('js/pdf/pdf-viewport.js'), /createElement\(\s*['"]style['"]\)/);
  assert.match(read('styles/text-layer.css'), /\.textLayer span \{\s*color: transparent !important;/);
});

test('connect-src names hosts, not every https site', () => {
  for (const bad of ['*', 'https:', 'http:', 'wss:', 'ws:']) assert.ok(!csp['connect-src'].includes(bad), `connect-src has ${bad}`);
});

test('every host the web view fetches from is in connect-src', () => {
  const sources = [
    'js/solid/components/dialogs/FeedbackDialog.jsx',
    'js/help/previous-version.js',
    'js/help/release-notes.js',
    'js/solid/data/symbolLibraryOnline.js',
  ];
  const hosts = new Set();
  for (const f of sources) for (const m of read(f).matchAll(/https:\/\/([a-z0-9.-]+)\//gi)) {
    if (m[1] !== 'github.com') hosts.add(m[1].toLowerCase()); // github.com is only opened in the browser
  }
  assert.ok(hosts.size >= 3, [...hosts].join(', '));
  for (const h of hosts) assert.ok(csp['connect-src'].includes(`https://${h}`), `connect-src misses https://${h}`);
});

test('index.html has no inline script or event handler', () => {
  const html = read('index.html');
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    assert.match(m[1], /\bsrc=/, 'a script without src');
    assert.equal(m[2].trim(), '', 'a script with inline code');
  }
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /javascript:/i);
});

test('the fs plugin has only the commands the app uses, and a deny list', () => {
  const cap = JSON.parse(read('src-tauri/capabilities/default.json'));
  const names = cap.permissions.map((p) => (typeof p === 'string' ? p : p.identifier));
  for (const bad of ['fs:read-all', 'fs:write-all', 'fs:default', 'fs:allow-rename', 'fs:allow-copy-file', 'fs:allow-open', 'fs:allow-watch']) {
    assert.ok(!names.includes(bad), `capability grants ${bad}`);
  }
  const scope = cap.permissions.find((p) => p.identifier === 'fs:scope');
  assert.ok(scope.deny.includes('$LOCALDATA/OpenPDFStudio/plugins/**'), 'installed plugins are denied');
  assert.ok(scope.deny.some((d) => d.startsWith('$HOME/.ssh')));
  assert.ok(names.includes('fs:deny-webview-data-windows'));
  // Linux: the WebKitGTK data (localStorage, IndexedDB, cookies) sits in
  // $APPLOCALDATA itself, next to the app's logs, so its folders are named.
  for (const d of ['localstorage/**', 'databases/**', 'storage/**', 'cookies']) {
    assert.ok(scope.deny.includes(`$APPLOCALDATA/${d}`), `Linux web view data ${d} is denied`);
  }
  // No standing access to the user's own folders: documents come in through
  // the dialogs, drag-and-drop and the OS (granted one at a time).
  for (const a of scope.allow) assert.match(a, /^\$(APPDATA|APPCONFIG|APPCACHE|APPLOCALDATA|RESOURCE)\//, a);
});

test('mobile gets the same scoped file access as the desktop, not read-all / write-all', () => {
  const desk = JSON.parse(read('src-tauri/capabilities/default.json'));
  const mob = JSON.parse(read('src-tauri/capabilities/mobile.json'));
  const names = mob.permissions.map((p) => (typeof p === 'string' ? p : p.identifier));
  for (const bad of ['fs:read-all', 'fs:write-all', 'fs:default']) assert.ok(!names.includes(bad), `mobile grants ${bad}`);
  const scope = (c) => c.permissions.find((p) => p.identifier === 'fs:scope');
  assert.deepEqual(scope(mob), scope(desk), 'mobile fs:scope matches the desktop');
  const fsAllow = (c) => c.permissions.filter((p) => typeof p === 'string' && p.startsWith('fs:allow-'));
  assert.deepEqual(fsAllow(mob), fsAllow(desk));
});

// The Rust commands that read, write or grant a path the webview chose go
// through path_guard (the deny list in any spelling); see path_guard.rs.
test('Rust commands that touch a chosen path check it against the deny list', () => {
  const src = (f) => read(`src-tauri/src/${f}`);
  const body = (text, name) => {
    const i = text.search(new RegExp(`fn ${name}\\s*\\(`));
    assert.ok(i >= 0, `fn ${name} exists`);
    return text.slice(i, text.indexOf('\n}', i));
  };
  const lib = src('lib.rs');
  for (const name of ['write_file', 'write_file_atomic', 'write_file_new', 'write_downloaded_file_new', 'read_document_file',
    'lock_document_file', 'lock_file', 'delete_file', 'rename_file', 'list_pdf_files', 'list_pdf_file_stats',
    'page_content_size', 'open_pdf_in_default_viewer', 'allow_fs_scope']) {
    assert.match(body(lib, name), /path_guard::check\(/, `${name} checks its path`);
  }
  assert.match(body(src('batch_ocr.rs'), 'batch_ocr_allow_output'), /path_guard::check\(/);
  assert.match(body(src('batch_ocr.rs'), 'batch_ocr_list'), /path_guard::check\(/);
  for (const name of ['shared_review_list', 'shared_review_read', 'shared_review_write']) {
    assert.match(body(src('shared_review.rs'), name), /path_guard::check\(/, name);
  }
  assert.match(body(src('herstel.rs'), 'herstel_kopieer'), /path_guard::check\(/);
  assert.match(body(src('handtekening.rs'), 'pdf_sign'), /path_guard::check\(&app, gelezen\)/, 'pdf_sign checks the PDF and .p12 it reads');
  // Commands that only parse a file, but still read any path the webview names.
  for (const [file, name] of [['beveiligde_pdf.rs', 'open_protected_pdf'], ['beveiligde_pdf.rs', 'verify_pdf_owner_password'],
    ['cad_import.rs', 'scan_cad_file'], ['pdfx_cmyk.rs', 'pdfx_inspect_profile'], ['handtekening.rs', 'pdf_certificate_info'],
    ['handtekening.rs', 'pdf_signature_list'], ['handtekening.rs', 'pdf_signed_revision'], ['batch_ocr.rs', 'batch_ocr_inspect']]) {
    assert.match(body(src(file), name), /path_guard::check\(/, `${name} checks its path`);
  }
  // The spool delete compares resolved paths, not text (spool/../x).
  assert.match(body(lib, 'discard_spool_pdf'), /spool_bestand\(/);
  assert.match(body(lib, 'spool_bestand'), /canonicalize/);
  // The guard reads the capability's own deny list.
  assert.match(src('path_guard.rs'), /include_str!\("\.\.\/capabilities\/default\.json"\)/);
});

test('the default viewer opens only folders and PDFs, never through cmd', () => {
  const lib = read('src-tauri/src/lib.rs');
  const i = lib.indexOf('fn open_pdf_in_default_viewer(');
  const fn = lib.slice(i, lib.indexOf('\n}', i));
  assert.doesNotMatch(fn, /Command::new\("cmd"\)/);
  assert.match(fn, /eq_ignore_ascii_case\("pdf"\)/);
  assert.match(fn, /is_dir\(\)/);
});
