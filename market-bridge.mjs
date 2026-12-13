// Local demo only. The browser never receives the provider key.
import WebSocket, { WebSocketServer } from 'ws';
const key = process.env.TWELVE_DATA_API_KEY?.trim();
if (!key)
  throw Error('Set TWELVE_DATA_API_KEY in .env and restart the bridge.');
const intervals = new Map([
  [60000, '1min'],
  [300000, '5min'],
  [900000, '15min'],
  [3600000, '1h'],
  [86400000, '1day'],
]);
const symbols = new Set([
  'BTC/USD',
  'ETH/USD',
  'AAPL',
  'NVDA',
  'MSFT',
  'EUR/USD',
]);
const server = new WebSocketServer({
  host: '127.0.0.1',
  port: 8787,
  maxPayload: 1024,
  verifyClient: ({ origin, req }) =>
    /^http:\/\/(localhost|127\.0\.0\.1):5173$/.test(origin) &&
    req.headers.host === '127.0.0.1:8787',
});
server.on('listening', () =>
  console.log('Market bridge ready. Open http://localhost:5173/?feed=market'),
);
server.on('error', () => {
  console.error('Cannot bind port 8787. Check for an existing bridge.');
  process.exitCode = 1;
});
server.on('connection', (client, req) => {
  const query = new URL(req.url, 'http://localhost').searchParams;
  const symbol = query.get('symbol'),
    step = Number(query.get('step'));
  if (!symbols.has(symbol) || !intervals.has(step)) {
    client.close(1008, 'Unsupported request');
    return;
  }
  const abort = new AbortController();
  const upstream = new WebSocket(
    'wss://ws.twelvedata.com/v1/quotes/price?apikey=' + encodeURIComponent(key),
    { handshakeTimeout: 12000 },
  );
  let lastMessage = Date.now(),
    closed = false;
  function send(packet) {
    if (!closed && client.readyState === WebSocket.OPEN)
      client.send(JSON.stringify(packet));
  }
  const heartbeat = setInterval(() => {
    if (Date.now() - lastMessage > 45000) return stop();
    if (upstream.readyState === WebSocket.OPEN)
      upstream.send('{"action":"heartbeat"}');
  }, 10000);
  function stop(reason) {
    if (closed) return;
    if (reason) send({ error: reason });
    closed = true;
    abort.abort();
    clearInterval(heartbeat);
    upstream.terminate();
    client.close();
  }
  client.on('error', () => stop());
  client.on('close', () => stop());
  upstream.on('error', () => stop());
  upstream.on('close', () => stop());
  upstream.on('open', () =>
    upstream.send(
      JSON.stringify({ action: 'subscribe', params: { symbols: symbol } }),
    ),
  );
  upstream.on('message', (raw) => {
    let event;
    try {
      event = JSON.parse(raw.toString());
    } catch {
      return;
    }
    lastMessage = Date.now();
    if (
      event.event === 'subscribe-status' &&
      (event.status === 'error' || event.fails?.length)
    )
      return stop(
        'Subscription rejected. Check symbol access and WebSocket limits.',
      );
    if (event.event === 'error')
      return stop('Provider rejected the stream. Check account permissions.');
    if (event.event === 'price' && event.symbol === symbol) {
      const time = Number(event.timestamp) * 1000,
        price = Number(event.price);
      if (
        Number.isSafeInteger(time) &&
        time > 0 &&
        Number.isFinite(price) &&
        price > 0
      )
        send({ time, price });
    }
  });
  async function history() {
    const params = new URLSearchParams({
      symbol,
      interval: intervals.get(step),
      timezone: 'UTC',
      outputsize: '500',
      order: 'asc',
    });
    try {
      const response = await fetch(
        'https://api.twelvedata.com/time_series?' + params,
        {
          headers: { Authorization: 'apikey ' + key },
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
        },
      );
      const json = await response.json();
      if (!response.ok || !json.values?.length) {
        const code = Number(json.code) || response.status;
        return stop(
          'History unavailable (' +
            code +
            '). Check credits, key and symbol access.',
        );
      }
      const rows = json.values
        .map((row) => {
          const time = Date.parse(
            row.datetime.replace(' ', 'T') +
              (row.datetime.includes(' ') ? 'Z' : 'T00:00:00Z'),
          );
          return {
            time,
            open: Number(row.open),
            high: Number(row.high),
            low: Number(row.low),
            close: Number(row.close),
          };
        })
        .sort((a, b) => a.time - b.time);
      // Retain the provider's session anchor for hour bars that open on the half hour.
      send({ rows });
    } catch {
      if (!closed) stop();
    }
  }
  void history();
});
