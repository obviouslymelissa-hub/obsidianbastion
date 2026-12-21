const KV_KEY = 'family_messages_v1';

const CREW = [
  'Captain Carter',
  'Co-Captain Pep Pep',
  'Mechanic Nima',
  'General Melissa'
];

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store'
    }
  });
}

function verifyPin(provided, expected) {
  const given = typeof provided === 'string' ? provided.trim() : '';
  const secret = typeof expected === 'string' ? expected.trim() : '';
  if (!secret || !given) return false;
  const length = Math.max(given.length, secret.length);
  let diff = given.length === secret.length ? 0 : 1;
  for (let i = 0; i < length; i++) {
    const left = i < given.length ? given.charCodeAt(i) : 0;
    const right = i < secret.length ? secret.charCodeAt(i) : 0;
    diff |= left ^ right;
  }
  return diff === 0;
}

function pinFrom(request, body) {
  const header = request.headers.get('X-Comms-Pin');
  if (typeof header === 'string' && header.trim()) return header;
  if (body && typeof body.pin === 'string') return body.pin;
  return '';
}

async function readMessages(kv) {
  if (!kv) return [];
  const raw = await kv.get(KV_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

export async function onRequestGet(context) {
  const provided = context.request.headers.get('X-Comms-Pin');
  if (!verifyPin(provided, context.env.FAMILY_COMMS_PIN)) {
    return json({ ok: false, error: 'Invalid PIN' }, 401);
  }
  const messages = await readMessages(context.env.COMMS_KV);
  return json({ ok: true, messages });
}

export async function onRequestPost(context) {
  let body = {};
  try {
    body = await context.request.json();
  } catch (e) {
    body = {};
  }
  const provided = pinFrom(context.request, body);
  if (!verifyPin(provided, context.env.FAMILY_COMMS_PIN)) {
    return json({ ok: false, error: 'Invalid PIN' }, 401);
  }

  const action = body && body.action;
  if (action === 'verify') {
    return json({ ok: true });
  }

  if (!context.env.COMMS_KV) {
    return json({ ok: false, error: 'Comms store unavailable' }, 503);
  }

  if (action === 'clear') {
    await context.env.COMMS_KV.put(KV_KEY, '[]');
    return json({ ok: true, messages: [] });
  }

  if (action === 'send') {
    const sender = typeof body.sender === 'string' ? body.sender.trim() : '';
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!CREW.includes(sender)) {
      return json({ ok: false, error: 'Unknown crew member' }, 400);
    }
    if (text.length < 1 || text.length > 500) {
      return json({ ok: false, error: 'Message must be 1 to 500 characters' }, 400);
    }
    const messages = await readMessages(context.env.COMMS_KV);
    const message = {
      id: crypto.randomUUID(),
      sender: sender,
      text: text,
      ts: new Date().toISOString()
    };
    messages.push(message);
    const kept = messages.slice(-80);
    await context.env.COMMS_KV.put(KV_KEY, JSON.stringify(kept));
    return json({ ok: true, message: message, messages: kept });
  }

  return json({ ok: false, error: 'Unknown action' }, 400);
}
