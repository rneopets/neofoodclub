import { describe, expect, it } from 'vitest';

import type { RoundData } from '../../../../types';
import { buildOddsTimelineSegments } from '../OddsTimeline';

const START = '2026-01-01T00:00:00.000Z';
const T1 = '2026-01-01T01:00:00.000Z';
const T2 = '2026-01-01T02:00:00.000Z';

const ODDS_ROW = [0, 3, 4, 5, 6];

function makeRound(overrides: Partial<RoundData> = {}): RoundData {
  return {
    round: 1001,
    pirates: [
      [1, 2, 3, 4],
      [1, 2, 3, 4],
      [1, 2, 3, 4],
      [1, 2, 3, 4],
      [1, 2, 3, 4],
    ],
    openingOdds: [ODDS_ROW, [...ODDS_ROW], [...ODDS_ROW], [...ODDS_ROW], [...ODDS_ROW]],
    currentOdds: [ODDS_ROW, [...ODDS_ROW], [...ODDS_ROW], [...ODDS_ROW], [...ODDS_ROW]],
    foods: [[], [], [], [], []],
    ...overrides,
  };
}

describe('buildOddsTimelineSegments', () => {
  it('returns no segments when the round has no start time', () => {
    const segments = buildOddsTimelineSegments(makeRound(), 0, 0);

    expect(segments).toEqual([]);
  });

  it('returns no segments when opening odds are missing for the arena', () => {
    const segments = buildOddsTimelineSegments(makeRound({ openingOdds: [] }), 0, 0);

    expect(segments).toEqual([]);
  });

  it('returns a single full-width segment for a brand new round with no changes', () => {
    const segments = buildOddsTimelineSegments(makeRound({ start: START }), 0, 0);

    expect(segments).toEqual([{ odds: 3, percent: 100, timestamp: Date.parse(START) }]);
  });

  it("splits the timeline proportionally across that pirate's odds changes", () => {
    const roundData = makeRound({
      start: START,
      timestamp: T2,
      changes: [{ arena: 0, pirate: 1, old: 3, new: 5, t: T1 }],
    });

    const segments = buildOddsTimelineSegments(roundData, 0, 0);

    expect(segments).toEqual([
      { odds: 3, percent: 50, timestamp: Date.parse(START) },
      { odds: 5, percent: 50, timestamp: Date.parse(T1) },
    ]);
  });

  it('skips a change that repeats the current odds', () => {
    const roundData = makeRound({
      start: START,
      timestamp: T2,
      changes: [
        { arena: 0, pirate: 1, old: 3, new: 5, t: T1 },
        { arena: 0, pirate: 1, old: 5, new: 5, t: T2 },
      ],
    });

    const segments = buildOddsTimelineSegments(roundData, 0, 0);

    // The duplicate second change must not add a segment.
    expect(segments).toHaveLength(2);
    expect(segments[1]).toEqual({ odds: 5, percent: 50, timestamp: Date.parse(T1) });
  });

  it('ends the timeline at lastChange when this pirate has no changes of its own', () => {
    const roundData = makeRound({
      start: START,
      lastChange: T1,
      changes: [{ arena: 1, pirate: 2, old: 4, new: 8, t: T1 }],
    });

    const segments = buildOddsTimelineSegments(roundData, 0, 0);

    expect(segments).toEqual([{ odds: 3, percent: 100, timestamp: Date.parse(START) }]);
  });
});
