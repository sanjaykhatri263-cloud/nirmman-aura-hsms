const SAFE_NAME = 'Sample Housing Society';
const SAFE_ADDRESS = 'Sample location, India';
const IDENTITY_FIELDS = ['registration_no', 'gstin', 'pan', 'upi_id', 'email', 'phone'];

export function assertPublicSafeSocietyConfig(society) {
  if (society.name !== SAFE_NAME) {
    throw new Error('Not publishing: public demo requires the synthetic society name in config/society.json.');
  }
  if (society.address !== SAFE_ADDRESS) {
    throw new Error('Not publishing: public demo requires the synthetic sample address in config/society.json.');
  }
  for (const field of IDENTITY_FIELDS) {
    if (society[field]) {
      throw new Error(`Not publishing: config/society.json contains a non-empty customer identity field: ${field}.`);
    }
  }
  return true;
}
