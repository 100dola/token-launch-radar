// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows only from the snapshot's own figures:
//   - Peer multiples from token-bearing protocols in the same category (median mcap/TVL), falling back
//     to the global median when fewer than 3 peers exist.
//   - Base implied FDV = TVL × category median multiple.
//   - Momentum adjustment from 7-day TVL change (clamped ±35% effect).
//   - Maturity adjustment from days since listed_at with no token (longer = more overdue, capped).
//   - Breadth adjustment from number of chains (small bonus, capped).
//
// The model is fully defined in code comments and exposed in the dashboard's methodology text.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  // Peer multiple computation
  min_peers_for_category_median: number;
  // Momentum: 7d TVL change effect clamp (±35% = 0.35 max multiplier delta)
  momentum_cap_pct: number;
  momentum_weight: number;
  // Maturity: days with no token, capped at maturity_cap_days, linear from maturity_floor to maturity_ceiling
  maturity_floor: number;
  maturity_ceiling: number;
  maturity_cap_days: number;
  unknown_age_days: number;
  // Breadth: chain count bonus, capped at breadth_max_chains, each chain adds breadth_per_chain
  breadth_per_chain: number;
  breadth_max_chains: number;
  breadth_ceiling: number;
  // Output bounds
  implied_value_min: number;
  implied_value_max: number;
}

export const MODEL: ModelConstants = {
  min_peers_for_category_median: 3,
  momentum_cap_pct: 35,
  momentum_weight: 1.0,
  maturity_floor: 0.85,
  maturity_ceiling: 1.25,
  maturity_cap_days: 1095, // 3 years
  unknown_age_days: 365,
  breadth_per_chain: 0.02,
  breadth_max_chains: 10,
  breadth_ceiling: 1.15,
  implied_value_min: 1,
  implied_value_max: 100_000_000_000_000, // 100 trillion
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 200;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  confidence: 'high' | 'medium' | 'low';
  thesis: string;
  model: {
    category_median_multiple: number;
    peer_count: number;
    base_implied_fdv: number;
    momentum_pct: number;
    momentum_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
    chain_count: number;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  confidence: 'high' | 'medium' | 'low';
  thesis: string;
  category_median_multiple: number;
  peer_count: number;
  momentum_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  chain_count: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** Compute peer multiples: median mcap/TVL per category from token-bearing protocols. */
function computePeerMultiples(snapshot: Snapshot): Map<string, { median: number; count: number }> {
  const byCategory = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (!isPreToken(p) && p.category && p.tvl_usd > 0 && p.mcap_usd !== null && p.mcap_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      if (Number.isFinite(ratio) && ratio > 0) {
        if (!byCategory.has(p.category)) byCategory.set(p.category, []);
        byCategory.get(p.category)!.push(ratio);
      }
    }
  }
  const result = new Map<string, { median: number; count: number }>();
  for (const [cat, ratios] of byCategory) {
    ratios.sort((a, b) => a - b);
    const median = ratios[Math.floor(ratios.length / 2)];
    result.set(cat, { median, count: ratios.length });
  }
  return result;
}

/** Global median multiple across all token-bearing protocols. */
function computeGlobalMedian(snapshot: Snapshot): { median: number; count: number } {
  const ratios: number[] = [];
  for (const p of snapshot.protocols) {
    if (!isPreToken(p) && p.tvl_usd > 0 && p.mcap_usd !== null && p.mcap_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      if (Number.isFinite(ratio) && ratio > 0) ratios.push(ratio);
    }
  }
  ratios.sort((a, b) => a - b);
  const median = ratios.length > 0 ? ratios[Math.floor(ratios.length / 2)] : 0.15;
  return { median, count: ratios.length };
}

/** Category family for farm plan templates. */
function categoryFamily(category: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (c.includes('dex') || c.includes('amm') || c.includes('swap')) return 'Dexs';
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('borrow')) return 'Lending';
  if (c.includes('bridge') || c.includes('cross chain') || c.includes('canonical bridge')) return 'Bridge';
  if (c.includes('yield') || c.includes('farm') || c.includes('vault') || c.includes('aggregator')) return 'Yield';
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('option') || c.includes('interest rate')) return 'Derivatives';
  if (c.includes('staking') || c.includes('restak') || c.includes('liquid stak') || c.includes('liquid restak')) return 'Staking';
  if (c.includes('rwa') || c.includes('real world') || c.includes('basis trading') || c.includes('stable')) return 'RWA';
  if (c.includes('allocator') || c.includes('curator') || c.includes('risk') || c.includes('governance')) return 'Allocator';
  if (c.includes('insurance') || c.includes('prediction') || c.includes('options vault')) return 'Insurance';
  return 'Other';
}

/** Capital tier from TVL for farm plan cost estimates. */
function capitalTier(tvl: number): { tier: string; capital: number; gas: number } {
  if (tvl >= 1_000_000_000) return { tier: 'mega', capital: 200, gas: 10 };
  if (tvl >= 100_000_000) return { tier: 'large', capital: 150, gas: 8 };
  if (tvl >= 10_000_000) return { tier: 'mid', capital: 100, gas: 6 };
  return { tier: 'small', capital: 50, gas: 4 };
}

/** Hold days from protocol age: younger = longer qualifying window. */
function holdDays(age: number | null): number {
  if (age === null) return 45;
  if (age < 90) return 60;
  if (age < 180) return 50;
  if (age < 365) return 40;
  return 30;
}

/** Chain count for breadth bonus (unique chains). */
function uniqueChains(p: SnapshotProtocol): number {
  return new Set(p.chains).size;
}

/** Round to 4 decimal places. */
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Clamp a value between min and max. */
function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/** Compute implied value for a single pre-token protocol. */
function computeImpliedValue(
  p: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  peerMultiples: Map<string, { median: number; count: number }>,
  globalMedian: { median: number; count: number }
): {
  implied: number;
  categoryMedianMultiple: number;
  peerCount: number;
  baseImpliedFdv: number;
  momentumPct: number;
  momentumMultiplier: number;
  maturityMultiplier: number;
  breadthMultiplier: number;
  age: number | null;
  chainCount: number;
} {
  const age = ageDays(asOf, p.listed_at);
  const chainCount = uniqueChains(p);
  const cat = p.category ?? 'Other';
  const peer = peerMultiples.get(cat);
  const useGlobal = !peer || peer.count < model.min_peers_for_category_median;
  const categoryMedianMultiple = useGlobal ? globalMedian.median : peer!.median;
  const peerCount = useGlobal ? globalMedian.count : peer!.count;

  // Base implied FDV = TVL × category median multiple
  const baseImpliedFdv = p.tvl_usd * categoryMedianMultiple;

  // Momentum: 7-day TVL change, clamped at ±35%, weight 1.0
  const rawGrowth = finite(p.change_7d, 0);
  const momentumPct = clamp(rawGrowth, -model.momentum_cap_pct, model.momentum_cap_pct);
  const momentumMultiplier = 1 + (momentumPct / 100) * model.momentum_weight;

  // Maturity: days since listed with no token, linear from floor to ceiling over cap_days
  const ageForModel = age ?? model.unknown_age_days;
  const maturityProgress = Math.min(ageForModel, model.maturity_cap_days) / model.maturity_cap_days;
  const maturityMultiplier = model.maturity_floor + maturityProgress * (model.maturity_ceiling - model.maturity_floor);

  // Breadth: chain count bonus, capped
  const breadthBonus = Math.min(chainCount, model.breadth_max_chains) * model.breadth_per_chain;
  const breadthMultiplier = Math.min(1 + breadthBonus, model.breadth_ceiling);

  // Final implied value
  const implied = Math.max(
    model.implied_value_min,
    Math.min(model.implied_value_max, Math.round(baseImpliedFdv * momentumMultiplier * maturityMultiplier * breadthMultiplier))
  );

  return {
    implied,
    categoryMedianMultiple,
    peerCount,
    baseImpliedFdv,
    momentumPct,
    momentumMultiplier: round4(momentumMultiplier),
    maturityMultiplier: round4(maturityMultiplier),
    breadthMultiplier: round4(breadthMultiplier),
    age,
    chainCount,
  };
}

/** Confidence label from data completeness and peer count. */
function confidenceLabel(peerCount: number, age: number | null, hasCategory: boolean): 'high' | 'medium' | 'low' {
  if (peerCount >= 5 && age !== null && hasCategory) return 'high';
  if (peerCount >= 3 && (age !== null || hasCategory)) return 'medium';
  return 'low';
}

/** One-line thesis for a protocol. */
function thesisFor(
  p: SnapshotProtocol,
  implied: number,
  categoryMedianMultiple: number,
  momentumPct: number,
  momentumMultiplier: number,
  maturityMultiplier: number,
  breadthMultiplier: number,
  age: number | null,
  chainCount: number
): string {
  const tvlTier = p.tvl_usd >= 1e9 ? '>$1B' : p.tvl_usd >= 1e8 ? '>$100M' : '>$10M';
  const cat = p.category ?? 'uncategorized';
  const ageStr = age === null ? 'unknown age' : age < 180 ? 'recent' : age < 365 ? 'established' : 'long-running';
  const momStr = momentumPct > 10 ? 'strong growth' : momentumPct > 0 ? 'growing' : momentumPct > -10 ? 'stable' : 'declining';
  const chainsStr = chainCount > 3 ? 'multi-chain' : chainCount > 1 ? 'cross-chain' : 'single-chain';
  return `${p.name} (${cat}, ${tvlTier} TVL, ${ageStr}, ${momStr}, ${chainsStr}) — implied FDV $${(implied / 1e6).toFixed(1)}M via ${categoryMedianMultiple.toFixed(3)}x peer multiple × ${momentumMultiplier.toFixed(2)}x momentum × ${maturityMultiplier.toFixed(2)}x maturity × ${breadthMultiplier.toFixed(2)}x breadth.`;
}

/** Generate farm plan steps (4-6 steps) from protocol data. */
function generateFarmPlan(p: SnapshotProtocol, age: number | null, implied: number): FarmStep[] {
  const family = categoryFamily(p.category);
  const { tier, capital, gas } = capitalTier(p.tvl_usd);
  const hold = holdDays(age);
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const chainsStr = p.chains.length > 1 ? p.chains.slice(0, 3).join(', ') + (p.chains.length > 3 ? ` +${p.chains.length - 3} more` : '') : chain;
  const name = p.name;
  const cat = p.category ?? 'protocol';

  const steps: FarmStep[] = [];

  // Step 1: Wallet setup (always same)
  steps.push({
    text: `Create a fresh wallet for farming ${name} and store its seed phrase offline in a secure location.`,
    cost: 'Under $3 of gas for the first transaction on most chains',
    time: '5 minutes',
  });

  // Step 2: Primary action (category-specific)
  const primaryAction = primaryActionFor(family, name, cat, chainsStr, capital, tier);
  steps.push({
    text: primaryAction,
    cost: `$${capital} of capital + ~$${gas} gas on ${chain}`,
    time: '15-30 minutes to set up and confirm',
  });

  // Step 3: Weekly qualifying action
  steps.push({
    text: `Perform one qualifying action weekly (deposit, borrow, swap, vote, or stake) on ${name} to maintain active status for potential token rewards.`,
    cost: `~$${Math.max(2, Math.floor(gas / 2))} gas per week`,
    time: '10 minutes per week',
  });

  // Step 4: Hold period
  steps.push({
    text: `Hold the position for at least ${hold} days so activity spans multiple DefiLlama snapshots and qualifies for any retroactive distribution.`,
    cost: `The $${capital} remains deployed (opportunity cost only)`,
    time: `${hold} days`,
  });

  // Step 5: Claim rewards safely
  steps.push({
    text: `When a token is announced, claim only via the official ${name} app or governance portal — verify URLs, never connect to unverified links.`,
    cost: 'No fee to check; gas only for the claim transaction (~$' + gas + ')',
    time: '10 minutes',
  });

  // Step 6: Document everything
  steps.push({
    text: `Log the wallet address, all transaction hashes, dates, amounts, and chain IDs in a secure farm journal for tax records and future replication.`,
    cost: 'Nothing but the log',
    time: '5 minutes',
  });

  return steps;
}

/** Category-specific primary action text. */
function primaryActionFor(family: string, name: string, cat: string, chainsStr: string, capital: number, tier: string): string {
  switch (family) {
    case 'Dexs':
      return `Provide $${capital} of balanced liquidity (e.g., USDC/WETH or stable pair) to ${name}'s highest-volume pool on ${chainsStr} and keep the LP position open.`;
    case 'Lending':
      return `Supply $${capital} of USDC or USDT to ${name}'s lending market on ${chainsStr}, then borrow a small amount against it to generate borrowing volume.`;
    case 'Bridge':
      return `Bridge $${capital} of USDC from Ethereum to ${chainsStr} via ${name}, then use the bridged funds in at least one destination-chain app.`;
    case 'Yield':
      return `Deposit $${capital} of USDC into ${name}'s highest-APR vault on ${chainsStr} and keep the vault shares for the full hold period.`;
    case 'Derivatives':
      return `Deposit $${capital} of USDC as margin on ${name} on ${chainsStr}, open a small delta-neutral perp position, and maintain it weekly.`;
    case 'Staking':
      return `Stake $${capital} of the native staking asset (e.g., ETH, SOL, or ${name}'s liquid staking token) through ${name} on ${chainsStr}.`;
    case 'RWA':
      return `Mint or deposit $${capital} of the protocol's yield-bearing RWA token (e.g., tokenized T-bill, real estate share) via ${name} on ${chainsStr}.`;
    case 'Allocator':
      return `Deposit $${capital} into a ${name}-curated vault or allocation strategy on ${chainsStr} and hold the allocator shares.`;
    case 'Insurance':
      return `Purchase $${capital} of smart contract cover for a major protocol through ${name} on ${chainsStr} and keep the policy active.`;
    default:
      return `Deposit $${capital} of USDC into ${name}'s core product on ${chainsStr} (${cat}) and keep the position active for the qualifying period.`;
  }
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();

  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }

  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  // Pre-compute peer multiples and global median
  const peerMultiples = computePeerMultiples(snapshot);
  const globalMedian = computeGlobalMedian(snapshot);

  const scored = [...chosen.values()].map((p) => {
    const {
      implied,
      categoryMedianMultiple,
      peerCount,
      baseImpliedFdv,
      momentumPct,
      momentumMultiplier,
      maturityMultiplier,
      breadthMultiplier,
      age,
      chainCount,
    } = computeImpliedValue(p, snapshot.as_of, model, peerMultiples, globalMedian);

    const confidence = confidenceLabel(peerCount, age, p.category !== null);
    const thesis = thesisFor(p, implied, categoryMedianMultiple, momentumPct, momentumMultiplier, maturityMultiplier, breadthMultiplier, age, chainCount);
    const farmSteps = generateFarmPlan(p, age, implied).map((s) => {
      let text = `${s.text} Cost: ${s.cost}. Time: ${s.time}.`;
      if (text.length > 600) text = text.slice(0, 596) + '...';
      if (text.length < 20) text = `${text} Hold the position and check the protocol's own page.`;
      return text;
    });

    return {
      p,
      implied,
      categoryMedianMultiple,
      peerCount,
      baseImpliedFdv,
      momentumPct,
      momentumMultiplier,
      maturityMultiplier,
      breadthMultiplier,
      age,
      chainCount,
      confidence,
      thesis,
      farmSteps,
    };
  });

  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: s.implied,
    confidence: s.confidence,
    thesis: s.thesis,
    model: {
      category_median_multiple: round4(s.categoryMedianMultiple),
      peer_count: s.peerCount,
      base_implied_fdv: Math.round(s.baseImpliedFdv),
      momentum_pct: round4(s.momentumPct),
      momentum_multiplier: s.momentumMultiplier,
      maturity_multiplier: s.maturityMultiplier,
      breadth_multiplier: s.breadthMultiplier,
      age_days: s.age,
      chain_count: s.chainCount,
    },
    farm_steps: s.farmSteps,
  }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    confidence: row.confidence,
    thesis: row.thesis,
    category_median_multiple: row.model.category_median_multiple,
    peer_count: row.model.peer_count,
    momentum_multiplier: row.model.momentum_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    chain_count: row.model.chain_count,
    farm_steps: row.farm_steps,
  };
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, implied value bounds, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (r.implied_value_usd > MODEL.implied_value_max) return `${r.slug} implied value ${r.implied_value_usd} exceeds max ${MODEL.implied_value_max}`;
  }
  if (board.length < 100 || board.length > 4000) return `board has ${board.length} rows, must be 100-4000`;
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}