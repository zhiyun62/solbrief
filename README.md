# SolBrief — Solana Sector Rotation & Daily Market Brief

SolBrief turns CoinGecko's Solana market data into something people actually read:
a newspaper-style dashboard of **sector rotation** (which Solana narratives are
gaining share and momentum), the day's **movers and trending searches**, live
**Solana network stats**, and a one-click **daily brief** you can copy as
Markdown for a newsletter, X post or team chat, or print to PDF.

Built during the CoinGecko × Superteam **Long Tail** hackathon for the
**Analytics, Data & Media** track. It is a separate project from TailWatch Agent
(entered in the AI Agents track): different product, different question —
TailWatch scores individual tokens for a watcher; SolBrief explains where money
and attention are rotating across Solana sectors, for readers.

## Screenshots

![Sector rotation](screenshots/1-sector-rotation.png)
![Movers, trending and network](screenshots/2-movers-network.png)
![Daily brief generator](screenshots/3-daily-brief.png)

*Screenshots show clearly-labelled demo data; the live app fetches real data
from the APIs below and badges which mode it is in.*

## Setup

No build step, no backend, no dependencies.

```bash
git clone <this-repo>
cd solbrief
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly also works in most browsers. To deploy, push the
folder to any static host (e.g. GitHub Pages).

### Configuration

Works out of the box on CoinGecko's public endpoints with a 5-minute
localStorage cache. Optionally, a visitor can paste their own free CoinGecko
**demo** API key in the app's Data settings; it is stored only in their
browser's localStorage and sent only to CoinGecko. See `.env.example` — no real
keys are ever committed.

## How Coingecko API is used

CoinGecko data is the core of the product — every market figure on the page and
in the generated brief comes from it:

- `GET /api/v3/coins/categories` — all categories with market cap, 24h
  market-cap change and 24h volume; SolBrief filters the Solana-linked sectors
  (Solana Ecosystem, Meme Coins, DeFi, AI, DePIN, liquid staking, NFT, gaming…)
  and computes each sector's share of tracked Solana market cap plus a
  transparent **rotation score** (60% 24h momentum, 40% volume intensity),
  yielding Rotating in / Warming / Neutral / Rotating out signals.
- `GET /api/v3/coins/markets?category=solana-ecosystem&price_change_percentage=24h`
  — top 100 Solana-ecosystem tokens; drives the top gainers/losers lists
  (≥ $1M market cap) and the headline.
- `GET /api/v3/search/trending` — trending searches, the attention layer of the
  brief.

Responses are cached for 5 minutes; on rate-limit/failure the app falls back to
the last cache, then to clearly-labelled demo data — it never presents stale or
demo figures as live. Market data is attributed to the
[CoinGecko API](https://www.coingecko.com/en/api) in the footer, the brief, and
wherever figures are shown.

## How Solana is used

SolBrief reads **live Solana mainnet state** via the public JSON-RPC endpoint
(`api.mainnet-beta.solana.com`), read-only, no wallet connection or signing:

- `getEpochInfo` — current slot and epoch progress.
- `getRecentPerformanceSamples` — recent throughput (TPS).
- `getSupply` — total and circulating SOL.

These network figures appear in the dashboard and in every generated brief, so
the recap covers both the market layer (CoinGecko) and the chain layer
(Solana) — e.g. whether a price move coincides with a busy or quiet network.

## Features

- Sector share chart + ranked rotation table with signals
- Auto-written headline and lede from the day's data
- Top gainers/losers and trending searches
- Live Solana network panel (slot, epoch, TPS, SOL supply)
- One-click daily brief: copy as Markdown, or print / save PDF
- 5-minute caching, honest live/cached/demo badging, optional user demo key

## Disclosure

AI tools assisted the development of this project. All market figures come
from the CoinGecko API and all network figures from Solana RPC, or are clearly
labelled demo data. Not financial advice.
