# Product and engineering decisions

## Reference review

This is a qualitative feature comparison. It does not establish that another product lacks a feature or measure its runtime.

| Reference | What informed this implementation |
| --- | --- |
| [TradingView measurement tools](https://www.tradingview.com/support/solutions/43000516996-date-and-price-range-drawing-tools/) | Endpoint price and time changes are useful. A positive endpoint return can hide a large interim loss, so the range tool marks the worst observed drawdown. |
| [Lightweight Charts](https://tradingview.github.io/lightweight-charts/docs/api/interfaces/ISeriesApi) | Separate history replacement and incremental updates. Add an explicit revision contract for replayed snapshots. |
| [Highcharts Stock](https://www.highcharts.com/docs/stock/data-grouping) | Grouping changes how extremes are represented. Keep individual OHLC values and request interval-specific market bars. Very dense zoom levels can overlap. |
| [amCharts gapless axis](https://www.amcharts.com/docs/v5/charts/xy-chart/axes/gapless-date-axis/) | Compressing empty periods saves space. Elapsed-time spacing makes missing observations measurable. Clock gaps require user interpretation on closed exchanges. |
| [ECharts slider issue](https://github.com/apache/echarts/issues/20972) | Narrow slider targets can become awkward. Dragging and pinching work across the plotting surface. |
| [uPlot](https://github.com/leeoniya/uPlot) | Keep the renderer small, put transport and simulation in optional demo modules. |
| [D3 zoom](https://d3js.org/d3-zoom) | Invert coordinates to preserve the time under the cursor during zoom, subject to dataset bounds. |

## Decisions visible in the code

An early preview reset canvas dimensions every redraw. The controller now reallocates only when the pixel dimensions change and coalesces invalidations with requestAnimationFrame. A preview zoom limit based on candle count hid older data across long gaps. Bounds now use elapsed time. On narrow screens, an overlaid inspector obscured part of the selection, so portrait mode gives the inspector its own grid row. At 667 × 375 in Chromium touch emulation this arrangement left only 77 CSS pixels of chart height. A side panel and separate toolbar increased that to 219 CSS pixels in the same Journey scenario.

A late revision can change a chart after a user has inspected it. Integrity keeps the latest historical OHLC correction and lets the user temporarily preview the original candle. The view never rewrites accepted data. Corrections use per-bar revision numbers, independent of arrival time. The simulator supplies controlled fault cases. A provider refresh can legitimately revise a closed bar.

Journey measures first close to last close. For each observed close, track the earlier running peak and retain the lowest ratio of current close to that peak minus one. Using a candle's high followed by its low would assume an intrabar order that OHLC cannot prove. Flat moves are ignored in reversal counts. The endpoint return uses the first and last observed bars inside the selection. Coverage counts all requested time slots. These percentage metrics target positive prices.

The chart leaves authentication, reconnection and the provider-specific price stream with the host. This keeps the embed independent of Twelve Data. Indicator catalogs, order entry and persistent accounts were outside the two inspection workflows.


## What should count as a correction?

Three different clocks matter. A candle has a bucket time. A price observation has an event time. The application receives it later, sometimes out of sequence. Conflating these turns old messages into apparent price moves.

| Incoming data | Decision | Reason |
| --- | --- | --- |
| Same candle and equal revision | Drop and count the duplicate | Replaying a snapshot should be idempotent. |
| Same candle and lower revision | Keep the newer snapshot | Arrival order cannot establish freshness. |
| Earlier candle and higher revision | Accept the corrected history | The timestamp identifies the bucket, not its version. |
| Empty time slot | Leave space until a bar arrives | Carrying the prior close forward would imply an observation. |

The market adapter builds candle snapshots from event times and assigns local revisions. They are local ordering metadata, not exchange-issued trade IDs. A repeated timestamp and price can be coalesced before the chart sees it. Consequently, the inspector's duplicate count describes the snapshot layer only.

## Why replay two lines?

A dropped stale update leaves no mark on a correct price chart. To show its effect, the demo applies the same normalized events to the library's Series reducer and a second model that always takes the last arriving close for each timestamp. The synthetic example makes the distinction reproducible. The comparison models one specific alternative policy and makes no claim about another vendor's behavior.

Recording the full wire stream would make retention grow with session length. Instead, each feed selection owns a bounded in-memory window. Initial context includes up to 24 history bars. After the first eviction, comparisons use only the retained 120 events. Earlier revisions may be unavailable, so replay is a windowed comparison, not a complete reconstruction. Switching symbol or timeframe starts a new recording.

## Porting boundary

A Dart port can start with the test fixtures in [core.test.mjs](tests/core.test.mjs). Preserve UTC milliseconds, per-bucket revision ordering, selection in time coordinates and the inverse relationship between time and x. Port [Series](src/pulse/series.ts) and [Scale](src/core/Scale.ts) first. Replace pointer capture, animation scheduling, ResizeObserver and Canvas calls with host equivalents. Keep subscriptions and provider credentials outside the drawing layer. This is a porting plan. Only the web implementation has been tested.
