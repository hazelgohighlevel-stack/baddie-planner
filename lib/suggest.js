// Turns an email into a short list of proposed tasks.
// Uses Claude through the Vercel AI Gateway when available, otherwise a simple rule-based reader.

const MODEL = process.env.AI_MODEL || 'anthropic/claude-haiku-5.5';

export async function suggestTasks({ subject, from, text }, oidcToken) {
  const body = (text || '').slice(0, 12000);
  const key = process.env.AI_GATEWAY_API_KEY || oidcToken || process.env.VERCEL_OIDC_TOKEN;
  if (key) {
    try {
      const tasks = await aiSuggest({ subject, from, body }, key);
      if (tasks.length) return { tasks, source: 'ai' };
    } catch (e) {
      console.error('AI suggest failed, using basic reader:', e.message);
    }
  }
  return { tasks: basicSuggest(subject, body), source: 'basic' };
}

async function aiSuggest({ subject, from, body }, key) {
  const prompt = `You help a virtual assistant (VA) plan work from a client's email.
Read the email and list the concrete tasks the VA needs to do, in the order they should be done.
Each task: a short action title (start with a verb, max 80 characters) and one sentence of notes with any key details (dates, links, names, amounts) from the email.
If the email is only an automated notice with nothing to do, return one task that says how to follow up, or an empty list.
Reply with JSON only, shaped like {"tasks":[{"title":"...","notes":"..."}]}. At most 8 tasks.

From: ${from}
Subject: ${subject}

${body}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1200,
        temperature: 0.2,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || `AI Gateway ${r.status}`);
    const out = j.choices?.[0]?.message?.content || '';
    const json = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    return (json.tasks || [])
      .filter((t) => t?.title)
      .slice(0, 8)
      .map((t) => ({ title: String(t.title).slice(0, 120), notes: String(t.notes || '').slice(0, 600) }));
  } finally {
    clearTimeout(timer);
  }
}

const ACTION = /\b(please|pls|can you|could you|would you|need(s)? to|make sure|don't forget|remember to|let's|kindly|must|should|update|send|create|set up|setup|schedule|book|fix|review|prepare|draft|post|upload|add|remove|follow up|reply|call|email|check|confirm|design|write|edit|publish|invoice|pay|reschedule|cancel)\b/i;

export function basicSuggest(subject, text) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^>/.test(l));
  // stop at the quoted reply / signature
  const cut = lines.findIndex((l) => /^(on .+ wrote:|-- ?$|sent from my|best,?$|regards,?$|thanks,?$|thank you,?$|cheers,?$)/i.test(l));
  const body = cut > 0 ? lines.slice(0, cut) : lines;
  const items = [];
  const push = (s) => {
    const t = s.replace(/^([-*•·]|\d+[.)]|[a-z][.)])\s+/i, '').replace(/\s+/g, ' ').trim();
    if (t.length >= 6 && t.length <= 200 && !items.some((x) => x.title.toLowerCase() === t.toLowerCase())) items.push({ title: t.length > 100 ? t.slice(0, 97) + '…' : t, notes: t.length > 100 ? t : '' });
  };
  const isItem = (l) => /^([-*•·]|\d+[.)])\s+/.test(l);
  body.filter(isItem).forEach(push);
  {
    body
      .filter((l) => !isItem(l))
      .flatMap((l) => l.split(/(?<=[.!?])\s+/))
      .filter((x) => !/:$/.test(x))
      .filter((s) => ACTION.test(s) && !/unsubscribe|privacy|view in browser/i.test(s))
      .forEach(push);
  }
  if (!items.length) items.push({ title: `Follow up: ${subject}`.slice(0, 100), notes: '' });
  return items.slice(0, 8);
}
