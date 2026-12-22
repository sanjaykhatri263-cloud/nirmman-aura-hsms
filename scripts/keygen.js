#!/usr/bin/env node
/**
 * Prints a new master key. Put it in the server's environment or a secrets store, never in git.
 * The key protects every stored document and the receipt checks. Without it, the stored documents
 * cannot be opened, so keep an offline copy with the society's office records.
 */
import { generateMasterKey } from '../src/crypto.js';

process.stderr.write('Keep this key safe and keep an offline copy. Lost keys cannot be recovered.\n');
process.stdout.write(`HSMS_MASTER_KEY=${generateMasterKey()}\n`);
