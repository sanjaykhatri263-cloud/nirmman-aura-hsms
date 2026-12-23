import { chmod, copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Copy the repository's initial society/rule configuration to durable storage once.
 * Existing customer configuration is never overwritten by a later code deployment.
 */
export async function bootstrapConfig({ sourceDir, targetDir }) {
  await mkdir(targetDir, { recursive: true, mode: 0o700 });
  const copied = [];
  const preserved = [];
  for (const name of ['society.json', 'rules.json']) {
    const source = join(sourceDir, name);
    const target = join(targetDir, name);
    try {
      await copyFile(source, target, 1); // COPYFILE_EXCL: never overwrite customer configuration
      await chmod(target, 0o600);
      copied.push(name);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      preserved.push(name);
    }
  }
  return { copied, preserved };
}
