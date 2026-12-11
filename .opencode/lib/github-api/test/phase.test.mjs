// Plain node:test suite (no dependencies): node --test test
// Verifies the pure parsing/merge helpers used by the ghx phase builders.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mergeReadmeContent,
  parseBuglist,
  parseConcepts,
  parseExpertScores,
  parseJuiceGaps,
  parseScoringTable,
  parseWinner,
  README_START,
  README_END,
} from '../dist/phase.js';

test('mergeReadmeContent creates a block for a missing README', () => {
  const merged = mergeReadmeContent(null, 'My game');
  assert.equal(merged, `${README_START}\nMy game\n${README_END}\n`);
});

test('mergeReadmeContent appends when no markers exist', () => {
  const merged = mergeReadmeContent('# Repo\n', 'My game');
  assert.match(merged, /^# Repo\n\n<!-- GAMEOTRON:DESCRIPTION:START -->\nMy game\n<!-- GAMEOTRON:DESCRIPTION:END -->\n$/);
});

test('mergeReadmeContent replaces the block and keeps outer content', () => {
  const current = `# Repo\n\n${README_START}\nold text\n${README_END}\n\nFooter\n`;
  const merged = mergeReadmeContent(current, 'new text');
  assert.equal(merged, `# Repo\n\n${README_START}\nnew text\n${README_END}\n\nFooter\n`);
});

test('mergeReadmeContent is idempotent', () => {
  const once = mergeReadmeContent('# Repo\n', 'same');
  const twice = mergeReadmeContent(once, 'same');
  assert.equal(once, twice);
});

test('parseConcepts reads numbered lines and hook prefix', () => {
  const text = ['THEME: x', '', '1. Sleigh Drift Derby: a racer', '2. Present Panic: a launcher', ''].join('\n');
  const concepts = parseConcepts(text);
  assert.equal(concepts.length, 2);
  assert.equal(concepts[0].n, 1);
  assert.equal(concepts[0].hookLine, 'Sleigh Drift Derby');
});

test('parseExpertScores reads all three scores and notes', () => {
  const text = [
    'CONCEPT #1',
    'HOOK: 5',
    'TOUCH-FRIENDLINESS: 4',
    'THEME INTEGRATION: 3',
    'EXPERT NOTES: Solid hook.',
    '',
    'CONCEPT #2',
    'HOOK: 2',
    'TOUCH-FRIENDLINESS: 2',
    'THEME INTEGRATION: 1',
    'EXPERT NOTES: Weak.',
  ].join('\n');
  const scores = parseExpertScores(text);
  assert.deepEqual(scores[1], { hook: 5, touch: 4, theme: 3, notes: 'Solid hook.' });
  assert.equal(scores[2].hook, 2);
});

test('parseScoringTable and parseWinner', () => {
  const text = [
    '| Concept | Hook | Touch | Theme | Total | Rank |',
    '|---------|------|-------|-------|-------|------|',
    '| #1  Sleigh Drift | 5 | 5 | 5 | 5.00 | 1 |',
    '| #20 Mad Party    | 4 | 2 | 5 | 3.95 | 10 |',
    '',
    'WINNING CONCEPT: #1',
  ].join('\n');
  const rows = parseScoringTable(text);
  assert.deepEqual(rows[1], { total: 5, rank: 1 });
  assert.deepEqual(rows[20], { total: 3.95, rank: 10 });
  assert.equal(parseWinner(text), 1);
});

test('parseBuglist groups blocks and ignores FIXED BUGS', () => {
  const text = [
    'Header',
    '[HIGH] Music silent: details',
    '   Location: index.html:1',
    '[LOW] Typo: details',
    'FIXED BUGS:',
    '[CRITICAL] Already fixed',
  ].join('\n');
  const bugs = parseBuglist(text);
  assert.equal(bugs.length, 2);
  assert.equal(bugs[0].severity, 'HIGH');
  assert.equal(bugs[0].title, '[HIGH] Music silent: details');
  assert.match(bugs[0].block, /Location: index\.html:1/);
  assert.equal(bugs[1].severity, 'LOW');
});

test('parseJuiceGaps accepts array and {gaps} shape', () => {
  assert.deepEqual(parseJuiceGaps('[{"title":"a","body":"b"}]'), [{ title: 'a', body: 'b' }]);
  assert.deepEqual(parseJuiceGaps('{"gaps":[{"title":"c"}]}'), [{ title: 'c', body: '' }]);
});
