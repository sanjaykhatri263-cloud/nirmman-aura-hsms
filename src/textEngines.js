import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

/**
 * Reads text from uploaded documents. Engines are optional: pdftotext (poppler) for text PDFs,
 * tesseract for photos and scans, and a built-in reader for simple uncompressed PDFs. When no
 * engine can read a file, the result says so and the member enters the details by hand.
 */

let enginesPromise = null;

const MAX_PDF_STREAM_BYTES = 1024 * 1024;
const MAX_TOTAL_INFLATED_BYTES = 8 * 1000 * 1000;
const MAX_PDF_STREAMS = 200;
const MAX_FAILED_COMPRESSED_STREAMS = 5;
const MAX_BUILTIN_PDF_TEXT_BYTES = 2 * 1024 * 1024;
const MAX_PROCESS_STDOUT_BYTES = 2 * 1024 * 1024;
const MAX_PROCESS_STDERR_BYTES = 256 * 1024;

/**
 * Detects which external tools exist. Cached after the first call. Never throws.
 * @returns {Promise<{ pdftotext: boolean, tesseract: boolean, tesseractLangs: string[] }>}
 */
export function detectEngines() {
  enginesPromise ??= (async () => {
    const pdftotext = await probe('pdftotext', ['-v']);
    const tesseract = await probe('tesseract', ['--version']);
    let tesseractLangs = [];
    if (tesseract) {
      const out = await capture('tesseract', ['--list-langs']);
      tesseractLangs = out.stdout.split('\n').slice(1).map((s) => s.trim()).filter(Boolean);
    }
    return { pdftotext, tesseract, tesseractLangs };
  })();
  return enginesPromise;
}

/**
 * Extracts plain text from a document buffer.
 * @param {{ buffer: Buffer, mime: string, filename?: string, langs?: string }} args
 * @returns {Promise<{ text: string, engine: 'pdftotext'|'tesseract'|'builtin-basic'|'plain'|'none', warnings: string[] }>}
 */
export async function extractText({ buffer, mime, filename = 'upload', langs = 'eng+mar' }) {
  if (mime === 'text/plain') return { text: buffer.toString('utf8'), engine: 'plain', warnings: [] };
  const engines = await detectEngines();
  const warnings = [];
  const dir = await mkdtemp(join(tmpdir(), 'hsms-extract-'));
  try {
    if (mime === 'application/pdf') {
      let text;
      let engine;
      if (engines.pdftotext) {
        const input = join(dir, 'input.pdf');
        await writeFile(input, buffer);
        const res = await capture('pdftotext', ['-layout', '-enc', 'UTF-8', input, '-'], 30000);
        if (res.outputExceeded) {
          return { text: '', engine: 'none', warnings: [...warnings, 'PDF text extraction stopped because output exceeded the safety limit. Check the document directly.'] };
        }
        if (res.timedOut) {
          return { text: '', engine: 'none', warnings: [...warnings, 'PDF text extraction timed out. Check the document directly or try a smaller PDF.'] };
        }
        if (res.code !== 0) {
          return { text: '', engine: 'none', warnings: [...warnings, 'PDF text extraction failed. Check the document directly.'] };
        }
        text = res.stdout;
        engine = 'pdftotext';
      } else {
        text = extractBuiltinPdfText(buffer);
        engine = 'builtin-basic';
        warnings.push('Basic text reader used. Check every extracted value against the document.');
      }
      if (countLetters(text) < 20) {
        return { text: '', engine: 'none', warnings: [...warnings, 'No text layer found. This looks like a scanned PDF. Upload a clear photo (JPG or PNG) or a text-based PDF.'] };
      }
      return { text, engine, warnings };
    }
    if (mime === 'image/jpeg' || mime === 'image/png') {
      if (!engines.tesseract) {
        return { text: '', engine: 'none', warnings: ['OCR is not installed on this server. Enter the details by hand.'] };
      }
      const ext = mime === 'image/png' ? 'png' : 'jpg';
      const input = join(dir, `input.${ext}`);
      await writeFile(input, buffer);
      const usable = langs.split('+').filter((l) => engines.tesseractLangs.includes(l));
      const useLangs = usable.length ? usable.join('+') : 'eng';
      if (useLangs !== langs) warnings.push(`Language packs missing for ${langs}; used ${useLangs}.`);
      const res = await capture('tesseract', [input, 'stdout', '-l', useLangs], 60000);
      if (res.outputExceeded) {
        return { text: res.stdout, engine: 'tesseract', warnings: [...warnings, `OCR output exceeded the safety limit for ${filename}; extracted text was truncated.`] };
      }
      if (res.timedOut) {
        return { text: '', engine: 'tesseract', warnings: [...warnings, `OCR timed out for ${filename}. Check the document directly.`] };
      }
      return { text: res.stdout, engine: 'tesseract', warnings: res.code === 0 ? warnings : [...warnings, `OCR failed for ${filename}`] };
    }
    return { text: '', engine: 'none', warnings: [`No text reader for ${mime}`] };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Extracts the dictionary slice immediately preceding a `stream` token, respecting nested
 * `<< ... >>` dictionaries such as `/DecodeParms`.
 * @param {string} latin
 * @param {number} streamIdx
 * @param {number} objectStart
 * @returns {string}
 */
function findStreamDictionary(latin, streamIdx, objectStart) {
  const floor = Math.max(0, objectStart);
  let pos = streamIdx - 1;
  while (pos >= floor && /\s/.test(latin[pos])) pos -= 1;
  if (pos >= floor + 1 && latin[pos] === '>' && latin[pos - 1] === '>') {
    let depth = 0;
    for (let i = pos - 1; i >= floor; i -= 1) {
      if (latin[i] === '>' && latin[i + 1] === '>') {
        depth += 1;
        i -= 1;
      } else if (latin[i] === '<' && latin[i + 1] === '<') {
        depth -= 1;
        if (depth === 0) return latin.slice(i, pos + 1);
        i -= 1;
      }
    }
  }
  return latin.slice(floor, streamIdx);
}

/**
 * Best-effort text reader for PDFs without poppler. It inflates FlateDecode streams and pulls
 * literal strings out of Tj and TJ operators. It does not handle custom font encodings.
 * @param {Buffer} buffer
 * @returns {string}
 */
export function extractBuiltinPdfText(buffer) {
  const latin = buffer.toString('latin1');
  const lines = [];
  let extractedBytes = 0;
  let inflatedBytes = 0;
  let streamCount = 0;
  let failedCompressedStreams = 0;
  let idx = 0;
  while (extractedBytes < MAX_BUILTIN_PDF_TEXT_BYTES
    && inflatedBytes < MAX_TOTAL_INFLATED_BYTES
    && streamCount < MAX_PDF_STREAMS
    && (idx = latin.indexOf('stream', idx)) !== -1) {
    if (latin.slice(Math.max(0, idx - 3), idx) === 'end') {
      idx += 6;
      continue;
    }
    streamCount += 1;
    let start = idx + 6;
    if (latin[start] === '\r') start += 1;
    if (latin[start] === '\n') start += 1;
    const end = latin.indexOf('endstream', start);
    if (end === -1) break;
    const raw = buffer.subarray(start, end);
    const objectStart = Math.max(latin.lastIndexOf('endobj', idx), latin.lastIndexOf('endstream', idx));
    const streamHeader = findStreamDictionary(latin, idx, objectStart);
    const compressed = /\/Filter\b\s*(?:\/FlateDecode\b|\[[^\]]*\/FlateDecode\b)/.test(streamHeader);
    let content = '';
    if (compressed) {
      const remainingInflate = Math.min(MAX_PDF_STREAM_BYTES, MAX_TOTAL_INFLATED_BYTES - inflatedBytes);
      if (remainingInflate > 0) {
        try {
          const inflated = inflateSync(raw, { maxOutputLength: remainingInflate });
          // Charge actual inflated bytes so many small valid streams still extract cleanly.
          inflatedBytes += inflated.length;
          content = inflated.toString('latin1');
        } catch (err) {
          if (err?.code === 'ERR_BUFFER_TOO_LARGE') {
            // Genuine per-stream or aggregate decompression ceiling breach: stop safely.
            inflatedBytes = MAX_TOTAL_INFLATED_BYTES;
          } else {
            // Corrupt/malformed stream: skip it without discarding valid later streams,
            // while bounding repeated malformed compressed streams.
            failedCompressedStreams += 1;
            inflatedBytes += Math.min(raw.length, remainingInflate);
            if (failedCompressedStreams >= MAX_FAILED_COMPRESSED_STREAMS) {
              inflatedBytes = MAX_TOTAL_INFLATED_BYTES;
            }
          }
        }
      }
    } else if (raw.length <= MAX_PDF_STREAM_BYTES
      && raw.length <= MAX_TOTAL_INFLATED_BYTES - inflatedBytes) {
      content = raw.toString('latin1');
      inflatedBytes += raw.length;
    }
    if (content) {
      for (const line of textOperators(content, MAX_BUILTIN_PDF_TEXT_BYTES - extractedBytes)) {
        const remaining = MAX_BUILTIN_PDF_TEXT_BYTES - extractedBytes;
        if (remaining <= 0) break;
        const bounded = line.slice(0, remaining);
        lines.push(bounded);
        extractedBytes += Buffer.byteLength(bounded, 'latin1');
      }
    }
    idx = end + 9;
  }
  return lines.join('\n');
}

function isPdfDelimiterOrSpace(ch) {
  return ch === undefined || /[\s()<>[\]{}/%]/.test(ch);
}

/**
 * Reads one PDF literal string starting at `openIdx` (`(`) in O(n) time, handling escaped
 * characters, octal escapes, line continuations, and balanced nested parentheses.
 * @param {string} content
 * @param {number} openIdx
 * @returns {{ value: string|null, next: number }}
 */
function readPdfLiteralString(content, openIdx) {
  let depth = 1;
  let i = openIdx + 1;
  let out = '';
  const len = content.length;
  while (i < len && depth > 0) {
    const ch = content[i];
    if (ch === '\\') {
      i += 1;
      if (i >= len) break;
      const esc = content[i];
      if (esc === 'n') { out += '\n'; i += 1; }
      else if (esc === 'r') { out += '\r'; i += 1; }
      else if (esc === 't') { out += '\t'; i += 1; }
      else if (esc === 'b') { out += '\b'; i += 1; }
      else if (esc === 'f') { out += '\f'; i += 1; }
      else if (esc === '\r') {
        i += 1;
        if (i < len && content[i] === '\n') i += 1;
      } else if (esc === '\n') {
        i += 1;
      } else if (esc >= '0' && esc <= '7') {
        let oct = esc;
        i += 1;
        if (i < len && content[i] >= '0' && content[i] <= '7') { oct += content[i]; i += 1; }
        if (i < len && content[i] >= '0' && content[i] <= '7') { oct += content[i]; i += 1; }
        out += String.fromCharCode(parseInt(oct, 8) & 0xff);
      } else {
        out += esc;
        i += 1;
      }
    } else if (ch === '(') {
      depth += 1;
      out += ch;
      i += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth > 0) out += ch;
      i += 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  if (depth !== 0) return { value: null, next: len };
  return { value: out, next: i };
}

function matchOperatorAfter(content, startIdx, op) {
  let i = startIdx;
  while (i < content.length && /\s/.test(content[i])) i += 1;
  if (!content.startsWith(op, i)) return -1;
  const after = content[i + op.length];
  if (!isPdfDelimiterOrSpace(after)) return -1;
  return i + op.length;
}

/**
 * Linear-time, bounded scanner for PDF `Tj` and `TJ` literal string operators.
 * Avoids regex backtracking on malformed or unmatched parentheses/brackets.
 * @param {string} content
 * @param {number} [maxBytes=MAX_BUILTIN_PDF_TEXT_BYTES]
 * @returns {string[]}
 */
export function textOperators(content, maxBytes = MAX_BUILTIN_PDF_TEXT_BYTES) {
  const out = [];
  let outBytes = 0;
  let i = 0;
  const len = content.length;
  while (i < len && outBytes < maxBytes) {
    const ch = content[i];
    if (ch === '(') {
      const lit = readPdfLiteralString(content, i);
      i = lit.next;
      if (lit.value !== null) {
        const opEnd = matchOperatorAfter(content, i, 'Tj');
        if (opEnd !== -1) {
          i = opEnd;
          if (lit.value.trim() !== '') {
            const bounded = lit.value.slice(0, maxBytes - outBytes);
            out.push(bounded);
            outBytes += bounded.length;
          }
        }
      }
    } else if (ch === '[') {
      const parts = [];
      let j = i + 1;
      let closed = false;
      let arrayBytes = 0;
      while (j < len) {
        const cur = content[j];
        if (cur === '(') {
          const lit = readPdfLiteralString(content, j);
          j = lit.next;
          if (lit.value === null) {
            j = len;
            break;
          }
          const remaining = maxBytes - outBytes - arrayBytes;
          if (remaining > 0) {
            const bounded = lit.value.slice(0, remaining);
            parts.push(bounded);
            arrayBytes += bounded.length;
          }
        } else if (cur === ']') {
          closed = true;
          j += 1;
          break;
        } else {
          j += 1;
        }
      }
      if (!closed) break;
      const opEnd = matchOperatorAfter(content, j, 'TJ');
      if (opEnd !== -1) {
        i = opEnd;
        const joined = parts.join('');
        if (joined.trim() !== '') {
          out.push(joined);
          outBytes += joined.length;
        }
      } else {
        i = j;
      }
    } else {
      i += 1;
    }
  }
  return out;
}

function countLetters(text) {
  return (text.match(/[A-Za-z0-9\u0900-\u097F]/g) ?? []).length;
}

function probe(cmd, args) {
  return capture(cmd, args, 5000).then((r) => r.code === 0);
}

/**
 * Strips any trailing incomplete UTF-8 multibyte sequence so a strict byte cap does not
 * leave a trailing replacement character when decoding.
 * @param {Buffer} buf
 * @returns {Buffer}
 */
function trimTrailingIncompleteUtf8(buf) {
  let end = buf.length;
  let cont = 0;
  while (end > 0 && cont < 4 && (buf[end - 1] & 0xc0) === 0x80) {
    end -= 1;
    cont += 1;
  }
  if (end === 0) return buf;
  const lead = buf[end - 1];
  let expected = 1;
  if ((lead & 0xe0) === 0xc0) expected = 2;
  else if ((lead & 0xf0) === 0xe0) expected = 3;
  else if ((lead & 0xf8) === 0xf0) expected = 4;
  else if ((lead & 0x80) !== 0) return buf;
  const have = buf.length - (end - 1);
  return have < expected ? buf.subarray(0, end - 1) : buf;
}

function killChild(child) {
  if (!child?.pid) return;
  if (process.platform !== 'win32') {
    try {
      process.kill(-child.pid, 'SIGKILL');
      return;
    } catch {
      // Fallback to direct PID termination if the process group already exited.
    }
  }
  try {
    child.kill('SIGKILL');
  } catch {
    // Process already exited.
  }
}

/**
 * Runs a command and collects its bounded output. Resolves with code -1 when missing,
 * timed out, or over the output limit.
 * @param {string} cmd
 * @param {string[]} args
 * @param {number} [timeoutMs=5000]
 * @param {{ maxStdoutBytes?: number, maxStderrBytes?: number }} [limits]
 * @returns {Promise<{ code: number, stdout: string, stderr: string, timedOut: boolean, outputExceeded: boolean }>}
 */
export function capture(cmd, args, timeoutMs = 5000, limits = {}) {
  const maxStdoutBytes = limits.maxStdoutBytes ?? MAX_PROCESS_STDOUT_BYTES;
  const maxStderrBytes = limits.maxStderrBytes ?? MAX_PROCESS_STDERR_BYTES;
  return new Promise((resolve) => {
    const stdoutChunks = [];
    const stderrChunks = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let child;
    let outputExceeded = false;
    let timedOut = false;
    let settled = false;

    const decode = (chunks, truncated) => {
      if (!chunks.length) return '';
      const combined = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
      return (truncated ? trimTrailingIncompleteUtf8(combined) : combined).toString('utf8');
    };

    const finish = (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const stdout = decode(stdoutChunks, outputExceeded && stdoutBytes >= maxStdoutBytes);
      let stderr = decode(stderrChunks, outputExceeded && stderrBytes >= maxStderrBytes);
      if (outputExceeded) stderr = 'Process output limit exceeded.';
      else if (timedOut) stderr = stderr || 'Process timed out.';
      resolve({
        code: outputExceeded || timedOut ? -1 : (code ?? -1),
        stdout,
        stderr,
        timedOut,
        outputExceeded,
      });
    };

    try {
      child = spawn(cmd, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
      });
    } catch {
      resolve({ code: -1, stdout: '', stderr: 'spawn failed', timedOut: false, outputExceeded: false });
      return;
    }

    const timer = setTimeout(() => {
      timedOut = true;
      killChild(child);
    }, timeoutMs);

    child.stdout.on('data', (d) => {
      if (outputExceeded || timedOut) return;
      const chunk = Buffer.isBuffer(d) ? d : Buffer.from(d);
      const remaining = maxStdoutBytes - stdoutBytes;
      if (chunk.length > remaining) {
        if (remaining > 0) {
          stdoutChunks.push(chunk.subarray(0, remaining));
          stdoutBytes += remaining;
        }
        outputExceeded = true;
        killChild(child);
        return;
      }
      stdoutChunks.push(chunk);
      stdoutBytes += chunk.length;
    });

    child.stderr.on('data', (d) => {
      if (outputExceeded || timedOut) return;
      const chunk = Buffer.isBuffer(d) ? d : Buffer.from(d);
      const remaining = maxStderrBytes - stderrBytes;
      if (chunk.length > remaining) {
        if (remaining > 0) {
          stderrChunks.push(chunk.subarray(0, remaining));
          stderrBytes += remaining;
        }
        outputExceeded = true;
        killChild(child);
        return;
      }
      stderrChunks.push(chunk);
      stderrBytes += chunk.length;
    });

    child.on('error', () => finish(-1));
    child.on('close', (code) => finish(code));
  });
}
