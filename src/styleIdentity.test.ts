import { describe, expect, it } from 'vitest';
import manifest from '../public/style-identity.json';
import { styles } from './motion/types';

describe('official Eonara identities', () => {
  it('matches the portable manifest without changing stable IDs, order or categories', () => {
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.styles.map(({ previousName: _, ...s }) => s)).toEqual(styles);
    expect(styles.map(s => s.id)).toEqual(['ship','fisheye','visual','fisheye-visual','ship-visual',
      'codestyle','codestyle-visual','ink','book-writing','handwriting-pen','branches','web',
      'traumatizing-spider','constellation','orbit-360','message-thread','payments','map-journey','notifications']);
    expect(new Set(styles.map(s => s.name)).size).toBe(19);
    expect(manifest.styles.every(s => s.previousName && s.name !== s.previousName)).toBe(true);
  });
});
