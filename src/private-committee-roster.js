import { readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, sep } from 'node:path';

const OFFICE_ROLES = new Set(['PRESIDENT', 'SECRETARY', 'TREASURER', 'COMMITTEE_MEMBER']);
const MEMBERSHIP_KINDS = new Set(['OFFICE_BEARER', 'COMMITTEE_MEMBER', 'ELECTED_MEMBER', 'COOPTED_MEMBER']);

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

  return roster.map((member, index) => {
    if (!member || typeof member !== 'object' || Array.isArray(member)) {
      throw new Error(`Private committee roster record ${index + 1} must be an object.`);
    }
    const normalized = Object.fromEntries(
      ['person_name', 'office_role', 'membership_kind', 'source_reference', 'note']
        .map((field) => [field, typeof member[field] === 'string' ? member[field].trim() : '']),
    );
    if (normalized.person_name.length < 2 || normalized.person_name.length > 120) {
      throw new Error(`Private committee roster record ${index + 1} needs person_name between 2 and 120 characters.`);
    }
    if (!OFFICE_ROLES.has(normalized.office_role)) {
      throw new Error(`Private committee roster record ${index + 1} has an unsupported office_role.`);
    }
    if (!MEMBERSHIP_KINDS.has(normalized.membership_kind)) {
      throw new Error(`Private committee roster record ${index + 1} has an unsupported membership_kind.`);
    }
    if (normalized.source_reference.length < 4) {
      throw new Error(`Private committee roster record ${index + 1} needs source_reference of at least 4 characters.`);
    }
    if (normalized.note.length < 8) {
      throw new Error(`Private committee roster record ${index + 1} needs note of at least 8 characters.`);
    }
    return normalized;
  });
}
