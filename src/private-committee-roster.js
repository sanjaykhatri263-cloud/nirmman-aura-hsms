import { readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, sep } from 'node:path';

/**
 * Loads an optional committee roster from an operator-managed private file.
 * The file must resolve outside the source repository so personal records cannot
 * be added to a public checkout by mistake.
 */
export function loadPrivateCommitteeRoster(filePath, repositoryRoot) {
  if (!filePath) return [];

  const root = realpathSync(repositoryRoot);
  const file = realpathSync(filePath);
  const fromRoot = relative(root, file);
  const isInsideRepository = fromRoot === '' ||
    (fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot));
  if (isInsideRepository) {
    throw new Error('Refusing to import a committee roster from inside the source repository. Store it in a private external directory.');
  }

  const roster = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(roster) || roster.length > 150) {
    throw new Error('Private committee roster must be a JSON array containing no more than 150 records.');
  }

  const required = ['person_name', 'office_role', 'membership_kind', 'source_reference', 'note'];
  return roster.map((member, index) => {
    if (!member || typeof member !== 'object' || Array.isArray(member)) {
      throw new Error(`Private committee roster record ${index + 1} must be an object.`);
    }
    for (const field of required) {
      if (typeof member[field] !== 'string' || !member[field].trim()) {
        throw new Error(`Private committee roster record ${index + 1} needs a non-empty ${field}.`);
      }
    }
    return Object.fromEntries(required.map((field) => [field, member[field].trim()]));
  });
}
