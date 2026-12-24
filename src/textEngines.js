import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
const MAX_TOTAL_INFLATED_BYTES = 8 * 1024 * 1024;
const MAX_PDF_STREAMS = 200;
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
        text = res.code === 0 ? res.stdout : '';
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
      return { text: res.stdout, engine: 'tesseract', warnings: res.code === 0 ? warnings : [...warnings, `OCR failed for ${filename}`] };
    }
    return { text: '', engine: 'none', warnings: [`No text reader for ${mime}`] };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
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
  let idx = 0;
  while (extractedBytes < MAX_BUILTIN_PDF_TEXT_BYTES
    && inflatedBytes < MAX_TOTAL_INFLATED_BYTES
    && streamCount < MAX_PDF_STREAMS
    && (idx = latin.indexOf('stream', idx)) !== -1) {
    streamCount += 1;
    if (latin.slice(Math.max(0, idx - 3), idx) === 'end') {
      idx += 6;
      continue;
    }
    let start = idx + 6;
    if (latin[start] === '\r') start += 1;
    if (latin[start] === '\n') start += 1;
    const end = latin.indexOf('endstream', start);
    if (end === -1) break;
    const raw = buffer.subarray(start, end);
    const objectStart = Math.max(latin.lastIndexOf('endobj', idx), latin.lastIndexOf('endstream', idx));
    const dictionaryStart = latin.lastIndexOf('<<', idx);
    const streamHeader = dictionaryStart > objectStart ? latin.slice(dictionaryStart, idx) : '';
    const compressed = /\/Filter\b[\s\S]*?\/FlateDecode\b/.test(streamHeader);
    let content = '';
    if (compressed) {
      try {
        const remainingInflate = Math.min(MAX_PDF_STREAM_BYTES, MAX_TOTAL_INFLATED_BYTES - inflatedBytes);
        if (remainingInflate > 0) {
          const inflated = inflateSync(raw, { maxOutputLength: remainingInflate });
          // Charge the full per-stream allowance so repeated small streams cannot evade the aggregate cap.
          inflatedBytes += remainingInflate;
          content = inflated.toString('latin1');
        }
      } catch {
        // A failed/oversized compressed stream exhausts the aggregate budget; stop scanning it.
        inflatedBytes = MAX_TOTAL_INFLATED_BYTES;
      }
    } else if (raw.length <= MAX_PDF_STREAM_BYTES
      && raw.length <= MAX_TOTAL_INFLATED_BYTES - inflatedBytes) {
      content = raw.toString('latin1');
      inflatedBytes += raw.length;
    } else {
      inflatedBytes = MAX_TOTAL_INFLATED_BYTES;
    }
    if (content) {
      for (const line of textOperators(content)) {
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

function textOperators(content) {
  const out = [];
  for (const m of content.matchAll(/\[((?:\\.|[^\]\\])*)\]\s*TJ/g)) {
    const parts = [...m[1].matchAll(/\(((?:\\.|[^\\)])*)\)/g)].map((p) => decodePdfString(p[1]));
    out.push(parts.join(''));
  }
  for (const m of content.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
    out.push(decodePdfString(m[1]));
  }
  return out.filter((s) => s.trim() !== '');
}

function decodePdfString(s) {
  return s
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\([()\\])/g, '$1');
}

function countLetters(text) {
  return (text.match(/[A-Za-z0-9\u0900-\u097F]/g) ?? []).length;
}

function probe(cmd, args) {
  return capture(cmd, args, 5000).then((r) => r.code === 0);
}

/**
 * Runs a command and collects its output. Resolves with code -1 when the command is missing.
 * @param {string} cmd
 * @param {string[]} args
 * @param {number} [timeoutMs=5000]
 * @returns {Promise<{ code: number, stdout: string, stderr: string }>}
 */
function capture(cmd, args, timeoutMs = 5000) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let child;
    let outputExceeded = false;
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    try {
      child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch {
      resolve({ code: -1, stdout, stderr: 'spawn failed' });
      return;
    }
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    let stdoutBytes = 0;
    let stderrBytes = 0;
    child.stdout.on('data', (d) => {
      if (outputExceeded) return;
      const remaining = MAX_PROCESS_STDOUT_BYTES - stdoutBytes;
      if (d.length > remaining) {
        stdout += d.subarray(0, Math.max(0, remaining)).toString('utf8');
        outputExceeded = true;
        child.kill('SIGKILL');
      } else stdout += d.toString('utf8');
      stdoutBytes += d.length;
    });
    child.stderr.on('data', (d) => {
      if (outputExceeded) return;
      const remaining = MAX_PROCESS_STDERR_BYTES - stderrBytes;
      if (d.length > remaining) {
        stderr += d.subarray(0, Math.max(0, remaining)).toString('utf8');
        outputExceeded = true;
        child.kill('SIGKILL');
      } else stderr += d.toString('utf8');
      stderrBytes += d.length;
    });
    child.on('error', () => finish({ code: -1, stdout, stderr: outputExceeded ? 'Process output limit exceeded.' : stderr }));
    child.on('close', (code) => finish({
      code: outputExceeded ? -1 : (code ?? -1),
      stdout,
      stderr: outputExceeded ? 'Process output limit exceeded.' : stderr,
    }));
  });
}
