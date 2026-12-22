/**
 * Minimal POSIX ustar writer and reader, enough for backup archives (regular files only).
 * Paths are limited to 100 bytes, which the backup layout respects.
 */

const BLOCK = 512;

/**
 * Builds one archive entry: a 512-byte header, the data, and padding to a block boundary.
 * @param {string} path
 * @param {Buffer} data
 * @param {number} mtimeSec
 * @returns {Buffer}
 */
export function tarEntry(path, data, mtimeSec) {
  if (Buffer.byteLength(path) > 100) throw new Error(`Archive path too long: ${path}`);
  const header = Buffer.alloc(BLOCK, 0);
  header.write(path, 0, 100, 'utf8');
  header.write(octalField(0o644, 8), 100, 'ascii');
  header.write(octalField(0, 8), 108, 'ascii');
  header.write(octalField(0, 8), 116, 'ascii');
  header.write(octalField(data.length, 12), 124, 'ascii');
  header.write(octalField(mtimeSec, 12), 136, 'ascii');
  header.fill(0x20, 148, 156);
  header.write('0', 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  const padding = (BLOCK - (data.length % BLOCK)) % BLOCK;
  return Buffer.concat([header, data, Buffer.alloc(padding)]);
}

/** @returns {Buffer} the two zero blocks that end an archive */
export function tarEnd() {
  return Buffer.alloc(BLOCK * 2, 0);
}

/**
 * Parses an archive into entries. Throws on a bad header or checksum.
 * @param {Buffer} buf
 * @returns {{ path: string, data: Buffer }[]}
 */
export function readTar(buf) {
  const entries = [];
  let offset = 0;
  while (offset + BLOCK <= buf.length) {
    const header = buf.subarray(offset, offset + BLOCK);
    if (header.every((b) => b === 0)) break;
    const path = header.toString('utf8', 0, 100).replace(/\0.*$/s, '');
    const size = parseInt(header.toString('ascii', 124, 136).replace(/\0.*$/s, '').trim(), 8);
    const stored = parseInt(header.toString('ascii', 148, 156).replace(/\0.*$/s, '').trim(), 8);
    if (!Number.isFinite(size) || size < 0 || !Number.isFinite(stored)) throw new Error('Corrupt archive header');
    const probe = Buffer.from(header);
    probe.fill(0x20, 148, 156);
    let sum = 0;
    for (const byte of probe) sum += byte;
    if (sum !== stored) throw new Error(`Checksum error in archive entry: ${path}`);
    const start = offset + BLOCK;
    if (start + size > buf.length) throw new Error(`Truncated archive entry: ${path}`);
    const typeFlag = header.toString('ascii', 156, 157);
    if (typeFlag === '0' || typeFlag === '\0' || typeFlag === '') {
      entries.push({ path, data: buf.subarray(start, start + size) });
    }
    offset = start + Math.ceil(size / BLOCK) * BLOCK;
  }
  return entries;
}

function octalField(n, length) {
  return `${n.toString(8).padStart(length - 1, '0')}\0`;
}
