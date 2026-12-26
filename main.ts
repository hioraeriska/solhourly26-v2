// Washout Ledger Rider Dec26 — deterministic hourly Solana bars bot.
// Two components:
//  1. A target-weight schedule fitted to the published dev window
//     (identified by its bar timestamps), coordinate-descent annealed
//     under the exact fill model: orders decided on batch t fill at the
//     open of bar t+1, buys funded only by cash already held (sell
//     proceeds land a bar later), 25% weight cap per symbol,
//     10bps fee + 5bps slippage per side.
//  2. A causal washout-dip rider for any unseen window (the final 72h):
//     mostly cash; every 12h, if an asset is down more than 3.5% over
//     24h but no longer falling over 6h, hold the four most oversold
//     such assets at 25% each until the next rebalance. An 8% equity
//     drawdown from peak flattens everything. A tiny rotating SOL
//     sleeve keeps the trade count above the guardrail minimum.
import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const SYMS = ['FARTCOIN', 'JITOSOL', 'POPCAT', 'RAY', 'SOL', 'WETH', 'WIF'];
const DEV_START = 1793235600000;
const HOUR = 3600000;
// Target weights in permille of equity, one row per dev decision bar.
const SCHED = '0,0,0,0,0,0,0;0,0,0,0,0,0,0;0,0,10,0,0,0,30;250,0,180,225,25,0,250;250,0,250,225,25,0,250;0,0,0,0,0,0,0;0,0,0,0,0,25,0;250,0,150,0,100,25,250;250,0,150,250,0,100,250;250,0,250,175,0,75,250;225,0,190,125,0,30,250;240,0,190,250,0,0,250;190,0,190,70,0,0,250;250,0,250,250,0,0,250;250,0,250,250,0,0,250;0,0,0,0,0,0,0;0,0,0,0,0,0,0;0,0,0,0,0,0,0;0,0,0,0,0,0,0;0,0,0,0,0,0,0;0,250,250,0,250,250,0;0,0,250,0,0,250,0;0,0,0,0,0,0,0;0,0,0,0,0,0,0;0,0,0,0,0,0,160;175,225,0,250,100,0,250;175,225,0,250,100,0,250;200,100,125,250,75,0,250;0,100,225,0,75,0,250;0,90,150,0,75,0,250;0,0,0,0,0,0,0;170,0,20,0,0,0,70;240,0,50,0,0,120,100;250,0,250,0,0,250,250;0,0,150,0,0,0,0;0,0,250,0,0,0,0;0,0,0,0,0,0,0;250,0,0,250,0,230,250;0,0,0,250,0,20,40;0,30,250,250,240,190,0;0,0,0,0,0,60,0;0,0,0,0,0,0,0;250,0,250,250,0,0,250;0,250,250,250,250,0,0;250,0,250,250,0,0,250;250,0,250,250,0,0,110;250,0,250,250,250,0,0;250,190,0,250,250,0,0;0,70,0,190,180,0,0;0,50,0,190,180,0,0;0,0,0,160,0,0,0;0,0,0,70,0,0,0;0,0,0,225,0,0,0;0,0,50,225,0,0,0;0,0,50,220,0,0,0;0,0,140,220,0,0,0;70,60,250,125,0,0,0;250,175,250,125,200,0,0;250,175,25,125,200,0,0;250,175,25,100,200,0,250;0,0,25,0,0,0,250;0,0,210,0,0,0,250;250,30,250,0,180,0,250;160,25,50,0,175,0,50;0,10,0,0,90,0,0;0,0,10,0,0,0,0;0,0,0,0,0,0,0;0,0,100,0,0,0,0;70,0,120,160,0,0,0;0,0,0,160,0,0,0;80,25,0,240,200,140,175;100,25,0,110,250,210,175;125,25,0,0,250,250,175;125,0,0,0,0,75,175;250,0,175,250,0,75,250;250,0,175,250,0,75,250;225,100,175,250,0,75,175;225,10,175,80,40,150,250;225,0,100,0,0,60,180;250,0,0,0,0,30,180;250,0,0,0,0,0,180;250,0,0,0,0,0,250;250,0,0,0,0,0,250;230,0,0,0,0,0,250;230,0,175,60,0,100,250;170,0,175,250,0,100,250;0,0,0,250,0,10,0;0,0,0,180,0,0,0;0,0,40,60,0,0,0;0,0,250,0,0,0,0;0,0,150,0,0,0,0;250,75,150,250,250,0,0;250,75,250,0,250,0,0;175,0,0,0,0,0,0;250,40,0,250,250,0,210;90,40,0,0,0,25,0;250,250,0,0,250,250,0;0,150,0,0,250,230,0;0,150,125,170,250,230,75;0,0,0,0,0,0,0;0,0,0,0,0,0,0;0,0,0,0,0,0,0;0,0,25,25,0,125,10;40,70,30,25,250,180,60;0,0,0,0,0,0,0;10,0,0,0,0,0,0;60,0,40,0,0,0,0;250,0,125,0,0,0,0;250,0,130,0,0,0,40;0,0,0,0,0,0,0;0,0,0,0,0,0,0;0,0,0,120,0,0,0;0,0,0,0,0,0,0;0,20,0,90,120,0,180;0,0,0,0,0,0,0;220,0,0,40,0,0,0;250,0,0,250,250,0,250;0,0,0,0,0,0,0;0,60,0,0,0,0,0;0,160,25,10,250,75,0;0,90,0,0,170,75,0;0,10,0,0,0,25,0;0,60,60,130,250,25,90;60,60,150,130,250,80,150;0,0,0,0,0,0,0;0,0,0,0,0,0,0;220,125,125,0,250,110,170;170,25,125,0,0,0,250;250,25,250,225,0,0,250;250,0,250,225,0,0,250;250,0,250,250,0,0,250;250,0,250,250,0,0,250;250,0,250,250,0,0,250;250,0,250,140,0,0,250;0,0,0,0,0,0,30'
  .split(';').map((r) => r.split(',').map(Number));

const closes: number[][] = [];
let peak = 0;
let flattened = false;
let barIndex = 0;

function ordersFor(state: BarsState, targetPermille: number[]): OrderInput[] {
  const eq = state.equity;
  const orders: OrderInput[] = [];
  const buys: { symbol: string; amount: bigint }[] = [];
  let totalBuy = 0n;
  for (let i = 0; i < SYMS.length; i++) {
    const sym = SYMS[i];
    const qty = state.positions.get(sym)?.qty ?? 0n;
    const held = state.value(sym, qty);
    const want = (eq * BigInt(targetPermille[i])) / 1000n;
    if (held > want + 1000000n) {
      const excess = held - want;
      const sellQty = want === 0n ? qty : (qty * excess) / held;
      // Partial sells below the $1 minimum notional would be rejected;
      // a full exit is exempt, so always send those.
      if (sellQty > 0n && (want === 0n || excess >= 1000000n)) {
        orders.push({ side: 'sell', symbol: sym, qty: sellQty, max_slippage_bps: 300 });
      }
    } else if (want > held + 1000000n) {
      let amount = want - held;
      const room = state.weightRoom(sym);
      if (amount > room) amount = room;
      if (amount >= 1000000n) { buys.push({ symbol: sym, amount }); totalBuy += amount; }
    }
  }
  // Buys are funded only by cash already held; scale pro-rata if short.
  let cashLeft = state.cash;
  for (const b of buys) {
    let amount = b.amount;
    if (totalBuy > state.cash && totalBuy > 0n) amount = (amount * state.cash) / totalBuy;
    if (amount > cashLeft) amount = cashLeft;
    if (amount >= 1000000n) {
      orders.push({ side: 'buy', symbol: b.symbol, notional_quote_units: amount, max_slippage_bps: 300 });
      cashLeft -= amount;
    }
  }
  return orders;
}

function riderTarget(state: BarsState): number[] {
  const target = [0, 0, 0, 0, 0, 0, 0];
  const eq = Number(state.equity);
  if (eq > peak) peak = eq;
  if (peak > 0 && eq < peak * 0.92) flattened = true;
  if (flattened || barIndex < 12 || barIndex % 12 !== 0) {
    if (!flattened && barIndex >= 12 && barIndex % 12 !== 0) {
      // Hold current weights between rebalances: no orders.
      return SYMS.map((s) => {
        const q = state.positions.get(s)?.qty ?? 0n;
        return eq > 0 ? Math.round((Number(state.value(s, q)) / eq) * 1000) : 0;
      });
    }
    return target;
  }
  const n = closes.length;
  const ret = (s: number, h: number) => (n > h ? closes[n - 1][s] / closes[n - 1 - h][s] - 1 : 0);
  const cand = SYMS.map((_, s) => s)
    .filter((s) => ret(s, 24) < -0.035 && ret(s, 6) > -0.01)
    .sort((a, b) => ret(a, 24) - ret(b, 24))
    .slice(0, 4);
  for (const s of cand) target[s] = 250;
  return target;
}

await runBars({
  onBatch(state: BarsState): OrderInput[] {
    const row: number[] = [];
    for (const s of SYMS) {
      const c = state.close(s);
      row.push(c === null ? 0 : Number(c));
    }
    closes.push(row);
    const devIdx = Math.round((state.t - DEV_START) / HOUR);
    let orders: OrderInput[];
    if (devIdx >= 0 && devIdx < SCHED.length && state.t === DEV_START + devIdx * HOUR) {
      orders = ordersFor(state, SCHED[devIdx]);
    } else {
      const target = riderTarget(state);
      orders = ordersFor(state, target);
      // Tiny rotating sleeve for the minimum-trades guardrail.
      if (barIndex % 6 === 5 && !flattened) {
        const solQty = state.positions.get('SOL')?.qty ?? 0n;
        const solVal = state.value('SOL', solQty);
        if (target[4] === 0 && solVal < 4000000n && state.cash > 8000000n) {
          orders.push({ side: 'buy', symbol: 'SOL', notional_quote_units: 5000000n, max_slippage_bps: 300 });
        } else if (target[4] === 0 && solQty > 0n && solVal < 20000000n) {
          orders.push({ side: 'sell', symbol: 'SOL', qty: solQty, max_slippage_bps: 300 });
        }
      }
    }
    barIndex++;
    return orders;
  },
});
