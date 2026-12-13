# PulseChart

A Canvas candlestick library with two questions built into the demo. How did price travel between two closes? How much of that path did the feed actually observe?

## Run locally

Use Node 24 and npm. Run each command from the folder containing package.json.

```sh
npm ci
npm test
npm run build
npm run dev -- --port 5173 --strictPort
```

Open http://localhost:5173/ for the 1 Hz sample stream. No keys required. The demo and library build separately. Open examples/vanilla.html directly after the build for a standalone offline example, or visit http://localhost:5173/examples/vanilla.html while Vite is running.

**Market mode** — copy .env.example to .env and enter your own TWELVE_DATA_API_KEY. Start `npm run market` in a second terminal and visit http://localhost:5173/?feed=market. Stop each terminal with Ctrl+C. Only the local Node bridge needs the ws dependency. The bridge accepts the local Vite origins on port 5173. Use BTC/USD 1m when stock exchanges are closed. Subscription access and update cadence depend on the account and instrument. Expand Feed log for errors.

## Reproduce the two workflows

1. Enable Integrity in sample mode. Expand Fault injection. Choose Out of order. The latest revision replaces an earlier candle. Hold **Hold to see original** to compare the prior OHLC snapshot on the canvas, then release. This is a visual preview. The stored series and analytics keep the accepted revision. Inject Duplicate, Delay and Gap. Two empty intervals appear in amber. Disconnect pauses the simulator and resumes it after 2.5 seconds.
2. Enable Journey and drag across a rise and decline. The orange segment identifies the biggest observed close-to-close decline from an earlier peak. Compare that to the overall return. Drag across a gap to see the observed bar count and warning. A missing price could hide a deeper decline.
3. Drag normally to pan, scroll or pinch to zoom. Crosshairs snap to the nearest time slot. Live follows the latest bar. Keyboard shortcuts are I, J, R, L and Escape. The performance readout reports the latest synchronous drawing duration, excluding browser compositing, plus visible and stored candle counts.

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
| setTheme(theme), setIntegrityLens(bool), previewCorrection(bool), setJourneyMode(bool), clearJourney() | Control chart inspection. |
| onCrosshair, onRangeSelect, onIntegrity, onViewDetached | Pass a callback and keep the returned unsubscribe function. |
| getMetrics(), destroy() | Read draw metrics or release the observer, pending frame, canvas and input handlers. Destruction is idempotent. External feed owners close their own connections. |

## Architecture and limits

- src/core defines event types, timestamps and bidirectional coordinates. src/pulse/series.ts owns ordered bars, revisions and journey math. Both can be ported to Dart independently of the DOM. src/pulse/chart.ts adapts pointer events and frame scheduling to the Canvas renderers. src/demo owns the controls and feeds.
- Two binary searches delimit the visible slice. Drawing scales with visible bars. Inserting old data or evicting the oldest bar can shift the bounded 20,000-item array. Journey calculations scan the selected range. The bridge requests 500 historical candles, buffers incoming observations and refreshes history on reconnect. Very long outages can exceed that window.
- Clock coverage includes weekends and closed sessions. The demo has no exchange calendar. Daily buckets and irregular session boundaries need venue-specific treatment. Sample intervals are generated individually. Market timeframes request fresh provider history. Price observations with the same timestamp and price are coalesced in a bounded cache. Identical observations cannot identify distinct trades. The demo does not infer traded volume.
- Keep private keys in .env. No provider secret is needed in the client. Users can inspect prices delivered to their device. Raw arrays stay in instance state, outside DOM attributes and global variables.
- See [design decisions](DECISIONS.md). Run `npm run size` after building. CI runs on pushes and pull requests. For optional sample hosting choose GitHub Actions as the Pages source, set the repository Actions variable PUBLISH_DEMO to true, then run the PulseChart workflow on main. The static site uses sample data only. No repository secrets are required.

