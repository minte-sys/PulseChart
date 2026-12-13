# PulseChart

PulseChart is a framework-independent TypeScript candlestick library built on Canvas 2D. It lets you inspect a price move and see how much of that move the feed actually observed. The chart runs without a provider account or a charting dependency.

[Live BTC/USD demo](https://pulsechart-minte.onrender.com/) · [Sample and fault injection](https://minte-sys.github.io/PulseChart/?feed=sample) · [Browser benchmark](https://minte-sys.github.io/PulseChart/benchmark.html) · [Design decisions](DECISIONS.md)

## See one correction reverse a return

In the [sample demo](https://minte-sys.github.io/PulseChart/?feed=sample), expand **Fault injection** and select **Return flip**. This deliberately advances the synthetic clock by nine intervals and revises one historical close. Journey opens on the affected range. The measured return moves from +0.42% to −0.38%. The comparison undoes only the latest correction while holding every other observation fixed. Live mode has no fault controls.

Turn on **Integrity** for the health timeline beneath the chart. It covers up to 60 clock slots ending with the newest retained candle, independent of zoom. Green means observed without a flag, purple indicates a correction or out-of-order arrival, blue a duplicate, amber a delay and red an empty slot. Click a slot or use the arrows to visit flagged times. A backfill removes the missing marker. Closed hours can also appear as gaps.

## Try it in one minute

Start with the sample link. It works independently of the market server.

1. **Replay & Diff** — open the button at the bottom, select **Fault example**, then scrub to event **4 of 9**. An old revision arrives after a newer one. The green line keeps 104. The dashed line accepts the last arrival and falls to 96. Advance one event. An identical duplicate changes the count without changing the price.
2. **Integrity** — close replay, turn on Integrity, expand **Fault injection** and choose **Out of order**. This time the update is a *newer* revision of an older candle. Hold **Hold to see original** in the inspector to compare the prior candle. The preview leaves the accepted data intact.
3. **Journey** — inject **Gap**, then drag across the two blank intervals through the newest candle with Journey enabled. Compare the endpoint return, the largest observed decline between closes and the observed interval count. An orange segment marks the decline when one exists. A missing price could hide a larger loss.

For live prices, open the live demo and wait for **Twelve Data · live**. Open **Feed log** if the provider is unavailable. The public bridge limits concurrent connections to three and accepts up to eight connection attempts per minute per server process. Use the sample link if the service is asleep or at capacity.

## Chart types

Use the selector beside the moving average control or call `chart.setChartType('area')`. Supported values are `candles` (default), `line`, `area` and `ohlc`. Line and Area connect closing prices and stop at empty intervals. A single isolated close appears as a dot. OHLC bars show the open on the left and the close on the right. All views retain the same high–low price scale, selection and live subscription. Share includes the selected type.

## Second charts

Choose **1s** or **10s** for UTC-aligned OHLC buckets. Market mode reuses up to 2,048 recent price observations per supported symbol in this tab, including observations received on a minute chart. A fresh tab waits for its first price. The first candle may be partial. Reloading clears the cache. The shared URL restores settings only.

Intervals without prices stay blank. A reconnect resumes incoming ticks without filling seconds from minute data. A gap can mean inactivity or an interrupted connection. Equal timestamp and price pairs are coalesced. For distinct prices sharing a timestamp, arrival order breaks the tie. EMA and SMA require 20 consecutive candles. Sample mode uses synthetic history on each timeframe.

## Inspect the impact of a correction

In sample mode, turn on **Integrity** and inject **Out of order**. The simulator revises the candle three intervals behind the current one. Choose **Journey** and drag from an earlier candle to the highlighted candle. The inspector compares return and drawdown with just that correction reversed, keeping every other observed close fixed. It uses the latest retained historical correction only when it falls inside the selection. An interior correction can change drawdown while leaving the endpoint return unchanged.

- **Coverage** counts observed clock slots. Closed sessions can create gaps. Complete coverage cannot guarantee accurate prices.
- **Share** copies the feed, symbol, interval, chart type and selected moving average. It doesn't freeze a live price, zoom, selection or simulated fault history.
- **MA off / EMA 20 / SMA 20** selects a line over closing prices. Each run requires 20 consecutive observations. The EMA begins at their arithmetic mean. Gaps restart the warm-up. Averages are cached between data updates and hidden while previewing an original candle. When enabled, each update invalidates the cache and the next draw recalculates over retained history. The default benchmark runs with averages off.
- **Integrity** shows the last draw duration and, in market mode, the latest event's age at receipt. This includes provider timestamp precision, buffering and clock differences. It cannot isolate network latency.

## Run locally

Use Node 24 and npm. Run each command from the folder containing package.json.

```sh
npm ci
npm test
npm run build
npm run dev -- --port 5173 --strictPort
```

Open http://localhost:5173/ for the 1 Hz sample stream. No keys required. The demo and library build separately. Open examples/vanilla.html directly after the build for a standalone offline example, or visit http://localhost:5173/examples/vanilla.html while Vite is running.

**Market mode** — copy .env.example to .env and enter your own TWELVE_DATA_API_KEY. Start `npm run market` in a second terminal and visit http://localhost:5173/?feed=market. Stop each terminal with Ctrl+C. The Node bridge uses `ws` in both local and hosted modes. The browser library has no runtime dependencies. The bridge accepts the local Vite origins on port 5173. Use BTC/USD 1m when stock exchanges are closed. Subscription access and update cadence depend on the account and instrument. Expand Feed log for errors.

## Controls and recovery

- Drag to pan, scroll or pinch to zoom, and hover or hold a touch on a candle to inspect it. **Live** returns to the current bar. **Reset** restores the starting zoom. Keyboard shortcuts include I, J, R, L and Escape.
- In sample mode, **Delay** injects a snapshot roughly 5.5 seconds old. **Disconnect** pauses the simulator for 2.5 seconds. The market adapter handles actual socket closures separately. The automated feed tests exercise snapshot reconciliation and stale socket callbacks.
- **Recorded window** freezes up to 120 recent normalized snapshots and status events for 10× playback. Select it again for a fresh copy. The active feed continues independently. A clean stream can produce identical lines. Only the synthetic example deliberately forces a stale close.

## Reproduce the benchmark

After `npm run build`, open `dist/benchmark.html` directly or start `npm run preview` and append `/benchmark.html` to the printed URL. Choose **Run benchmark** and leave the tab visible without resizing it. No API key is needed.

| Check | Interpretation |
| --- | --- |
| 20,000 synthetic candles | Compare visible bars with retained bars at the default zoom. |
| 100 updates to the last candle | One revision per frame. First draw is separate from the median and 95th percentile of synchronous drawing time. |
| 100 immediate mount and destroy cycles | Each instance receives history and two destroy calls. Expect zero remaining child nodes and zero draws from those instances after two animation frames. |

Report browser, viewport and device pixel ratio alongside timings. The test excludes transport, update processing and browser compositing. A clean result checks pending draws and DOM removal. Heap retention and long-running socket behavior require separate profiling.

## Embed the library

Use the ES module in dist/lib/pulsechart.js or the standalone script in dist/lib/pulsechart.global.js. Type declarations are in dist/lib/types. The global bundle exposes only the library API as PulseChart. Give the container a nonzero height.

```html
<div id="plot" style="height:360px"></div>
<script src="./dist/lib/pulsechart.global.js"></script>
<script>
  const chart = PulseChart.init(document.getElementById('plot'), { intervalMs: 60000 })
  chart.setHistory([{ time: 0, open: 10, high: 12, low: 9, close: 11 }])
  chart.pushUpdate({ revision: 1, candle: { time: 60000, open: 11, high: 14, low: 10, close: 13 } })
  const off = chart.onCrosshair(bar => console.log(bar?.close))
  // When unmounting, call off() and chart.destroy().
</script>
```

| API | Contract |
| --- | --- |
| init(element, options) | One series per instance. Options include intervalMs (default 60000), theme (dark or light), autoResize (default true). |
| setSeries(rows, intervalMs?) or setHistory(rows, intervalMs?) | Replaces the series and clears prior revision state. Rows use epoch milliseconds aligned to the first bar, numeric OHLC and optional nonnegative volume. Last duplicate in input wins. |
| pushUpdate({candle, revision, sentAt?, receivedAt?}) | Full candle snapshot with positive integer revision per bar. Equal revisions are duplicates. Older ones are stale. Arrival times use epoch milliseconds. |
| resize(), resetView(), jumpToLive(), focusTime(ms) | Redraw after sizing the host, restore default zoom, follow the newest bar or seek. |
| setAverage(mode) | Choose `off`, `SMA` or `EMA` for a 20-close overlay. |
| setTheme(theme), setIntegrityLens(bool), previewCorrection(bool), setJourneyMode(bool), clearJourney() | Control chart inspection. |
| onCrosshair, onRangeSelect, onIntegrity, onViewDetached | Pass a callback and keep the returned unsubscribe function. |
| getMetrics(), destroy() | Read draw metrics or release the observer, pending frame, canvas and input handlers. Destruction is idempotent. External feed owners close their own connections. |

## Host the demo

For a static demo, serve the built `dist/` directory. For live mode, run `npm ci --include=dev && npm run build`, then start `node market-bridge.mjs` with the hosting service's `PORT` and server-side `TWELVE_DATA_API_KEY`. Use HTTPS with WebSocket upgrades on `/market`. Without the key, hosted mode serves the sample demo. The HTTP endpoint `/healthz` reports process availability only. Verify the provider separately in **Feed log**. Append `?feed=sample` to the hosted root to exercise simulated faults.

## Architecture and limits

- src/core defines event types, timestamps and bidirectional coordinates. src/pulse/series.ts owns ordered bars, revisions and journey math. Both can be ported to Dart independently of the DOM. src/pulse/chart.ts adapts pointer events and frame scheduling to the Canvas renderers. src/demo owns the controls and feeds.
- Two binary searches delimit the visible slice. Drawing scales with visible bars. Inserting old data or evicting the oldest bar can shift the bounded 20,000-item array. Journey calculations scan the selected range. The bridge requests 500 historical candles, buffers incoming observations and refreshes history on reconnect. Very long outages can exceed that window.
- Clock coverage includes weekends and closed sessions. The demo has no exchange calendar. Daily buckets and irregular session boundaries need venue-specific treatment. Sample intervals are generated individually. Market timeframes request fresh provider history. Price observations with the same timestamp and price are coalesced in a bounded cache. Identical observations cannot identify distinct trades. The demo does not infer traded volume.
- Keep private keys in .env. No provider secret is needed in the client. Users can inspect prices delivered to their device. Raw arrays stay in instance state, outside DOM attributes and global variables.
- See [design decisions](DECISIONS.md). Run `npm run size` after building. CI runs on pushes and pull requests. For optional sample hosting choose GitHub Actions as the Pages source, set the repository Actions variable PUBLISH_DEMO to true, then run the PulseChart workflow on main. The static site uses sample data only. No repository secrets are required.

