// Node version of make-zip.py, for machines without Python: the same plain zip Hostinger's
// extractor accepts (every file deflated, sizes in the local headers, no folder entries, unix
// permissions), and the same order: assets/ first, then og.php, .htaccess and index.html last.
// Run from FRONTEND: npm run zip (after npm run build). Upload dist.zip to Hostinger public_html.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SKIP = new Set(['1.mp4', 'bhai_banade_video.mp4', 'english_meh_bola_aur_video_ka.mp4', 'webkik-video-desktop.mp4', 'webkik-video-english.mp4', 'package-lock.json']);
const LAST = ['og.php', '.htaccess', 'index.html'];
const root = 'dist';
const out = 'dist.zip';
if (fs.existsSync(out)) fs.rmSync(out);

const entries = [];
(function walk(dir) {
  const rel = path.relative(root, dir).split(path.sep).join('/') || '.';
  const items = fs.readdirSync(dir, { withFileTypes: true });
  for (const f of items.filter((i) => i.isFile()).map((i) => i.name).sort()) {
    if ((rel === '.' && SKIP.has(f)) || rel.startsWith('~partytown/debug')) continue;
    entries.push([path.join(dir, f), rel === '.' ? f : `${rel}/${f}`]);
  }
  for (const sub of items.filter((i) => i.isDirectory()).map((i) => i.name).sort()) walk(path.join(dir, sub));
})(root);

const rank = (a) => (a.startsWith('assets/') ? [0, a] : LAST.includes(a) ? [2 + LAST.indexOf(a), a] : [1, a]);
entries.sort((x, y) => {
  const a = rank(x[1]);
  const b = rank(y[1]);
  return a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
});

const table = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const dos = (d) => [
  ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff,
  (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff,
];

const fd = fs.openSync(out, 'w');
let offset = 0;
const central = [];
const write = (b) => {
  fs.writeSync(fd, b);
  offset += b.length;
};
for (const [file, arc] of entries) {
  const data = fs.readFileSync(file);
  const comp = zlib.deflateRawSync(data, { level: 9 });
  const crc = crc32(data);
  const [time, date] = dos(fs.statSync(file).mtime);
  const name = Buffer.from(arc, 'utf8');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(date, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(comp.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  const at = offset;
  write(local);
  write(name);
  write(comp);
  const c = Buffer.alloc(46);
  c.writeUInt32LE(0x02014b50, 0);
  c.writeUInt16LE((3 << 8) | 20, 4);
  c.writeUInt16LE(20, 6);
  c.writeUInt16LE(8, 10);
  c.writeUInt16LE(time, 12);
  c.writeUInt16LE(date, 14);
  c.writeUInt32LE(crc, 16);
  c.writeUInt32LE(comp.length, 20);
  c.writeUInt32LE(data.length, 24);
  c.writeUInt16LE(name.length, 28);
  c.writeUInt32LE((0o100644 << 16) >>> 0, 38);
  c.writeUInt32LE(at, 42);
  central.push(c, name);
}
const start = offset;
for (const b of central) write(b);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(entries.length, 8);
end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(offset - start, 12);
end.writeUInt32LE(start, 16);
write(end);
fs.closeSync(fd);
console.log('files', entries.length, '| first:', entries[0][1], '| last:', entries.at(-1)[1]);
