import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

describe('questsApi authentication regression', () => {
  it('passes authenticated: true on all Treasure Hunt questsApi calls', () => {
    const questsTsPath = path.resolve(
      import.meta.dirname,
      '..',
      'services',
      'quests.ts'
    );
    const source = fs.readFileSync(questsTsPath, 'utf8');
    const calls = source.split('apiRequest<').slice(1);
    assert.equal(calls.length, 13, `Expected 13 apiRequest calls, found ${calls.length}`);
    for (const [idx, chunk] of calls.entries()) {
      const body = chunk.split(/\n  \},/)[0] ?? chunk;
      assert.match(
        body,
        /authenticated:\s*true/,
        `questsApi call #${idx + 1} is missing authenticated: true`
      );
    }
  });
});
