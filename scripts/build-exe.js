#!/usr/bin/env node
/*
 * Builds PTE-Quest.exe: one Windows program with Node.js, the server and the pages inside, so people
 * can run PTE Quest by double-clicking it, with nothing to install. Run it on Windows with
 *
 *   npm run build:exe
 *
 * It uses Node's single executable applications (https://nodejs.org/api/single-executable-applications.html)
 * and downloads two build tools into build/tools: postject (Node.js project) and resedit.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

if (process.platform !== 'win32') { console.error('PTE-Quest.exe can only be built on Windows.'); process.exit(1); }
const root = path.join(__dirname, '..'), build = path.join(root, 'build'), tools = path.join(build, 'tools');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const exe = path.join(root, 'PTE-Quest.exe'), tmp = path.join(build, 'PTE-Quest.exe'), blob = path.join(build, 'app.blob'), main = path.join(build, 'main.js');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// Stop rather than hand out a damaged program: the relocations must be intact and nothing may follow a stale signature.
function checkProgram(file) {
  const d = fs.readFileSync(file), pe = d.readUInt32LE(0x3c), opt = pe + 24, size = d.readUInt16LE(pe + 20), dir = (i) => [d.readUInt32LE(opt + 112 + 8 * i), d.readUInt32LE(opt + 116 + 8 * i)];
  const sections = Array.from({ length: d.readUInt16LE(pe + 6) }, (_, i) => opt + size + 40 * i).map((o) => ({ vs: d.readUInt32LE(o + 8), va: d.readUInt32LE(o + 12), rs: d.readUInt32LE(o + 16), rp: d.readUInt32LE(o + 20) }));
  if (dir(4)[0]) throw new Error('The program still has an old signature.');
  const [va, len] = dir(5), sec = sections.find((x) => va >= x.va && va < x.va + x.vs), image = d.readUInt32LE(opt + 56);
  if (!sec) throw new Error('The program has no relocations.');
  let o = va - sec.va + sec.rp, blocks = 0;
  for (const end = o + len; o < end; blocks++) {
    const page = d.readUInt32LE(o), n = d.readUInt32LE(o + 4);
    if (n < 8 || n % 2 || o + n > end || page >= image) throw new Error('The program\'s relocations are damaged.');
    o += n;
  }
  const text = d.toString('latin1').toLowerCase(), home = os.homedir().toLowerCase().replace(/^[a-z]:/, '');
  for (const p of [home, home.replace(/\\/g, '/'), home.replace(/\\/g, '\\\\')]) if (text.includes(p)) throw new Error('The program contains the path of your home folder.');
  console.log('    checked ' + blocks + ' relocation blocks');
}

(async () => {
  fs.mkdirSync(tools, { recursive: true });
  console.log('1/4 Getting build tools');
  const npm = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  execFileSync(process.execPath, [npm, 'install', '--prefix', tools, '--no-save', '--no-audit', '--no-fund', '--ignore-scripts', 'postject@1.0.0-alpha.6', 'resedit@2.0.3'], { stdio: 'inherit' });

  console.log('2/4 Packing the app');
  const line = "require('./public/providers.js')", server = read('server.js').replace(/^#!.*\r?\n/, '');
  if (server.split(line).length !== 2) throw new Error('server.js should load providers.js exactly once');
  fs.writeFileSync(main, server.replace(line, () => '(() => { const module = { exports: {} };\n' + read('public/providers.js') + '\nreturn module.exports; })()'));
  const assets = {};
  for (const f of fs.readdirSync(path.join(root, 'public'), { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue;
    const full = path.join(f.parentPath, f.name);
    assets['public/' + path.relative(path.join(root, 'public'), full).split(path.sep).join('/')] = full;
  }
  fs.writeFileSync(path.join(build, 'sea.json'), JSON.stringify({ main: 'main.js', output: 'app.blob', disableExperimentalSEAWarning: true, assets }));
  // Relative paths, because the path of main.js ends up inside the program.
  execFileSync(process.execPath, ['--experimental-sea-config', 'sea.json'], { stdio: 'inherit', cwd: build });

  console.log('3/4 Putting the app into the program');
  const { NtExecutable, NtExecutableResource, Data, Resource } = await import('file:///' + path.join(tools, 'node_modules/resedit/dist/index.js').replace(/\\/g, '/'));
  // Node's own signature doesn't cover the changed file, so it is left out.
  fs.writeFileSync(tmp, Buffer.from(NtExecutable.from(fs.readFileSync(process.execPath), { ignoreCert: true }).generate()));
  await require(path.join(tools, 'node_modules', 'postject')).inject(tmp, 'NODE_SEA_BLOB', fs.readFileSync(blob), { sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2' });

  // Only now, when the resources are the last section: changing their size earlier moves, and breaks, the relocations.
  console.log('4/4 Naming the program');
  const pe = NtExecutable.from(fs.readFileSync(tmp)), res = NtExecutableResource.from(pe);
  const icon = Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, icon.icons.map((i) => i.data));
  const vi = Resource.VersionInfo.fromEntries(res.entries)[0], [a, b, c] = pkg.version.split('.').map(Number);
  vi.setFileVersion(a, b, c, 0, 1033); vi.setProductVersion(a, b, c, 0, 1033);
  for (const lang of vi.getAllLanguagesForStringValues()) {
    vi.setStringValues(lang, { FileDescription: 'PTE Quest', ProductName: 'PTE Quest', CompanyName: 'PTE Quest', InternalName: 'PTE-Quest', OriginalFilename: 'PTE-Quest.exe', LegalCopyright: 'MIT License. Includes Node.js, copyright Node.js contributors.', FileVersion: pkg.version, ProductVersion: pkg.version });
  }
  vi.outputToResourceEntries(res.entries);
  res.outputResource(pe);
  fs.writeFileSync(tmp, Buffer.from(pe.generate()));
  checkProgram(tmp);
  fs.rmSync(exe, { force: true });
  fs.renameSync(tmp, exe);
  console.log('Done: ' + exe + ' (' + Math.round(fs.statSync(exe).size / 1e6) + ' MB)');
})().catch((e) => { console.error(e); process.exit(1); });
