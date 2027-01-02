import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

describe('gamesApi authentication regression', () => {
  it('passes authenticated: true on all 19 protected gamesApi calls', () => {
    const gamesTsPath = path.resolve(
      import.meta.dirname,
      '..',
      'services',
      'games.ts'
    );
    const source = fs.readFileSync(gamesTsPath, 'utf8');
    const calls = source.split('apiRequest<').slice(1);
    assert.equal(calls.length, 19, `Expected 19 apiRequest calls, found ${calls.length}`);
    for (const [idx, chunk] of calls.entries()) {
      const body = chunk.split(/\n  \},/)[0] ?? chunk;
      assert.match(
        body,
        /authenticated:\s*true/,
        `apiRequest call #${idx + 1} is missing authenticated: true`
      );
    }
  });
});
