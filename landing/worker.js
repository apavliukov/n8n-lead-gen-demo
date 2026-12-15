// Serves the landing page as static assets and forwards the order form to the n8n webhook.
// The webhook address is the WEBHOOK_URL variable set in the Cloudflare dashboard, so the
// repository does not name the server, and the page needs no CORS.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/order') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    // A fixed cause in the answer, the details only in the Worker's logs: an error message can carry the webhook address.
    if (!env.WEBHOOK_URL) return new Response('WEBHOOK_URL is not set on the Worker', { status: 500 });

    let response;
    try {
      response = await fetch(env.WEBHOOK_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // The intake stores the customer's IP for the Meta event; without this it would see the Worker's.
          'X-Real-IP': request.headers.get('CF-Connecting-IP') ?? '',
        },
        body: await request.text(),
      });
    } catch (error) {
      console.error('Forwarding the order failed:', error);
      return new Response('The webhook is unreachable', { status: 502 });
    }
    return new Response(response.body, { status: response.status, headers: { 'Content-Type': 'application/json' } });
  },
};
