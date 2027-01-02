import { describe, expect, it } from 'vitest';
import { parseTargetRelease } from './updater';

const digest = 'a'.repeat(64);
const sha = 'b'.repeat(40);
const release = (overrides: Record<string, string> = {}) => ({
  tag_name: 'target-latest',
  body: Object.entries({
    branch: 'main',
    sha,
    runNumber: '114',
    builtAt: '2027-01-02T07:00:00Z',
    sha256: digest,
    assetUrl: 'https://github.com/som76377-alt/Target/releases/download/target-build-114/Target-114-bbbbbbb.zip',
    ...overrides
  }).map(([key, value]) => `${key}=${value}`).join('\n')
});

describe('Target updater release selection', () => {
  it('accepts the newest verified build when its monotonic build number is higher', () => {
    expect(parseTargetRelease(release(), 113, 'c'.repeat(40))?.runNumber).toBe(114);
  });

  it('does not offer the installed build or an older build', () => {
    expect(parseTargetRelease(release(), 114, 'c'.repeat(40))).toBeNull();
    expect(parseTargetRelease(release({ runNumber: '112' }), 113, 'c'.repeat(40))).toBeNull();
  });

  it('rejects an asset URL outside the repository immutable-release path', () => {
    expect(parseTargetRelease(release({
      assetUrl: 'https://example.com/Target-114.zip'
    }), 113, 'c'.repeat(40))).toBeNull();
  });

  it('rejects missing checksums, malformed SHAs, and malformed build numbers', () => {
    expect(parseTargetRelease(release({ sha256: 'bad' }), 113, 'c'.repeat(40))).toBeNull();
    expect(parseTargetRelease(release({ sha: 'bad' }), 113, 'c'.repeat(40))).toBeNull();
    expect(parseTargetRelease(release({ runNumber: 'not-a-number' }), 113, 'c'.repeat(40))).toBeNull();
  });
});
