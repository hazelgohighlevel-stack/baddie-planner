// Turns an email (and its PDF / text attachments) into a short list of proposed tasks.
// Uses Claude through the Vercel AI Gateway when available, otherwise a simple rule-based reader.

const MODEL = process.env.AI_MODEL || 'anthropic/claude-haiku-5.5';

export async function suggestTasks({ subject, from, text, date }, files, oidcToken) {
  const body = (text || '').slice(0, 20000);
  const key = process.env.AI_GATEWAY_API_KEY || oidcToken || process.env.VERCEL_OIDC_TOKEN;
  let aiError = '';
  if (process.env.GEMINI_API_KEY) {
    try {
      const tasks = await geminiSuggest({ subject, from, body, date }, files, process.env.GEMINI_API_KEY);
      return { tasks, source: 'ai' };
    } catch (e) {
      aiError = e.message;
      console.error('Gemini suggest failed:', e.message);
    }
  } else if (key) {
    try {
      const tasks = await aiSuggest({ subject, from, body, date }, files, key);
      return { tasks, source: 'ai' };
    } catch (e) {
      aiError = e.message;
      console.error('AI suggest failed, using basic reader:', e.message);
    }
  }
  return { tasks: basicSuggest(subject, body), source: 'basic', aiError: aiError ? friendly(aiError) : 'not set up' };
}

function friendly(msg) {
  if (/credit card/i.test(msg)) return 'no AI key is connected yet';
  if (/quota|rate|exhausted/i.test(msg)) return 'the free AI limit for today was reached';
  return msg.slice(0, 160);
}

const TZ = process.env.APP_TZ || 'America/New_York';

function promptFor({ subject, from, body, date }, fileNames) {
  const now = new Date();
  const today = now.toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const sent = date ? new Date(date).toLocaleString('en-US', { timeZone: TZ, dateStyle: 'full', timeStyle: 'short' }) : 'unknown';
  return `You are the planning assistant for a virtual assistant (VA). A client sent the VA the email below${fileNames.length ? ` with ${fileNames.length} attached file(s): ${fileNames.join(', ')}. Read the attachments too, they often hold the real task list` : ''}.

Your job: work out exactly what the VA personally has to DO, as separate tasks they can put on their board.

Analyse every request before you turn it into a task:
1. Find each instruction aimed at the VA ("can you edit…", "please send…", "your Monday task is…", "test the booking page", "schedule these posts"). Also catch tasks the client lists by day, deadline or numbered list.
2. Decide if it is really work for the VA. Leave out: things the client or a system does on its own (an email that "sends" automatically, a meeting the client attends), status updates, FYIs, greetings, signatures, legal footers, and any link on its own line. If something sends automatically but the VA must build, load or schedule it first, the task is that preparation work, e.g. "Schedule Email #1 (holiday offer) for Tue Dec 1, 9 AM ET".
3. Merge lines that belong to one piece of work into one task, and put its steps in "checklist" (e.g. one "Test the booking page" task whose checklist has: submit the form, confirm the text reminder, check the tracked links). Put URLs, codes, names, amounts and other details in "notes", never as their own task.
4. Write the title as a clear action starting with a strong verb (Edit, Create, Schedule, Send, Test, Update, Book, Reply, Review…), naming the exact thing, max 90 characters. Do not copy raw sentences, times or links as the title.
5. If the client gave a deadline or day/time for it, put it in "due" as local time "YYYY-MM-DDTHH:mm" (${TZ}). Today is ${today}; the email was sent ${sent}. Resolve words like "Monday" or "tomorrow" from those dates. Use null when no time is given.
6. Order the tasks in the order the VA should do them (earliest deadline / prerequisite first).
7. "why": a few words quoting or pointing to where the client asked for it.

If the email has nothing for the VA to do (e.g. an automated booking or cancellation notice), return at most one task such as "Follow up with <name> about the cancelled call" only if a follow-up clearly makes sense, otherwise an empty list.

Reply with JSON only, no other text:
{"tasks":[{"title":"...","notes":"...","checklist":["..."],"due":"YYYY-MM-DDTHH:mm" or null,"why":"..."}]}
At most 10 tasks.

From: ${from}
Subject: ${subject}

${body}`;
}

async function aiSuggest(mail, files = [], key) {
  const parts = [{ type: 'text', text: promptFor(mail, files.map((f) => f.name)) }];
  for (const f of files) {
    if (f.kind === 'pdf') parts.push({ type: 'file', file: { data: f.data.toString('base64'), media_type: 'application/pdf', filename: f.name } });
    else parts.push({ type: 'text', text: `--- Attached file: ${f.name} ---\n${f.data.toString('utf8').slice(0, 20000)}` });
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 50000);
  try {
    const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 3000,
        temperature: 0.1,
        messages: [{ role: 'user', content: parts }],
      }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || `AI Gateway ${r.status}`);
    const out = j.choices?.[0]?.message?.content || '';
    const json = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
    return (json.tasks || [])
      .filter((t) => t?.title)
      .slice(0, 10)
      .map((t) => ({
        title: String(t.title).slice(0, 120),
        notes: String(t.notes || '').slice(0, 1500),
        checklist: Array.isArray(t.checklist) ? t.checklist.map(String).filter(Boolean).slice(0, 15) : [],
        due: typeof t.due === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t.due) ? t.due : null,
        why: String(t.why || '').slice(0, 200),
      }));
  } finally {
    clearTimeout(timer);
  }
}

async function geminiSuggest(mail, files = [], apiKey) {
  const parts = [{ text: promptFor(mail, files.map((f) => f.name)) }];
  for (const f of files) {
    if (f.kind === 'pdf') parts.push({ inline_data: { mime_type: 'application/pdf', data: f.data.toString('base64') } });
    else parts.push({ text: `--- Attached file: ${f.name} ---\n${f.data.toString('utf8').slice(0, 20000)}` });
  }
  const model = process.env.GEMINI_MODEL || 'gemini-flash-latest';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 50000);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.1, responseMimeType: 'application/json', maxOutputTokens: 4000 } }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || `Gemini ${r.status}`);
    const out = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
    return cleanTasks(JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)));
  } finally {
    clearTimeout(timer);
  }
}

function cleanTasks(json) {
  return (json.tasks || [])
    .filter((t) => t?.title)
    .slice(0, 10)
    .map((t) => ({
      title: String(t.title).slice(0, 120),
      notes: String(t.notes || '').slice(0, 1500),
      checklist: Array.isArray(t.checklist) ? t.checklist.map(String).filter(Boolean).slice(0, 15) : [],
      due: typeof t.due === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t.due) ? t.due : null,
      why: String(t.why || '').slice(0, 200),
    }));
}

const ACTION = /\b(please|pls|can you|could you|would you|need(s)? to|make sure|don't forget|remember to|kindly|must|update|send|create|set up|setup|schedule|book|fix|review|prepare|draft|post|upload|add|remove|follow up|reply|call|email|check|confirm|design|write|edit|publish|invoice|reschedule|test)\b/i;
const URLISH = /(https?:\/\/|www\.|\b[\w-]+\.(com|net|org|co|io)\/?\S*)/i;

export function basicSuggest(subject, text) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^>/.test(l));
  const cut = lines.findIndex((l) => /^(on .+ wrote:|-- ?$|sent from my|best,?$|regards,?$|thanks,?$|thank you,?$|cheers,?$)/i.test(l));
  const body = cut > 0 ? lines.slice(0, cut) : lines;
  const items = [];
  const push = (s) => {
    const t = s.replace(/^([-*•·]|\d+[.)]|[a-z][.)])\s+/i, '').replace(/\s+/g, ' ').trim();
    // skip link-only lines and lines that are mostly a URL
    const noUrl = t.replace(/\S*(https?:\/\/|www\.|\.com\/|\.com\?)\S*/gi, '').trim();
    if (noUrl.length < 8 || (URLISH.test(t) && noUrl.split(' ').length < 3)) return;
    if (!ACTION.test(t)) return;
    if (t.length >= 6 && t.length <= 240 && !items.some((x) => x.title.toLowerCase() === t.toLowerCase())) items.push({ title: t.length > 100 ? t.slice(0, 97) + '…' : t, notes: t.length > 100 ? t : '', checklist: [], due: null });
  };
  const isItem = (l) => /^([-*•·]|\d+[.)])\s+/.test(l);
  body.filter(isItem).forEach(push);
  body
    .filter((l) => !isItem(l))
    .flatMap((l) => l.split(/(?<=[.!?])\s+/))
    .filter((x) => !/:$/.test(x) && !/unsubscribe|privacy|view in browser/i.test(x))
    .forEach(push);
  if (!items.length) items.push({ title: `Follow up: ${subject}`.slice(0, 100), notes: '', checklist: [], due: null });
  return items.slice(0, 8);
}
