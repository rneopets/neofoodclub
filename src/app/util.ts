import { format, addDays, formatDistanceStrict, formatRelative } from 'date-fns';
import { toZonedTime, format as formatTz } from 'date-fns-tz';
import Cookies from 'universal-cookie';

// Removed useColorModeValue import - now using Chakra's built-in semantic tokens
import {
  LogitProbabilityData,
  RoundCalculationResult,
  PayoutTables,
  ProbabilityData,
  RoundState,
} from '../types';
import { Bet, BetAmount, BetValues, OddsData, ProbabilitiesData } from '../types/bets';

import { BET_AMOUNT_DEFAULT, BET_AMOUNT_MAX, BET_AMOUNT_MIN, BET_WIN_MAX } from './constants';
import {
  calculateArenaRatios,
  calculatePayoutTables,
  computePirateFAs,
  computePiratesBinary,
  computeLegacyProbabilities,
  computeLogitProbabilities,
  makeEmpty,
} from './maths';
import {
  wasmAmountsHashToBetAmounts,
  wasmBetAmountsToAmountsHash,
  wasmBetsHashToIndices,
  wasmBetsIndicesToHash,
  canHashBetAmounts,
} from './wasmMath';

type RoundDataState = Pick<RoundState, 'roundData'>;

export function generateRandomIntegerInRange(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function generateRandomPirateIndex(): number {
  return generateRandomIntegerInRange(1, 4);
}

// Decodes a bets-hash fragment into a 1-indexed sparse array (index 0
// unused), matching the shape parseBetUrl expects. Delegates the actual
// encoding to the wasm engine (math::bets_hash_to_bet_indices) - note this
// drops an all-zero 5-tuple embedded between real bets (positions compact),
// unlike the old hand-rolled decoder which preserved every slot. Throws on
// a malformed hash (bytes outside a-y) instead of silently stripping bad
// characters - callers must catch and fall back to empty bets.
function parseBets(betString: string): number[][] {
  const flat = wasmBetsHashToIndices(betString);
  const result: number[][] = [];
  for (let i = 0; i * 5 < flat.length; i++) {
    result[i + 1] = flat.slice(i * 5, i * 5 + 5);
  }
  return result;
}

// Decodes an amounts-hash fragment into a 1-indexed Map, matching the shape
// parseBetUrl expects. An invalid/negative decoded value becomes
// BET_AMOUNT_DEFAULT (Rust's None), not a raw negative number. Throws on a
// malformed hash (wrong length or non-alphabetic characters).
function parseBetAmounts(betAmountsString: string): BetAmount {
  const amounts = wasmAmountsHashToBetAmounts(betAmountsString, BET_AMOUNT_DEFAULT);
  return amounts.reduce((t: BetAmount, e, r) => {
    t.set(r + 1, e);
    return t;
  }, new Map<number, number>());
}

interface ParsedBetUrl {
  round: number;
  bets: Bet;
  betAmounts: BetAmount;
}

export function parseBetUrl(url: string): ParsedBetUrl {
  const urlParams = new URLSearchParams(url);

  // Initialize with empty Maps to ensure we always have the correct types
  const bets: Bet = new Map<number, number[]>();
  const betAmounts: BetAmount = new Map<number, number>();

  // temp variables for parsing
  let tempBets: number[][] = [];
  let tempBetAmounts = new Map<number, number>();

  // parse Bets
  const bet = urlParams.get('b');
  if (bet !== null) {
    try {
      tempBets = parseBets(bet);
    } catch {
      // malformed hash (e.g. characters outside a-y) - fall back to empty bets
      tempBets = [];
    }
  }

  // parse Bet Amounts
  const amounts = urlParams.get('a');
  if (amounts !== null && amounts !== '') {
    try {
      tempBetAmounts = parseBetAmounts(amounts);
    } catch {
      // malformed hash (wrong length or non-alphabetic characters)
      tempBetAmounts = new Map<number, number>();
    }
  }

  // force data if none exists for bets and amounts alike
  // allow up to 15 bets
  const amountOfBets =
    Math.max(Object.keys(tempBets).length, tempBetAmounts.size, 10) > 10 ? 15 : 10;
  for (let index = 1; index <= amountOfBets; index++) {
    bets.set(index, tempBets[index] || makeEmpty(5));
    betAmounts.set(index, tempBetAmounts.get(index) || BET_AMOUNT_DEFAULT);
  }

  const round = Number(urlParams.get('round')) || 0;

  return {
    round,
    bets,
    betAmounts,
  };
}

function makeBetsUrl(bets: number[][]): string {
  const flat = Object.keys(bets)
    .sort((t, e) => Number(t) - Number(e))
    .map(t => bets[Number(t)])
    .reduce<number[]>((t, e) => {
      if (e) {
        t.push(...e);
      }
      return t;
    }, []);
  return wasmBetsIndicesToHash(flat);
}

function makeBetAmountsUrl(betAmounts: number[]): string {
  return wasmBetAmountsToAmountsHash(betAmounts);
}

export function displayAsPercent(value: number, decimals?: number): string {
  if (value === undefined) {
    return '0%';
  }
  if (decimals === undefined) {
    return `${100 * value}%`;
  }
  return `${(100 * value).toFixed(decimals)}%`;
}

function smartPercentDecimals(pct: number): number {
  return Math.ceil(-Math.log10(Math.abs(pct)));
}

export function displayAsPercentSmart(value: number): string {
  if (value === undefined || value === 0) {
    return '0%';
  }
  const pct = value * 100;
  return `${pct.toFixed(Math.max(3, smartPercentDecimals(pct)))}%`;
}

export function getMaxSmartPercentDecimals(values: number[], minDecimals = 3): number {
  let max = minDecimals;
  for (const value of values) {
    if (value === undefined || value === 0) {
      continue;
    }
    max = Math.max(max, smartPercentDecimals(value * 100));
  }
  return max;
}

export function displayAsPlusMinus(value: number): string {
  return `${value > 0 ? '+' : ''}${value}`;
}

function calculateMaxBet(baseMaxBet: number, round: number): number {
  return baseMaxBet + 2 * round;
}

export function calculateBaseMaxBet(maxBet: number, round: number): number {
  return maxBet - 2 * round;
}

export function getMaxBet(currentSelectedRound: number): number {
  const cookies = new Cookies();
  const isLocked = getMaxBetLocked();

  if (isLocked) {
    // When locked, use the stored locked value
    const lockedMaxBet = cookies.get('lockedMaxBet');
    if (lockedMaxBet !== undefined && lockedMaxBet !== null) {
      const value = parseInt(lockedMaxBet);
      if (value >= BET_AMOUNT_MIN) {
        return Math.min(BET_AMOUNT_MAX, value);
      }
    }
  }

  // When unlocked or no locked value, use the base calculation
  const baseMaxBet = cookies.get('baseMaxBet');

  // If no cookie is set, return BET_AMOUNT_DEFAULT (no max bet)
  if (baseMaxBet === undefined || baseMaxBet === null) {
    return BET_AMOUNT_DEFAULT;
  }

  const value = calculateMaxBet(parseInt(baseMaxBet), currentSelectedRound);

  if (value < BET_AMOUNT_MIN) {
    return BET_AMOUNT_DEFAULT;
  }

  return Math.min(BET_AMOUNT_MAX, value);
}

export function getTableMode(): string {
  return getCookieOption('tableMode', ['normal', 'dropdown'] as const, 'normal');
}

export const BET_SET_POSITIONS = ['above', 'below', 'left', 'right'] as const;
export type BetSetPosition = (typeof BET_SET_POSITIONS)[number];

export function getBetSetPosition(): BetSetPosition {
  return getCookieOption('betSetPosition', BET_SET_POSITIONS, 'below');
}

export const BET_GENERATION_MAX_BET_MODES = ['capped', 'uncapped'] as const;
export type BetGenerationMaxBetMode = (typeof BET_GENERATION_MAX_BET_MODES)[number];

export function getBetGenerationMaxBetMode(): BetGenerationMaxBetMode {
  return getCookieOption('betGenerationMaxBetMode', BET_GENERATION_MAX_BET_MODES, 'capped');
}

function getCookieOption<const T extends readonly string[]>(
  key: string,
  validOptions: T,
  defaultValue: T[number],
): T[number] {
  const cookies = new Cookies();
  const value = cookies.get(key);
  return validOptions.includes(value) ? value : defaultValue;
}

function getBooleanCookie(key: string, defaultValue: boolean = false): boolean {
  const cookies = new Cookies();
  const value = cookies.get(key);
  if (value === undefined || value === null) {
    return defaultValue;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const lower = value.toLowerCase();
    if (lower === 'true') {
      return true;
    }
    if (lower === 'false') {
      return false;
    }
  }
  if (typeof value === 'number') {
    return value !== 0;
  }
  return defaultValue;
}

export function getBigBrainMode(): boolean {
  return getBooleanCookie('bigBrainMode', true);
}

export function getFaDetailsMode(): boolean {
  return getBooleanCookie('faDetailsMode');
}

export function getCustomOddsMode(): boolean {
  return getBooleanCookie('customOddsMode');
}

export function getOddsTimelineMode(): boolean {
  return getBooleanCookie('oddsTimelineMode');
}

export function getOdds(roundState?: RoundState | Partial<RoundState>): OddsData {
  // the odds we will use for things.
  // basically this just checks if the custom mode is on or not, and grabs the proper one.
  // returns the current round odds if there are no custom odds
  const odds = roundState?.roundData?.currentOdds ?? [];
  if (roundState?.advanced?.bigBrain && roundState?.advanced?.customOddsMode) {
    return roundState?.customOdds ?? odds;
  }
  return odds;
}

export function getUseWebDomain(): boolean {
  return getBooleanCookie('useWebDomain');
}

export function getStickyPlaceBetButtons(): boolean {
  return getBooleanCookie('stickyPlaceBetButtons', true);
}

export function getMaxBetLocked(): boolean {
  return getBooleanCookie('maxBetLocked');
}

export function getUseLogitModel(): boolean {
  return getBooleanCookie('useLogitModel');
}

export function isValidRound(roundState?: RoundDataState): boolean {
  return !!(roundState && roundState?.roundData?.round && roundState?.roundData?.pirates?.[0]?.[0]);
}

export function anyBetsExist(betsObject?: Bet): boolean {
  if (!betsObject) {
    return false;
  }

  return Array.from(betsObject.values()).some(pirates => pirates.some(index => index > 0));
}

export function anyBetAmountsExist(betAmountsObject?: BetAmount): boolean {
  if (!betAmountsObject) {
    return false;
  }

  return Array.from(betAmountsObject.values()).some(amount => amount > 0);
}

export function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function makeBetURL(
  roundNumber: number,
  bets?: Bet,
  betAmounts?: BetAmount,
  includeBetAmounts: boolean = false,
): string {
  let url = `/#round=${roundNumber}`;
  const anyBets = anyBetsExist(bets);

  if (anyBets) {
    // Extract bet values using Array.from
    const betsValues = Array.from(bets!.values());
    const b = makeBetsUrl(betsValues);
    url += `&b=${b}`;
  }

  if (anyBets && includeBetAmounts && anyBetAmountsExist(betAmounts) && betAmounts) {
    // Extract bet amount values using Array.from
    const betAmountsValues = Array.from(betAmounts.values());
    // An amount over BET_AMOUNT_HASH_MAX can't be hashed. Leave the amounts out of the URL
    // entirely (rather than send a wrong or partial hash); the bets still go in.
    if (canHashBetAmounts(betAmountsValues)) {
      const a = makeBetAmountsUrl(betAmountsValues);
      url += `&a=${a}`;
    }
  }

  return url;
}

export function calculateRoundOverPercentage(roundState?: RoundDataState): number {
  const roundStart = roundState?.roundData.start;

  if (roundStart === undefined) {
    return 0;
  }

  const now = new Date();
  const start = new Date(roundStart);
  const end = addDays(start, 1);
  const totalMillisInRange = end.getTime() - start.getTime();
  const elapsedMillis = now.getTime() - start.getTime();
  return Math.max(0, Math.min(100, 100 * (elapsedMillis / totalMillisInRange)));
}

function makeEmptyMap<K = number, V = unknown>(
  length: number,
  valueFactory: (index: number) => V,
): Map<K, V> {
  return new Map(Array.from({ length }, (_, i) => [(i + 1) as unknown as K, valueFactory(i)]));
}

export function makeEmptyBets(length: number): Bet {
  return makeEmptyMap(length, () => makeEmpty(5));
}

export function makeEmptyBetAmounts(length: number): BetAmount {
  return makeEmptyMap(length, () => BET_AMOUNT_DEFAULT);
}

export function shuffleArray<T>(array: T[]): void {
  // shuffles the array in-place
  // from https://stackoverflow.com/a/12646864
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [array[i], array[j]] = [array[j] as T, array[i] as T];
  }
}

export function determineBetAmount(maxBet: number, betCap: number): number {
  // here we will determine a foolproof way to consistently give a bet amount to bets when generated

  // maxBet is the user-set max bet amount for a round.
  // betCap is the highest bet amount for a bet (1,000,000 / odds + 1) // (the +1 is so we cross the 1M line)

  // first, determine if there IS a max bet set. If not, just return BET_AMOUNT_DEFAULT.
  if (maxBet < BET_AMOUNT_MIN) {
    return BET_AMOUNT_DEFAULT;
  }

  // if we've made it this far,
  // we must go with the smallest of maxBet, betCap, or BET_AMOUNT_MAX
  return Math.min(maxBet, betCap, BET_AMOUNT_MAX);
}

export function amountAbbreviation(value: number): string {
  if (Math.abs(value) >= 1000000) {
    return `${value / 1000000}M`;
  }
  if (Math.abs(value) >= 1000) {
    return `${value / 1000}k`;
  }
  return value.toString();
}

export function sortedIndices(arr: number[]): number[] {
  // returns the indices of the sorted array in least to greatest value
  // in: [3,4,1,2]
  // out:[2,3,0,1]
  // from https://stackoverflow.com/a/54323161
  return arr
    .map((val, ind) => ({ ind, val }))
    .sort((a, b) => (a.val > b.val ? 1 : a.val === b.val ? 0 : -1))
    .map(obj => obj.ind);
}

function getProbs(
  roundState: RoundState,
  legacyProbs: ProbabilityData,
  logitProbs: LogitProbabilityData,
): ProbabilitiesData {
  // returns the current round probs if there are no custom probs
  if (
    roundState.advanced.bigBrain &&
    roundState.advanced.customOddsMode &&
    roundState.customProbs !== null
  ) {
    return roundState.customProbs;
  }
  if (roundState.advanced.useLogitModel) {
    return logitProbs.used;
  }
  return legacyProbs.used;
}

export function makeBetValues(
  bets: Bet,
  betAmounts: BetAmount,
  odds: OddsData,
  probabilities: ProbabilitiesData,
): BetValues {
  const betOdds = new Map<number, number>();
  const betPayoffs = new Map<number, number>();
  const betProbabilities = new Map<number, number>();
  const betExpectedRatios = new Map<number, number>();
  const betNetExpected = new Map<number, number>();
  const betMaxBets = new Map<number, number>();
  const betBinaries = new Map<number, number>();

  for (let betIndex = 1; betIndex <= bets.size; betIndex++) {
    const bet = bets.get(betIndex) ?? makeEmpty(5);
    const binary = computePiratesBinary(bet);
    betBinaries.set(betIndex, binary);

    let oddsProduct = 1;
    let probProduct = 1;

    if (binary > 0) {
      for (let arenaIndex = 0; arenaIndex < 5; arenaIndex++) {
        const pirateIndex = bet[arenaIndex] ?? 0;
        if (pirateIndex > 0) {
          oddsProduct *= odds[arenaIndex]?.[pirateIndex] ?? 1;
          probProduct *= probabilities[arenaIndex]?.[pirateIndex] ?? 1;
        }
      }
    } else {
      oddsProduct = 0;
      probProduct = 0;
    }

    const amount = betAmounts.get(betIndex) ?? BET_AMOUNT_DEFAULT;
    const payoff = Math.min(BET_WIN_MAX, amount * oddsProduct);

    betOdds.set(betIndex, oddsProduct);
    betProbabilities.set(betIndex, probProduct);
    betPayoffs.set(betIndex, payoff);
    betExpectedRatios.set(betIndex, oddsProduct * probProduct);
    betNetExpected.set(betIndex, payoff * probProduct - amount);
    betMaxBets.set(betIndex, Math.floor(BET_WIN_MAX / (oddsProduct || 1)));
  }

  return {
    betOdds,
    betPayoffs,
    betProbabilities,
    betExpectedRatios,
    betNetExpected,
    betMaxBets,
    betBinaries,
  };
}

export function calculateRoundData(
  roundState?: RoundState,
  bets?: Bet,
  betAmounts?: BetAmount,
): RoundCalculationResult {
  // calculates all of the round's mathy data for visualization purposes.
  let calculated = false;
  let legacyProbabilities: ProbabilityData = {
    min: [],
    std: [],
    max: [],
    used: [],
  };
  let logitProbabilities: LogitProbabilityData = {
    prob: [],
    used: [],
  };
  let usedProbabilities: ProbabilitiesData = [];
  let pirateFAs: Map<number, number[][]> = new Map();
  let arenaRatios: number[] = [];
  let betOdds: Map<number, number> = new Map();
  let betPayoffs: Map<number, number> = new Map();
  let betProbabilities: Map<number, number> = new Map();
  let betExpectedRatios: Map<number, number> = new Map();
  let betNetExpected: Map<number, number> = new Map();
  let betMaxBets: Map<number, number> = new Map();
  let betBinaries: Map<number, number> = new Map();
  let payoutTables: PayoutTables = { odds: [], winnings: [] };
  let winningBetBinary = 0;

  // for payouttable + charts:
  let totalBetAmounts = 0;
  let totalBetExpectedRatios = 0;
  let totalBetNetExpected = 0;
  let totalWinningPayoff = 0;
  let totalWinningOdds = 0;
  let totalEnabledBets = 0;

  const odds = getOdds(roundState);
  if (isValidRound(roundState) && odds && bets && betAmounts) {
    if (roundState && roundState.roundData) {
      const effectiveRoundData =
        odds !== roundState.roundData.currentOdds
          ? { ...roundState.roundData, currentOdds: odds }
          : roundState.roundData;
      legacyProbabilities = computeLegacyProbabilities(effectiveRoundData);
      logitProbabilities = computeLogitProbabilities(effectiveRoundData);
      usedProbabilities = getProbs(roundState, legacyProbabilities, logitProbabilities);

      pirateFAs = computePirateFAs(roundState.roundData);
      arenaRatios = calculateArenaRatios(odds);
      winningBetBinary = computePiratesBinary(roundState.roundData.winners ?? makeEmpty(5));

      // keep the "cache" of bet data up to date
      const values = makeBetValues(bets, betAmounts, odds, usedProbabilities);

      betOdds = values.betOdds;
      betPayoffs = values.betPayoffs;
      betProbabilities = values.betProbabilities;
      betExpectedRatios = values.betExpectedRatios;
      betNetExpected = values.betNetExpected;
      betMaxBets = values.betMaxBets;
      betBinaries = values.betBinaries;

      for (const betKey of bets.keys()) {
        const betBinary = betBinaries.get(betKey) ?? 0;
        if (betBinary > 0) {
          totalEnabledBets += 1;
          // For amounts, we need to take the first value from the array
          const amount = betAmounts.get(betKey) as number;
          totalBetAmounts += amount;
          totalBetExpectedRatios += betExpectedRatios.get(betKey) as number;
          totalBetNetExpected += betNetExpected.get(betKey) as number;
          if ((winningBetBinary & betBinary) === betBinary) {
            // bet won
            totalWinningOdds += betOdds.get(betKey) as number;
            totalWinningPayoff += Math.min((betOdds.get(betKey) as number) * amount, BET_WIN_MAX);
          }
        }
      }

      // for charts
      payoutTables = calculatePayoutTables(bets, usedProbabilities, betOdds, betPayoffs);

      calculated = true;
    }
  }

  return {
    calculated,
    legacyProbabilities,
    logitProbabilities,
    usedProbabilities,
    pirateFAs,
    arenaRatios,
    betOdds,
    betPayoffs,
    betProbabilities,
    betExpectedRatios,
    betNetExpected,
    betMaxBets,
    betBinaries,
    odds,
    payoutTables,
    winningBetBinary,
    totalBetAmounts,
    totalBetExpectedRatios,
    totalBetNetExpected,
    totalWinningPayoff,
    totalWinningOdds,
    totalEnabledBets,
  };
}

// DateFormatter utility to replace react-moment
export function formatDate(
  date: string | Date | number,
  options: {
    format?: string;
    fromNow?: boolean;
    toNow?: boolean;
    calendar?: boolean;
    withTitle?: boolean;
    titleFormat?: string;
    tz?: string;
  } = {},
): string {
  const { format: formatStr, fromNow, toNow, calendar, tz = 'America/Los_Angeles' } = options;

  if (!date) {
    return '';
  }

  const dateObj = new Date(date);

  // Convert to timezone if specified
  const zonedDate = tz ? toZonedTime(dateObj, tz) : dateObj;

  // Return formatted date based on options
  if (fromNow) {
    return formatDistanceStrict(dateObj, new Date(), { addSuffix: true });
  } else if (toNow) {
    return formatDistanceStrict(dateObj, new Date(), { addSuffix: false });
  } else if (calendar) {
    return formatRelative(dateObj, new Date());
  } else if (formatStr) {
    const dateFnsFormat = convertMomentToDateFnsFormat(formatStr);
    return tz
      ? formatTz(zonedDate, dateFnsFormat, { timeZone: tz })
      : format(zonedDate, dateFnsFormat);
  }

  // Default format
  return format(zonedDate, 'yyyy-MM-dd HH:mm:ss');
}

// Helper function to convert moment.js format strings to date-fns format
function convertMomentToDateFnsFormat(momentFormat: string): string {
  return momentFormat
    .replace(/YYYY/g, 'yyyy')
    .replace(/DD/g, 'dd') // Two-digit day first
    .replace(/Do/g, 'do') // Ordinal day second
    .replace(/D/g, 'd') // Single day last
    .replace(/dddd/g, 'EEEE')
    .replace(/MM/g, 'MM')
    .replace(/MMMM/g, 'MMMM')
    .replace(/MMM/g, 'MMM')
    .replace(/HH/g, 'HH')
    .replace(/mm/g, 'mm')
    .replace(/ss/g, 'ss')
    .replace(/A/g, 'a')
    .replace(/LLL/g, 'MMM d, yyyy h:mm a')
    .replace(/LTS/g, 'h:mm:ss a')
    .replace(/llll/g, 'EEE, MMM d, yyyy h:mm a')
    .replace(/\[([^\]]+)\]/g, "'$1'"); // Convert [NST] to 'NST'
}

/**
 * Helper functions for array operations to avoid inline callbacks
 */

/**
 * Cartesian product of arrays
 * @param arrays Arrays to compute product of
 * @returns Cartesian product array
 */
export function cartesianProduct<T>(...arrays: T[][]): T[][] {
  return arrays.reduce(
    (acc: T[][], current: T[]) =>
      acc.flatMap((item: T[]) => current.map((value: T) => [...item, value])),
    [[]],
  );
}

export interface CalculateBetMapsOptions {
  /**
   * When true, also computes `pirateCombos` using probabilities + maxBet.
   * When false, `pirateCombos` will be empty (but `betOdds` and `betCaps` are still computed).
   */
  includePirateCombos?: boolean;
}

/**
 * Pure helper to compute bet odds/caps (and optionally a score map) for a given set of pirate choices.
 *
 * Notes:
 * - Odds/prob arrays in this app are treated as 1-indexed (0 is "clear"/no pirate).
 * - `maxBet` is only used when `includePirateCombos` is true.
 */
export function calculateBetMaps(
  pirateChoices: number[][],
  odds: OddsData,
  probabilities: ProbabilitiesData | null,
  maxBet: number,
  options: CalculateBetMapsOptions = {},
): {
  betCaps: Map<number, number>;
  betOdds: Map<number, number>;
  pirateCombos: Map<number, number>;
} {
  const betCaps: Map<number, number> = new Map();
  const betOdds: Map<number, number> = new Map();
  const pirateCombos: Map<number, number> = new Map();

  if (!odds || odds.length === 0) {
    return { betCaps, betOdds, pirateCombos };
  }

  const includePirateCombos = options.includePirateCombos === true;

  // Hoist repeated lookups out of the hot loop.
  const odds0 = odds[0] ?? [];
  const odds1 = odds[1] ?? [];
  const odds2 = odds[2] ?? [];
  const odds3 = odds[3] ?? [];
  const odds4 = odds[4] ?? [];

  const probs0 = probabilities?.[0] ?? [];
  const probs1 = probabilities?.[1] ?? [];
  const probs2 = probabilities?.[2] ?? [];
  const probs3 = probabilities?.[3] ?? [];
  const probs4 = probabilities?.[4] ?? [];

  for (const p of cartesianProduct(...pirateChoices)) {
    const betBinary = computePiratesBinary(p);
    if (betBinary === 0) {
      continue;
    }

    const [a, b, c, d, e] = p;
    const pirateA = a ?? 0;
    const pirateB = b ?? 0;
    const pirateC = c ?? 0;
    const pirateD = d ?? 0;
    const pirateE = e ?? 0;

    const totalOdds =
      (pirateA === 0 ? 1 : (odds0[pirateA] ?? 1)) *
      (pirateB === 0 ? 1 : (odds1[pirateB] ?? 1)) *
      (pirateC === 0 ? 1 : (odds2[pirateC] ?? 1)) *
      (pirateD === 0 ? 1 : (odds3[pirateD] ?? 1)) *
      (pirateE === 0 ? 1 : (odds4[pirateE] ?? 1));

    if (totalOdds === 0) {
      continue;
    }

    const betCap = Math.ceil(1_000_000 / totalOdds);
    betCaps.set(betBinary, betCap);
    betOdds.set(betBinary, totalOdds);

    if (!includePirateCombos) {
      continue;
    }

    const winChance =
      (pirateA === 0 ? 1 : (probs0[pirateA] ?? 0)) *
      (pirateB === 0 ? 1 : (probs1[pirateB] ?? 0)) *
      (pirateC === 0 ? 1 : (probs2[pirateC] ?? 0)) *
      (pirateD === 0 ? 1 : (probs3[pirateD] ?? 0)) *
      (pirateE === 0 ? 1 : (probs4[pirateE] ?? 0));

    if (maxBet > 0) {
      const maxCap = Math.min(betCap, maxBet);
      const winnings = Math.min(maxBet * totalOdds, 1_000_000);
      pirateCombos.set(betBinary, ((winChance * winnings) / maxCap - 1) * maxCap);
    } else {
      pirateCombos.set(betBinary, totalOdds * winChance);
    }
  }

  return { betCaps, betOdds, pirateCombos };
}

/**
 * Count non-zero elements in an array
 * @param array Array to check
 * @returns Count of non-zero elements
 */
export function countNonZeroElements(array: number[]): number {
  return array.reduce((count, value) => count + (value !== 0 ? 1 : 0), 0);
}
