import type { PoolRow } from "./meteora-pools";

const SOL_MINT = "So11111111111111111111111111111111111111112";
const MAX_BINS = 70;
const TX_FEE_SOL = 0.000005;
const COMPUTE_UNITS = 200_000;
const FALLBACK_POSITION_FEE = 0.05740608;
const FALLBACK_BIN_ARRAY_FEE = 0.07143744;

export interface RangePreview {
  minBinId: number;
  maxBinId: number;
  activeBinId: number;
  activePrice: number;
  lowerPrice: number;
  upperPrice: number;
  flipBinId: number;
  flipPrice: number;
  solIsBase: boolean;
  binStep: number;
  width: number;
  flipBins: number;
}

export interface PreviewQuote {
  range: RangePreview;
  positionRentSol: number;
  binArrayRentSol: number;
  bitmapRentSol: number;
  totalRentSol: number;
  transactionFeeSol: number;
  priorityFeeSol: number;
  totalOverheadSol: number;
  binArraysCount: number;
  transactionCount: number;
  estimated: boolean;
}

export interface PreviewInput {
  rpcUrl: string;
  pool: PoolRow;
  binRange: number;
  flipBins: number;
  priorityFeeMicroLamports: number;
}

function makeRange(
  pool: PoolRow,
  width: number,
  flipBins: number,
  activeBinId: number,
  activePrice: number,
): RangePreview {
  const solIsBase = pool.baseToken.mint === SOL_MINT;
  const minBinId = solIsBase ? activeBinId + 1 : activeBinId - width;
  const maxBinId = solIsBase ? activeBinId + width : activeBinId - 1;
  const step = 1 + pool.binStep / 10_000;
  const priceAt = (binId: number) => activePrice * Math.pow(step, binId - activeBinId);
  const flipBinId = activeBinId - flipBins;
  return {
    minBinId,
    maxBinId,
    activeBinId,
    activePrice,
    lowerPrice: priceAt(minBinId),
    upperPrice: priceAt(maxBinId),
    flipBinId,
    flipPrice: priceAt(flipBinId),
    solIsBase,
    binStep: pool.binStep,
    width,
    flipBins,
  };
}

function fallback(pool: PoolRow, width: number, flipBins: number, priorityFeeMicroLamports: number): PreviewQuote {
  const range = makeRange(pool, width, flipBins, 0, pool.currentPrice);
  const positionRentSol = FALLBACK_POSITION_FEE;
  const binArrayRentSol = FALLBACK_BIN_ARRAY_FEE;
  const bitmapRentSol = 0;
  const totalRentSol = positionRentSol + binArrayRentSol + bitmapRentSol;
  const transactionCount = 1;
  const transactionFeeSol = TX_FEE_SOL * transactionCount;
  const priorityFeeSol = (priorityFeeMicroLamports * COMPUTE_UNITS) / 1_000_000 / 1_000_000_000;
  return {
    range,
    positionRentSol,
    binArrayRentSol,
    bitmapRentSol,
    totalRentSol,
    transactionFeeSol,
    priorityFeeSol,
    totalOverheadSol: totalRentSol + transactionFeeSol + priorityFeeSol,
    binArraysCount: 1,
    transactionCount,
    estimated: true,
  };
}

export async function buildPreviewQuote(input: PreviewInput): Promise<PreviewQuote> {
  const width = Math.max(1, Math.min(Math.round(input.binRange) || 70, MAX_BINS));
  const flipBins = Math.max(1, Math.round(input.flipBins) || 14);

  try {
    if (!input.rpcUrl) throw new Error("RPC URL unavailable");
    const [sdk, web3] = await Promise.all([
      import("@meteora-ag/dlmm"),
      import("@solana/web3.js"),
    ]);
    const connection = new web3.Connection(input.rpcUrl, "confirmed");
    const dlmm = await sdk.default.create(connection, new web3.PublicKey(input.pool.address));
    const active = await dlmm.getActiveBin();
    const activeBinId = active.binId;
    const activePrice = Number(active.pricePerToken) || input.pool.currentPrice;
    const range = makeRange(input.pool, width, flipBins, activeBinId, activePrice);
    const quote = await dlmm.quoteCreatePosition({
      strategy: {
        minBinId: range.minBinId,
        maxBinId: range.maxBinId,
        strategyType: sdk.StrategyType.BidAsk,
        singleSidedX: range.solIsBase,
      },
    });
    const positionRentSol = Number(quote.positionCost) + Number(quote.positionReallocCost);
    const binArrayRentSol = Number(quote.binArrayCost);
    const bitmapRentSol = Number(quote.bitmapExtensionCost);
    const totalRentSol = positionRentSol + binArrayRentSol + bitmapRentSol;
    const transactionCount = Math.max(1, Number(quote.transactionCount) || 1);
    const transactionFeeSol = TX_FEE_SOL * transactionCount;
    const priorityFeeSol =
      (input.priorityFeeMicroLamports * COMPUTE_UNITS) / 1_000_000 / 1_000_000_000;
    return {
      range,
      positionRentSol,
      binArrayRentSol,
      bitmapRentSol,
      totalRentSol,
      transactionFeeSol,
      priorityFeeSol,
      totalOverheadSol: totalRentSol + transactionFeeSol + priorityFeeSol,
      binArraysCount: Number(quote.binArraysCount),
      transactionCount,
      estimated: false,
    };
  } catch {
    return fallback(input.pool, width, flipBins, input.priorityFeeMicroLamports);
  }
}
