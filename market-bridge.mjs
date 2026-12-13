import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import WebSocket, { WebSocketServer } from 'ws';
const key = process.env.TWELVE_DATA_API_KEY?.trim();
const hosted = Boolean(process.env.PORT);
const port = Number(process.env.PORT || 8787);
if (!key && !hosted) throw Error('Set TWELVE_DATA_API_KEY in .env');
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
// Only serve packaged assets. Never map requests to the project directory.
const assets = new Map();
if (hosted) {
  let html = readFileSync('dist/index.html', 'utf8');
  if (key) html = html.replace('</head>', '<meta name="pulse-market" content="enabled"></head>');
  assets.set('/', ['text/html; charset=utf-8', html]);
  assets.set('/benchmark.html', ['text/html; charset=utf-8', readFileSync('dist/benchmark.html')]);
  for (const dir of ['assets','lib']) {
    for (const file of readdirSync(join('dist',dir))) {
      const mime = {'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}[extname(file)];
      if(mime) assets.set('/'+dir+'/'+file,[mime,readFileSync(join('dist',dir,file))]);
    }
  }
}
const http = createServer((req,res)=>{
  const path = req.url.split('?')[0];
  if(path==='/healthz'){res.writeHead(200,{'Content-Type':'text/plain'});res.end('ok');return}
  const asset=assets.get(path==='/index.html'?'/':path);
  if(!asset){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':asset[0],'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'});
  res.end(asset[1]);
});
const server=new WebSocketServer({
  server:http, path:hosted?'/market':'/', maxPayload:1024,
  verifyClient:({origin,req})=>{
    if(!key)return false;
    if(hosted){
      const name=process.env.RENDER_EXTERNAL_HOSTNAME || req.headers.host;
      return req.headers.host===name && origin==='https://'+name;
    }
    return ['http://localhost:5173','http://127.0.0.1:5173'].includes(origin)&&req.headers.host==='127.0.0.1:8787';
  }
});
http.listen(port,hosted?'0.0.0.0':'127.0.0.1',()=>console.log('PulseChart running on '+port+(key?' with market enabled':' in sample mode')));
const requests=[];
server.on('connection', (client, req) => {
  const query = new URL(req.url, 'http://localhost').searchParams;
  const symbol = query.get('symbol'),
    step = Number(query.get('step'));
  const seconds = step === 1000 || step === 10000;
  if (!symbols.has(symbol) || (!seconds && !intervals.has(step))) {
    client.close(1008, 'Unsupported request');
    return;
  }
  // Bound provider traffic on the public demo.
  if(hosted){
    const now=Date.now()
    while(requests.length && requests[0]<=now-60000)requests.shift()
    if(requests.length>=8 || server.clients.size>3){
      client.send(JSON.stringify({error:'Demo at capacity. Try Sample or retry in one minute.'}))
      client.close(1013);return
    }
    requests.push(now)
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
  // Sub-minute candles are assembled from observed WebSocket prices only.
  if (!seconds) void history();
});
