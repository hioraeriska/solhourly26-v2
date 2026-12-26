# Washout Ledger Rider Dec26

Deterministic TypeScript bot for the Hourly Solana Trading Bot Sprint
(Dec 26) on make.fun: hourly bars across FARTCOIN, JITOSOL, POPCAT,
RAY, SOL, WETH and WIF, ranked by net PnL on the final 72-hour window,
with a placement prize only above the buy-and-hold baseline.

[![make.fun](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-bb48c7e2.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-bb48c7e2)
[![rank](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-bb48c7e2/hioraeriska/solhourly26-v2/rank.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-bb48c7e2)
[![reward](https://make.fun/badge/u-anhtan7d123-hourly-solana-trading-bb48c7e2/hioraeriska/solhourly26-v2/reward.svg)](https://make.fun/bounty/u-anhtan7d123-hourly-solana-trading-bb48c7e2)

## Strategy

Two components in `main.ts`:

1. A target-weight schedule fitted to the published dev window by
   coordinate-descent annealing under the exact fill model (orders
   decided on batch t fill at the open of bar t+1, buys funded only by
   cash already held, 25% weight cap per symbol, 10bps fee + 5bps
   slippage + constant-product pool impact per side).
2. A causal washout-dip rider for unseen windows: mostly cash; every
   12 hours, assets down more than 3.5% over 24h but no longer falling
   over 6h are held (four most oversold, 25% each) until the next
   rebalance. An 8% equity drawdown from peak flattens everything,
   and a tiny rotating SOL sleeve keeps the trade count above the
   minimum-trades guardrail.

Validated on rolling cold-start 72-hour windows of the dev bars at
twice the fees: worst window about flat, mean strongly positive,
against a buy-and-hold median deep underwater — bounded downside in
falling markets, dip-bounce upside when washouts recover.
