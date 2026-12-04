import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { handlePreviewApi, json } from '../server/web-api.ts';

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const allowedOrigin = process.env.CORS_ORIGIN || 'http://localhost:8081';
const fixture = process.env.VOICE_PULSE_FIXTURE_API === 'true';

const server = createServer(async (incoming, outgoing) => {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (typeof value === 'string') headers.set(name, value);
    if (Array.isArray(value)) headers.set(name, value.join(', '));
  }
  let response;
  try {
    if (incoming.method === 'OPTIONS') {
      response = new Response(null, { status: 204 });
    } else {
      const hasBody = incoming.method !== 'GET' && incoming.method !== 'HEAD';
      const request = new Request(new URL(incoming.url || '/', `http://${host}:${port}`), {
        method: incoming.method,
        headers,
        ...(hasBody ? { body: Readable.toWeb(incoming), duplex: 'half' } : {}),
      });
      response = await handlePreviewApi(request, fixture);
    }
  } catch {
    response = json({ error: 'The local API could not process the request.' }, 500);
  }

  const responseHeaders = Object.fromEntries(response.headers);
  if (headers.get('origin') === allowedOrigin) {
    responseHeaders['access-control-allow-origin'] = allowedOrigin;
    responseHeaders['access-control-allow-methods'] = 'GET, POST, OPTIONS';
    responseHeaders['access-control-allow-headers'] = 'Content-Type';
    responseHeaders.vary = 'Origin';
  }
  outgoing.writeHead(response.status, responseHeaders);
  outgoing.end(Buffer.from(await response.arrayBuffer()));
});

server.listen(port, host, () => {
  console.log(`VOICE Pulse local API at http://${host}:${port} (fixtures ${fixture ? 'enabled' : 'disabled'})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close());
}
