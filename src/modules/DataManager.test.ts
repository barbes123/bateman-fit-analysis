import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataManager } from './DataManager';

const asciiHistogram = [
  '# ROOT TH1F test fixture',
  '# times are in seconds',
  'time counts error',
  '0.125 4 2',
  '0.375 0 0',
  '0.625 5 3',
].join('\n');

test('ASCII histogram parsing retains metadata, sorts bins, and derives errors when absent', () => {
  const parsed = DataManager.parseRootAscii(
    '# deterministic fixture\ncounts\n0, 9\n0.5; 4\n1.0 0',
    'fixture.csv',
    1
  );

  assert.equal(parsed.fileName, 'fixture.csv');
  assert.equal(parsed.sourceFormat, 'root-th1f-ascii');
  assert.equal(parsed.hasExplicitTime, true);
  assert.equal(parsed.totalPoints, 3);
  assert.equal(parsed.baseBinWidth, 0.5);
  assert.deepEqual(parsed.headerNotes, ['deterministic fixture', 'counts']);
  assert.deepEqual(parsed.bins.map(({ x, y, err, hasExplicitError }) => [Number(x.toFixed(12)), y, err, hasExplicitError]), [
    [0, 9, 3, false],
    [0.5, 4, 2, false],
    [1, 0, 1, false],
  ]);
  assert.ok(Object.isFrozen(parsed));
  assert.ok(Object.isFrozen(parsed.bins));
  assert.ok(parsed.bins.every(Object.isFrozen));
});

test('ASCII four-column input derives bin centers and preserves explicit errors', () => {
  const parsed = DataManager.parseRootAscii(
    '0 0.2 16 4\n0.2 0.4 0 0',
    'explicit-errors.dat',
    1
  );

  assert.equal(parsed.baseBinWidth, 0.2);
  assert.deepEqual(parsed.bins.map(({ x, y, err, hasExplicitError }) => [Number(x.toFixed(12)), y, err, hasExplicitError]), [
    [0.1, 16, 4, true],
    [0.3, 0, 1, true],
  ]);
});

test('ASCII single-column counts use the configured width and reject insufficient data', () => {
  const parsed = DataManager.parseRootAscii('5\n0\n8', 'counts.txt', 1, 0.25);

  assert.equal(parsed.hasExplicitTime, false);
  assert.deepEqual(parsed.bins.map(({ x, y, err, width }) => [x, y, err, width]), [
    [0.125, 5, Math.sqrt(5), 0.25],
    [0.375, 0, 1, 0.25],
    [0.625, 8, Math.sqrt(8), 0.25],
  ]);
  assert.throws(
    () => DataManager.parseRootAscii('# no counts here', 'empty.txt'),
    /Expected at least 2 numeric data lines/
  );
});

test('ASCII serialization can be parsed back without changing histogram counts or centers', () => {
  const original = DataManager.parseRootAscii(asciiHistogram, 'source.txt');
  const restored = DataManager.parseRootAscii(
    DataManager.serializeToRootAscii(original),
    'round-trip.txt'
  );

  assert.deepEqual(
    restored.bins.map(({ x, y }) => [x, y]),
    original.bins.map(({ x, y }) => [x, y])
  );
});
