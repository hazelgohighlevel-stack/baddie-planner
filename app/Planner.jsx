'use client';

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Crown from './Crown';

// ---------- helpers ----------
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const STATUSES = [
  { id: 'deps', name: 'Key dependencies', hint: 'Waiting on the client: logins, files, approvals, info' },
  { id: 'todo', name: 'To do' },
  { id: 'doing', name: 'Doing' },
  { id: 'done', name: 'Done' },
];
const CARD_COLORS = ['#145CD6', '#7C3AED', '#DB2777', '#E11D48', '#EA580C', '#D97706', '#B68A42', '#16A34A', '#0F766E', '#0891B2', '#475569', '#102544'];
const CLIENT_COLORS = ['#145CD6', '#102544', '#B68A42', '#C2410C', '#0F766E', '#7C3AED', '#BE185D', '#4D7C0F'];

function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const off = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}
function fromLocalInput(v) {
  return v ? new Date(v).toISOString() : null;
}
function fmtDateTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
function dayKey(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
function hours(ms) {
  const h = ms / 3600e3;
  return h < 10 ? h.toFixed(2) : h.toFixed(1);
}
function trackedMs(task, from = 0, to = Infinity) {
  let ms = 0;
  for (const l of task.timeLogs || []) {
    const s = Math.max(new Date(l.start).getTime(), from);
    const e = Math.min(new Date(l.end).getTime(), to);
    if (e > s) ms += e - s;
  }
  if (task.runningSince) {
    const s = Math.max(new Date(task.runningSince).getTime(), from);
    const e = Math.min(Date.now(), to);
    if (e > s) ms += e - s;
  }
  return ms;
}
function isOverdue(t) {
  return t.finish && t.status !== 'done' && new Date(t.finish).getTime() < Date.now();
}
function emailOnly(s = '') {
  const m = /<([^>]+)>/.exec(s);
  return m ? m[1] : s;
}
function nameOnly(s = '') {
  const n = s.replace(/<[^>]+>/, '').replace(/"/g, '').trim();
  return n || emailOnly(s);
}

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) {
    window.location.href = '/';
    throw new Error('Signed out');
  }
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}

// ---------- main ----------
export default function Planner() {
  const [data, setData] = useState(null);
  const [view, setView] = useState('board');
  const [clientFilter, setClientFilter] = useState('all');
  const [labelFilter, setLabelFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // task draft
  const [editingClient, setEditingClient] = useState(null);
  const [toast, setToast] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [, tick] = useState(0);
  const [navOpen, setNavOpen] = useState(false);
  const [menu, setMenu] = useState(null); // right-click color menu { x, y, clientId, task }
  const openMenu = useCallback((e, clientId, task = null) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: Math.min(e.clientX, window.innerWidth - 300), y: Math.min(e.clientY, window.innerHeight - 260), clientId, task });
  }, []);

  const say = useCallback((msg, bad = false) => {
    setToast({ msg, bad });
    setTimeout(() => setToast(null), bad ? 7000 : 3500);
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await api('/api/data');
      setData(d);
      return d;
    } catch (e) {
      say(e.message, true);
    }
  }, [say]);

  useEffect(() => {
    load().then((d) => {
      const qs = new URLSearchParams(window.location.search);
      const v = qs.get('view');
      if (['board', 'calendar', 'review', 'notes', 'clients', 'time', 'settings'].includes(v)) setView(v);
      if (qs.get('connected')) say('Google connected. Gmail and Drive are ready.');
      if (qs.get('error')) say(qs.get('error'), true);
      if (qs.get('connected') || qs.get('error') || v) window.history.replaceState(null, '', '/');
      const id = qs.get('task');
      const t = d?.tasks.find((x) => x.id === id);
      if (t) setEditing(structuredClone(t));
    });
  }, [load]);

  // keep running timers ticking
  useEffect(() => {
    const i = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(i);
  }, []);

  const save = useCallback(
    async (kind, doc) => {
      const key = { client: 'clients', project: 'projects', task: 'tasks', note: 'notes' }[kind];
      if (key) {
        setData((d) => {
          const list = d[key].filter((x) => x.id !== doc.id);
          return { ...d, [key]: [...list, doc] };
        });
      }
      if (kind === 'setting') setData((d) => ({ ...d, settings: doc }));
      try {
        const r = await api('/api/data', { method: 'POST', body: JSON.stringify({ kind, doc }) });
        if (key) setData((d) => ({ ...d, [key]: d[key].map((x) => (x.id === doc.id ? r.doc : x)) }));
        r.warnings?.forEach((w) => say(w, true));
        return r.doc;
      } catch (e) {
        say(e.message, true);
      }
    },
    [say]
  );

  const remove = useCallback(
    async (kind, id) => {
      const key = { client: 'clients', project: 'projects', task: 'tasks', inbox: 'inbox', note: 'notes' }[kind];
      setData((d) => ({ ...d, [key]: d[key].filter((x) => x.id !== id) }));
      try {
        await api(`/api/data?kind=${kind}&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch (e) {
        say(e.message, true);
      }
    },
    [say]
  );

  const syncGmail = async () => {
    if (!data?.account.googleEmail) {
      window.location.href = '/connect';
      return;
    }
    setSyncing(true);
    try {
      const r = await api('/api/gmail/sync', { method: 'POST' });
      await load();
      say(r.added ? `${r.added} new email${r.added > 1 ? 's' : ''} in To review` : 'No new client emails');
    } catch (e) {
      say(e.message, true);
    } finally {
      setSyncing(false);
    }
  };

  const clientsById = useMemo(() => Object.fromEntries((data?.clients || []).map((c) => [c.id, c])), [data]);

  const visibleTasks = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.tasks.filter(
      (t) =>
        !t.archived &&
        (clientFilter === 'all' || t.clientId === clientFilter) &&
        (!labelFilter || t.labels?.includes(labelFilter)) &&
        (!assigneeFilter || t.assignee === assigneeFilter) &&
        (!q || t.title.toLowerCase().includes(q) || (t.notes || '').toLowerCase().includes(q))
    );
  }, [data, clientFilter, labelFilter, assigneeFilter, search]);

  if (!data) {
    return (
      <div className="loading">
        <Crown size={56} />
        <p>Loading your planner…</p>
      </div>
    );
  }

  const team = data.settings.team || [];
  const activeClients = data.clients.filter((c) => !c.archived).sort((a, b) => a.name.localeCompare(b.name));

  const newTask = (over = {}) =>
    setEditing({
      id: uid(),
      title: '',
      notes: '',
      status: 'todo',
      clientId: clientFilter !== 'all' ? clientFilter : activeClients[0]?.id || '',
      projectId: '',
      labels: [],
      start: null,
      finish: null,
      assignee: '',
      checklist: [],
      files: [],
      timeLogs: [],
      createdAt: new Date().toISOString(),
      _new: true,
      ...over,
    });

  const toggleTimer = async (task) => {
    const t = { ...task };
    if (t.runningSince) {
      t.timeLogs = [...(t.timeLogs || []), { start: t.runningSince, end: new Date().toISOString() }];
      t.runningSince = null;
    } else {
      // stop any other running timer first
      for (const other of data.tasks.filter((x) => x.runningSince && x.id !== t.id)) {
        await save('task', {
          ...other,
          timeLogs: [...(other.timeLogs || []), { start: other.runningSince, end: new Date().toISOString() }],
          runningSince: null,
        });
      }
      t.runningSince = new Date().toISOString();
      if (t.status === 'todo') t.status = 'doing';
    }
    const saved = await save('task', t);
    if (editing?.id === t.id && saved) setEditing((e) => ({ ...e, timeLogs: saved.timeLogs, runningSince: saved.runningSince, status: saved.status }));
    return saved;
  };

  const running = data.tasks.find((t) => t.runningSince);

  // Saves a task draft without closing it. Returns the saved task, or null if it can't be saved.
  const persistDraft = async (t) => {
    const { _new, _inboxId, _suggest, ...doc } = t;
    if (!doc.title.trim()) { say('Give the task a title first', true); return null; }
    if (doc.start && doc.finish && new Date(doc.finish) < new Date(doc.start)) { say('Finish time is before start time', true); return null; }
    const prev = data.tasks.find((x) => x.id === doc.id);
    if (doc.status === 'done' && prev?.status !== 'done') doc.completedAt = new Date().toISOString();
    const saved = await save('task', doc);
    if (!saved) return null;
    if (_inboxId) {
      const m = data.inbox.find((x) => x.id === _inboxId);
      setData((d) => ({ ...d, inbox: d.inbox.filter((x) => x.id !== _inboxId) }));
      if (m) api('/api/data', { method: 'POST', body: JSON.stringify({ kind: 'inbox', doc: { ...m, status: 'approved', taskId: doc.id } }) }).catch(() => {});
    }
    return { saved, prev };
  };

  // Adds a subtask under a task (saving the main task first if it's new) and puts it on the board.
  const addSubtask = async (parent, { title, notes = '', checklist = [], due = null }) => {
    let p = parent;
    if (!data.tasks.some((x) => x.id === parent.id)) {
      const r = await persistDraft(parent);
      if (!r) return null;
      p = r.saved;
      setEditing((e) => (e && e.id === p.id ? { ...e, _new: false, _inboxId: undefined } : e));
    }
    const child = {
      id: uid(),
      title: title.trim(),
      notes,
      status: 'todo',
      clientId: p.clientId,
      projectId: p.projectId || '',
      goalId: p.goalId || '',
      parentId: p.id,
      labels: [],
      start: null,
      finish: due && !isNaN(new Date(due)) ? new Date(due).toISOString() : null,
      assignee: p.assignee || '',
      checklist: checklist.map((text) => ({ id: uid(), text, done: false })),
      files: [],
      timeLogs: [],
      createdAt: new Date().toISOString(),
      ...(p.source ? { source: p.source } : {}),
    };
    const saved = await save('task', child);
    if (saved) say(`Added "${saved.title}" under "${p.title}"`);
    return saved;
  };

  // Opens another task from inside the task window, saving the current one first.
  const openFromModal = async (current, next) => {
    if (current && current.title.trim()) {
      const r = await persistDraft(current);
      if (!r) return;
    }
    setEditing(structuredClone(next));
  };

  const NAV = [
    ['board', 'Board'],
    ['calendar', 'Calendar'],
    ['review', `To review${data.inbox.length ? ` (${data.inbox.length})` : ''}`],
    ['notes', 'Notes'],
    ['clients', 'Clients & goals'],
    ['time', 'Time'],
    ['settings', 'Settings'],
  ];

  return (
    <div className="app">
      <aside className={`side ${navOpen ? 'open' : ''}`}>
        <div className="brand">
          <Crown size={36} white />
          <div>
            <strong>Baddie Planner</strong>
            <small>BUILT FOR VAs</small>
          </div>
        </div>
        <nav>
          {NAV.map(([id, label]) => (
            <button key={id} className={view === id ? 'on' : ''} onClick={() => { setView(id); setNavOpen(false); }}>
              {label}
            </button>
          ))}
        </nav>
        <div className="side-head">
          <span>Clients</span>
          <button className="link light" onClick={() => setEditingClient({ id: uid(), name: '', color: CLIENT_COLORS[data.clients.length % CLIENT_COLORS.length], ownerEmail: '', senders: [], _new: true })}>
            + Add
          </button>
        </div>
        <div className="client-list">
          <button className={clientFilter === 'all' ? 'on' : ''} onClick={() => setClientFilter('all')}>
            <span className="dot" style={{ background: '#F2D2B8' }} /> All clients
          </button>
          {activeClients.map((c) => (
            <button key={c.id} className={clientFilter === c.id ? 'on' : ''} onClick={() => setClientFilter(c.id)} onContextMenu={(e) => openMenu(e, c.id)} title="Right-click to change this client's color">
              <span className="dot" style={{ background: c.color }} /> {c.name}
              <span className="count">{data.tasks.filter((t) => t.clientId === c.id && t.status !== 'done' && !t.archived).length || ''}</span>
            </button>
          ))}
        </div>
        <div className="side-foot">
          <span className="me">{data.user.name}</span>
          <span className="me-email">{data.user.email}</span>
          <a className="link light" href="/api/auth/logout">Sign out</a>
        </div>
      </aside>

      <main className="main">
        <header className="top">
          <button className="hamb" onClick={() => setNavOpen(!navOpen)} aria-label="Menu">☰</button>
          <h1>{NAV.find((n) => n[0] === view)[1].replace(/ \(\d+\)/, '')}{clientFilter !== 'all' && clientsById[clientFilter] ? <span className="crumb"> · {clientsById[clientFilter].name}</span> : null}</h1>
          {(view === 'board' || view === 'calendar') && (
            <div className="filters">
              <input placeholder="Search tasks" value={search} onChange={(e) => setSearch(e.target.value)} />
              <select value={labelFilter} onChange={(e) => setLabelFilter(e.target.value)}>
                <option value="">All labels</option>
                {data.settings.labels.map((l) => <option key={l.name}>{l.name}</option>)}
              </select>
              <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
                <option value="">Anyone responsible</option>
                {allEmails(data).map((e) => <option key={e}>{e}</option>)}
              </select>
            </div>
          )}
          <div className="top-actions">
            {running && (
              <button className="btn timer-pill" onClick={() => setEditing(structuredClone(running))} title="Timer running">
                ● {running.title.slice(0, 22)} · {hours(trackedMs(running))}h
              </button>
            )}
            <button className="btn ghost" onClick={syncGmail} disabled={syncing}>{syncing ? 'Checking…' : 'Check Gmail'}</button>
            <button className="btn primary" onClick={() => newTask()} disabled={!activeClients.length} title={activeClients.length ? '' : 'Add a client first'}>+ New task</button>
          </div>
        </header>

        {data.account.localStore && (
          <div className="banner">Preview mode: data is saved on this machine only. Connect the database to keep it for real.</div>
        )}
        {!data.account.googleEmail && data.account.googleAvailable && view !== 'settings' && (
          <div className="banner row">
            <span style={{ flex: 1 }}>Connect your Google account so client emails can become tasks and files save to Drive.</span>
            <a className="btn primary" href="/connect">Connect Google</a>
          </div>
        )}
        {!activeClients.length && view !== 'settings' && view !== 'notes' && (
          <div className="empty-hero">
            <h2>Start with your first client</h2>
            <p>Add a client, pick who is responsible for them, and list the email addresses their requests come from.</p>
            <button className="btn primary" onClick={() => setEditingClient({ id: uid(), name: '', color: CLIENT_COLORS[0], ownerEmail: '', senders: [], _new: true })}>+ Add client</button>
          </div>
        )}

        {view === 'board' && activeClients.length > 0 && (
          <Board onMenu={openMenu} tasks={visibleTasks} allTasks={data.tasks} clientsById={clientsById} labels={data.settings.labels} onOpen={(t) => setEditing(structuredClone(t))} onMove={(t, status) => save('task', { ...t, status, completedAt: status === 'done' ? new Date().toISOString() : null })} onNew={(status) => newTask({ status })} onTimer={toggleTimer} />
        )}
        {view === 'calendar' && activeClients.length > 0 && (
          <Calendar tasks={visibleTasks} clientsById={clientsById} onMenu={openMenu} onOpen={(t) => setEditing(structuredClone(t))} onNew={(date) => { const s = new Date(date); s.setHours(9, 0, 0, 0); const f = new Date(s); f.setHours(10); newTask({ start: s.toISOString(), finish: f.toISOString() }); }} />
        )}
        {view === 'review' && (
          <Review inbox={data.inbox} clientsById={clientsById} lastSync={data.settings.lastSync} onSync={syncGmail} syncing={syncing}
            onApprove={(m) => {
              const c = clientsById[m.clientId];
              newTask({
                title: m.subject,
                notes: `From ${m.from}\n\n${m.snippet}`,
                clientId: m.clientId,
                assignee: c?.ownerEmail || '',
                source: { gmailId: m.id, threadId: m.threadId, from: m.from, subject: m.subject, date: m.date },
                _inboxId: m.id,
                _suggest: true,
              });
            }}
            onDismiss={async (m) => {
              setData((d) => ({ ...d, inbox: d.inbox.filter((x) => x.id !== m.id) }));
              await api('/api/data', { method: 'POST', body: JSON.stringify({ kind: 'inbox', doc: { ...m, status: 'dismissed' } }) }).catch((e) => say(e.message, true));
            }}
          />
        )}
        {view === 'clients' && (
          <Clients data={data} clientFilter={clientFilter} onEditClient={(c) => setEditingClient(structuredClone(c))} save={save} remove={remove} onOpenTask={(t) => setEditing(structuredClone(t))} onNewTask={newTask} />
        )}
        {view === 'time' && <TimeView data={data} clientsById={clientsById} clientFilter={clientFilter} />}
        {view === 'settings' && <Settings data={data} save={save} />}
        {view === 'notes' && <Notes data={data} clientFilter={clientFilter} clientsById={clientsById} save={save} remove={remove} />}
      </main>

      {editing && (
        <TaskModal
          task={editing}
          setTask={setEditing}
          data={data}
          clientsById={clientsById}
          onClose={() => setEditing(null)}
          onTimer={toggleTimer}
          say={say}
          onAddSubtask={addSubtask}
          onAddLabel={(l) => save('setting', { ...data.settings, labels: [...data.settings.labels, l] })}
          onOpenTask={openFromModal}
          onSaveChild={(c) => save('task', c)}
          onSave={async (t) => {
            const r = await persistDraft(t);
            if (!r) return;
            const { saved, prev } = r;
            const notified = saved.assignee && saved.assignee !== prev?.assignee && saved.notified?.assigned === saved.assignee;
            say(notified ? `Saved, and ${saved.assignee} was notified` : 'Task saved');
            setEditing(null);
          }}
          onDelete={async (t) => {
            if (!confirmDelete(t.title)) return;
            await remove('task', t.id);
            setEditing(null);
          }}
        />
      )}
      {editingClient && (
        <ClientModal
          client={editingClient}
          data={data}
          onClose={() => setEditingClient(null)}
          onSave={async (c) => {
            const { _new, ...doc } = c;
            if (!doc.name.trim()) return say('Client needs a name', true);
            const saved = await save('client', doc);
            if (saved) {
              say(saved.driveFolderUrl ? 'Client saved with its Drive folder' : 'Client saved');
              setEditingClient(null);
            }
          }}
          onArchive={async (c) => {
            await save('client', { ...c, archived: !c.archived });
            setEditingClient(null);
            if (clientFilter === c.id) setClientFilter('all');
          }}
        />
      )}
      {menu && (
        <ColorMenu
          menu={menu}
          client={clientsById[menu.clientId]}
          onClose={() => setMenu(null)}
          onClientColor={async (color) => { const c = clientsById[menu.clientId]; setMenu(null); if (c) { await save('client', { ...c, color }); say(`${c.name} is now this color everywhere`); } }}
          onTaskColor={async (color) => { const t = data.tasks.find((x) => x.id === menu.task?.id); setMenu(null); if (t) await save('task', { ...t, color }); }}
        />
      )}
      {toast && <div className={`toast ${toast.bad ? 'bad' : ''}`}>{toast.msg}</div>}
    </div>
  );
}

function confirmDelete(name) {
  // eslint-disable-next-line no-alert
  return window.confirm(`Delete "${name}"? This cannot be undone.`);
}

function allEmails(data) {
  const set = new Set([data.user.email, ...(data.account.googleEmail ? [data.account.googleEmail] : []), ...(data.settings.team || []), ...data.clients.map((c) => c.ownerEmail).filter(Boolean)]);
  return [...set];
}

// ---------- Board ----------
function Board({ onMenu, tasks, allTasks, clientsById, labels, onOpen, onMove, onNew, onTimer }) {
  const byId = Object.fromEntries(allTasks.map((t) => [t.id, t]));
  const kids = {};
  allTasks.forEach((t) => { if (t.parentId) (kids[t.parentId] ||= []).push(t); });
  const [over, setOver] = useState(null);
  const sorted = (list) =>
    [...list].sort((a, b) => {
      const fa = a.finish ? new Date(a.finish).getTime() : Infinity;
      const fb = b.finish ? new Date(b.finish).getTime() : Infinity;
      return fa - fb;
    });
  return (
    <div className="board">
      {STATUSES.map((s) => {
        // subtasks live inside their main task's card, not as their own cards
        const list = sorted(tasks.filter((t) => (t.status || 'todo') === s.id && !(t.parentId && byId[t.parentId])));
        return (
          <section
            key={s.id}
            className={`col ${over === s.id ? 'over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setOver(s.id); }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              const id = e.dataTransfer.getData('text/plain');
              const t = tasks.find((x) => x.id === id);
              if (t && t.status !== s.id) onMove(t, s.id);
            }}
          >
            <div className="col-head">
              <h3 title={s.hint || ''}>{s.name}</h3>
              <span className="pill">{list.length}</span>
              <button className="link" onClick={() => onNew(s.id)}>+ Add</button>
            </div>
            {list.map((t) => (
              <TaskCard key={t.id} t={t} client={clientsById[t.clientId]} labels={labels} onOpen={onOpen} onTimer={onTimer} onToggleSub={(c) => onMove(c, c.status === 'done' ? 'todo' : 'done')} onMenu={onMenu} subtasks={kids[t.id] || []} />
            ))}
            {!list.length && <p className="col-empty">{s.hint || 'Drop tasks here'}</p>}
          </section>
        );
      })}
    </div>
  );
}

function TaskCard({ t, client, labels, onOpen, onTimer, onToggleSub, onMenu, subtasks = [] }) {
  const subDone = subtasks.filter((x) => x.status === 'done').length;
  const done = (t.checklist || []).filter((c) => c.done).length;
  const total = (t.checklist || []).length;
  const labelColor = (n) => labels.find((l) => l.name === n)?.color || '#102544';
  return (
    <article
      className={`card ${t.status === 'done' ? 'is-done' : ''}`}
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
      onClick={() => onOpen(t)}
      onContextMenu={(e) => onMenu?.(e, t.clientId, t)}
      style={t.color ? { borderLeftColor: t.color, background: `linear-gradient(135deg, ${t.color}2e, ${t.color}10 60%, rgba(255,255,255,.85))` } : { borderLeftColor: client?.color || '#102544' }}
    >
      <div className="card-client">{client?.name || 'No client'}{t.source ? ' · from email' : ''}</div>
      <h4>{t.title}</h4>
      {t.labels?.length > 0 && (
        <div className="chips">
          {t.labels.map((l) => <span key={l} className="chip" style={{ background: labelColor(l) }}>{l}</span>)}
        </div>
      )}
      <div className="card-meta">
        {t.finish && <span className={isOverdue(t) ? 'late' : ''}>{isOverdue(t) ? 'Overdue · ' : 'Due '}{fmtDateTime(t.finish)}</span>}
        {total > 0 && <span>☑ {done}/{total}</span>}
        {t.files?.length > 0 && <span>📎 {t.files.length}</span>}
        {trackedMs(t) > 0 && <span>⏱ {hours(trackedMs(t))}h</span>}
      </div>
      {subtasks.length > 0 && (
        <div className="card-subs" onClick={(e) => e.stopPropagation()}>
          <div className="card-subs-head">
            <span>Subtasks {subDone}/{subtasks.length}</span>
            <span className="bar"><span style={{ width: `${(subDone / subtasks.length) * 100}%` }} /></span>
          </div>
          {[...subtasks].sort((a, b) => (a.status === 'done') - (b.status === 'done') || (a.createdAt || '').localeCompare(b.createdAt || '')).map((c) => (
            <div key={c.id} className={`card-sub ${c.status === 'done' ? 'done' : ''}`}>
              <input type="checkbox" checked={c.status === 'done'} onChange={() => onToggleSub(c)} aria-label={`Mark ${c.title} done`} />
              <button className="sub-open" onClick={() => onOpen(c)}>{c.title}</button>
              {c.finish && c.status !== 'done' && <em className={isOverdue(c) ? 'late' : ''}>{fmtDateTime(c.finish).replace(/,? \d{1,2}:\d{2}.*$/, '')}</em>}
            </div>
          ))}
        </div>
      )}
      <div className="card-foot">
        <span className="who" title={t.assignee}>{t.assignee ? t.assignee.split('@')[0] : 'Unassigned'}</span>
        {t.status !== 'done' && (
          <button className={`mini ${t.runningSince ? 'running' : ''}`} onClick={(e) => { e.stopPropagation(); onTimer(t); }}>
            {t.runningSince ? '■ Stop' : '▶ Start'}
          </button>
        )}
      </div>
    </article>
  );
}

// ---------- Calendar ----------
function Calendar({ tasks, clientsById, onOpen, onNew, onMenu }) {
  const [cursor, setCursor] = useState(() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); return d; });
  const first = new Date(cursor);
  const startGrid = new Date(first);
  startGrid.setDate(1 - first.getDay());
  const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(startGrid); d.setDate(startGrid.getDate() + i); return d; });

  const byDay = useMemo(() => {
    const m = {};
    for (const t of tasks) {
      const s = t.start || t.finish;
      if (!s) continue;
      const e = t.finish || t.start;
      const d = new Date(s); d.setHours(0, 0, 0, 0);
      const end = new Date(e); end.setHours(0, 0, 0, 0);
      let n = 0;
      while (d <= end && n < 31) {
        (m[dayKey(d)] = m[dayKey(d)] || []).push(t);
        d.setDate(d.getDate() + 1);
        n++;
      }
    }
    return m;
  }, [tasks]);

  const today = dayKey(new Date());
  const unscheduled = tasks.filter((t) => !t.start && !t.finish && t.status !== 'done');
  return (
    <div className="cal-wrap">
      <div className="cal-head">
        <button className="btn ghost" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}>‹</button>
        <h2>{cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2>
        <button className="btn ghost" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}>›</button>
        <button className="btn ghost" onClick={() => { const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); setCursor(d); }}>Today</button>
      </div>
      <div className="cal">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="cal-dow">{d}</div>)}
        {days.map((d) => {
          const k = dayKey(d);
          const list = (byDay[k] || []).sort((a, b) => (a.start || a.finish).localeCompare(b.start || b.finish));
          return (
            <div key={k} className={`cal-day ${d.getMonth() !== cursor.getMonth() ? 'dim' : ''} ${k === today ? 'today' : ''}`} onDoubleClick={() => onNew(d)}>
              <div className="cal-num">{d.getDate()}</div>
              {list.slice(0, 4).map((t) => {
                const c = clientsById[t.clientId];
                const isStart = t.start && dayKey(t.start) === k;
                return (
                  <button key={t.id} className={`cal-item ${t.status === 'done' ? 'is-done' : ''} ${isOverdue(t) ? 'late' : ''}`} style={{ background: t.color || c?.color || '#102544' }} onClick={() => onOpen(t)} onContextMenu={(e) => onMenu(e, t.clientId, t)} title={`${t.title}${c ? ` · ${c.name}` : ''} (right-click to change color)`}>
                    {isStart ? `${fmtTime(t.start)} ` : ''}{t.title}
                  </button>
                );
              })}
              {list.length > 4 && <div className="more">+{list.length - 4} more</div>}
            </div>
          );
        })}
      </div>
      <p className="hint">Double-click a day to add a task there.</p>
      {unscheduled.length > 0 && (
        <div className="unscheduled">
          <h3>Not scheduled yet</h3>
          {unscheduled.map((t) => (
            <button key={t.id} className="chip-btn" onClick={() => onOpen(t)}>
              <span className="dot" style={{ background: clientsById[t.clientId]?.color }} /> {t.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Full email ----------
const emailCache = new Map();
function fmtSize(b) {
  if (!b) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}
function attUrl(id, a, dl) {
  const q = new URLSearchParams({ msg: id, att: a.id, name: a.name, type: a.mimeType });
  if (dl) q.set('dl', '1');
  return `/api/gmail/attachment?${q}`;
}

function EmailView({ id, clientId, clientName, onFileSaved, savedNames = [] }) {
  const [m, setM] = useState(emailCache.get(id) || null);
  const [err, setErr] = useState('');
  const [plain, setPlain] = useState(false);
  const [saving, setSaving] = useState({});
  const [saved, setSaved] = useState({});
  const frame = useRef(null);

  useEffect(() => {
    if (emailCache.has(id)) return;
    let live = true;
    api(`/api/gmail/message?id=${encodeURIComponent(id)}`)
      .then((r) => { emailCache.set(id, r); if (live) setM(r); })
      .catch((e) => live && setErr(e.message));
    return () => { live = false; };
  }, [id]);

  const fit = () => {
    const f = frame.current;
    try { if (f?.contentDocument?.body) f.style.height = Math.min(900, f.contentDocument.body.scrollHeight + 24) + 'px'; } catch {}
  };

  const toDrive = async (a) => {
    setSaving((s) => ({ ...s, [a.id]: true }));
    try {
      const f = await api('/api/gmail/attachment', { method: 'POST', body: JSON.stringify({ msg: id, att: a.id, name: a.name, mimeType: a.mimeType, clientId }) });
      setSaved((s) => ({ ...s, [a.id]: f }));
      onFileSaved?.(f);
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving((s) => ({ ...s, [a.id]: false }));
    }
  };

  if (err && !m) return <div className="email-box muted">Couldn't load this email: {err}</div>;
  if (!m) return <div className="email-box muted">Loading the full email…</div>;
  const html = m.html
    ? `<base target="_blank"><style>body{font:14px/1.55 -apple-system,Segoe UI,Roboto,sans-serif;color:#102544;margin:0;word-wrap:break-word}img{max-width:100%;height:auto}table{max-width:100%}</style>${m.html}`
    : '';
  return (
    <div className="email-box">
      <div className="email-meta small">
        <div><b>From</b> {m.from}</div>
        {m.to && <div><b>To</b> {m.to}</div>}
        {m.cc && <div><b>Cc</b> {m.cc}</div>}
        <div><b>Date</b> {fmtDateTime(m.date)}</div>
        {html && <button className="link" onClick={() => setPlain((x) => !x)}>{plain ? 'Show formatted' : 'Show plain text'}</button>}
      </div>
      {html && !plain ? (
        <iframe ref={frame} className="email-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcDoc={html} onLoad={fit} title="Email" />
      ) : (
        <pre className="email-text">{m.text || '(This email has no text.)'}</pre>
      )}
      {m.attachments.length > 0 && (
        <div className="email-atts">
          <div className="field-title">Attachments ({m.attachments.length})</div>
          {m.attachments.map((a) => {
            const done = saved[a.id] || (savedNames.includes(a.name) ? { url: null } : null);
            return (
              <div key={a.id} className="att">
                <span className="att-name">📎 {a.name} <span className="muted small">{fmtSize(a.size)}</span></span>
                <span className="row">
                  <a className="link" href={attUrl(id, a)} target="_blank" rel="noreferrer">View</a>
                  <a className="link" href={attUrl(id, a, true)}>Download</a>
                  {done ? (
                    done.url ? <a className="link ok" href={done.url} target="_blank" rel="noreferrer">✓ In Drive ↗</a> : <span className="ok small">✓ In Drive</span>
                  ) : (
                    <button className="link" disabled={saving[a.id]} onClick={() => toDrive(a)}>{saving[a.id] ? 'Saving…' : `Save to ${clientName || 'client'} Drive`}</button>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {err && <div className="small late">{err}</div>}
    </div>
  );
}

// ---------- Review tray ----------
function Review({ inbox, clientsById, lastSync, onSync, syncing, onApprove, onDismiss }) {
  const [open, setOpen] = useState({});
  return (
    <div className="review">
      <div className="review-head">
        <p className="muted">
          New emails from your clients' chosen senders land here. Turn each one into a task with one click, or dismiss it.
          {lastSync ? ` Last checked ${fmtDateTime(lastSync)}.` : ' Not checked yet.'}
        </p>
        <button className="btn ghost" onClick={onSync} disabled={syncing}>{syncing ? 'Checking…' : 'Check Gmail now'}</button>
      </div>
      {!inbox.length && <div className="empty">All caught up. Nothing to review.</div>}
      {inbox.map((m) => {
        const c = clientsById[m.clientId];
        return (
          <div key={m.id} className="mail">
            <span className="dot big" style={{ background: c?.color }} />
            <div className="mail-body">
              <div className="mail-top">
                <strong>{c?.name || 'Unknown client'}</strong>
                <span className="muted">{nameOnly(m.from)} · {fmtDateTime(m.date)}</span>
              </div>
              <div className="mail-subj">{m.subject}</div>
              {!open[m.id] && <div className="muted clamp">{m.snippet}</div>}
              {open[m.id] && <EmailView id={m.id} clientId={m.clientId} clientName={c?.name} />}
              <div className="row mail-links">
                <button className="link" onClick={() => setOpen((o) => ({ ...o, [m.id]: !o[m.id] }))}>{open[m.id] ? 'Hide full email' : 'Read full email & attachments'}</button>
                <a className="link" href={`https://mail.google.com/mail/u/0/#all/${m.threadId}`} target="_blank" rel="noreferrer">Open in Gmail ↗</a>
              </div>
            </div>
            <div className="mail-actions">
              <button className="btn primary" onClick={() => onApprove(m)}>Make task</button>
              <button className="btn ghost" onClick={() => onDismiss(m)}>Dismiss</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------- Clients, projects & goals ----------
function Clients({ data, clientFilter, onEditClient, save, remove, onOpenTask, onNewTask }) {
  const clients = data.clients
    .filter((c) => clientFilter === 'all' || c.id === clientFilter)
    .sort((a, b) => (a.archived ? 1 : 0) - (b.archived ? 1 : 0) || a.name.localeCompare(b.name));
  return (
    <div className="clients">
      {clients.map((c) => {
        const projects = data.projects.filter((p) => p.clientId === c.id);
        const open = data.tasks.filter((t) => t.clientId === c.id && t.status !== 'done' && !t.archived).length;
        return (
          <section key={c.id} className={`client-card ${c.archived ? 'archived' : ''}`} style={{ borderTopColor: c.color }}>
            <div className="client-top">
              <div>
                <h2>{c.name}{c.archived ? ' (archived)' : ''}</h2>
                <p className="muted small">
                  Responsible: {c.ownerEmail || 'not set'} · {open} open task{open === 1 ? '' : 's'}
                  {c.senders?.length ? ` · Emails from ${c.senders.join(', ')}` : ' · No email senders yet'}
                </p>
              </div>
              <div className="row">
                {c.driveFolderUrl && <a className="btn ghost" href={c.driveFolderUrl} target="_blank" rel="noreferrer">Drive folder ↗</a>}
                <button className="btn ghost" onClick={() => onEditClient(c)}>Edit</button>
              </div>
            </div>
            {projects.map((p) => (
              <ProjectBlock key={p.id} p={p} tasks={data.tasks.filter((t) => t.projectId === p.id && !t.archived)} save={save} remove={remove} onOpenTask={onOpenTask} onNewTask={() => onNewTask({ clientId: c.id, projectId: p.id, assignee: c.ownerEmail || '' })} />
            ))}
            {!c.archived && (
              <button className="link" onClick={() => {
                const name = window.prompt('Project name (for example "Website rebuild" or "Monthly retainer")');
                if (name?.trim()) save('project', { id: uid(), clientId: c.id, name: name.trim(), goals: [] });
              }}>+ Add project</button>
            )}
          </section>
        );
      })}
      {!clients.length && <div className="empty">No clients yet.</div>}
    </div>
  );
}

function ProjectBlock({ p, tasks, save, remove, onOpenTask, onNewTask }) {
  const [goalText, setGoalText] = useState('');
  const [goalDate, setGoalDate] = useState('');
  const done = tasks.filter((t) => t.status === 'done').length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const goals = p.goals || [];
  const setGoals = (g) => save('project', { ...p, goals: g });
  return (
    <div className="project">
      <div className="project-head">
        <h3>{p.name}</h3>
        <span className="muted small">{done}/{tasks.length} tasks done</span>
        <div className="bar"><span style={{ width: `${pct}%` }} /></div>
        <button className="link" onClick={onNewTask}>+ Task</button>
        <button className="link danger" onClick={() => { if (confirmDelete(p.name)) remove('project', p.id); }}>Delete</button>
      </div>
      <div className="goals">
        <div className="goals-title">Goals</div>
        {goals.map((g) => {
          const late = !g.done && g.target && new Date(g.target + 'T23:59') < new Date();
          const linked = tasks.filter((t) => t.goalId === g.id);
          const linkedDone = linked.filter((t) => t.status === 'done').length;
          return (
            <label key={g.id} className={`goal ${g.done ? 'done' : ''}`}>
              <input type="checkbox" checked={!!g.done} onChange={() => setGoals(goals.map((x) => (x.id === g.id ? { ...x, done: !x.done } : x)))} />
              <span>{g.text}</span>
              {linked.length > 0 && <em className="goal-count">{linkedDone}/{linked.length} tasks</em>}
              {g.target && <em className={late ? 'late' : ''}>by {new Date(g.target + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</em>}
              <button className="x" onClick={(e) => { e.preventDefault(); setGoals(goals.filter((x) => x.id !== g.id)); }}>×</button>
            </label>
          );
        })}
        <form className="goal-add" onSubmit={(e) => { e.preventDefault(); if (!goalText.trim()) return; setGoals([...goals, { id: uid(), text: goalText.trim(), target: goalDate || null, done: false }]); setGoalText(''); setGoalDate(''); }}>
          <input placeholder="Add a goal, e.g. Launch the new funnel" value={goalText} onChange={(e) => setGoalText(e.target.value)} />
          <input type="date" value={goalDate} onChange={(e) => setGoalDate(e.target.value)} />
          <button className="btn ghost">Add</button>
        </form>
      </div>
      {tasks.length > 0 && (
        <div className="project-tasks">
          {tasks.map((t) => (
            <button key={t.id} className={`chip-btn ${t.status === 'done' ? 'is-done' : ''}`} onClick={() => onOpenTask(t)}>
              {t.status === 'done' ? '✓ ' : ''}{t.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Right-click color menu ----------
function ColorMenu({ menu, client, onClose, onClientColor, onTaskColor }) {
  const ref = useRef(null);
  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const key = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', key);
    window.addEventListener('scroll', onClose, true);
    return () => { window.removeEventListener('mousedown', away); window.removeEventListener('keydown', key); window.removeEventListener('scroll', onClose, true); };
  }, [onClose]);
  const palette = [...new Set([...CLIENT_COLORS, ...CARD_COLORS])];
  return (
    <div ref={ref} className="ctx-menu" style={{ left: menu.x, top: menu.y }} onContextMenu={(e) => e.preventDefault()}>
      {client && (
        <>
          <div className="ctx-title"><span className="dot" style={{ background: client.color }} /> Color for <b>{client.name}</b></div>
          <p className="ctx-hint">Changes every task of this client on the board and calendar.</p>
          <div className="swatches">
            {palette.map((c) => <button key={c} className={`swatch ${client.color === c ? 'on' : ''}`} style={{ background: c }} aria-label={`Client color ${c}`} onClick={() => onClientColor(c)} />)}
            <label className="swatch custom" title="Pick any color"><input type="color" defaultValue={client.color || '#145CD6'} onChange={(e) => onClientColor(e.target.value)} /><span>Custom</span></label>
          </div>
        </>
      )}
      {menu.task && (
        <>
          <div className="ctx-title" style={{ marginTop: 12 }}>Just this task</div>
          <div className="swatches">
            <button className={`swatch none ${!menu.task.color ? 'on' : ''}`} onClick={() => onTaskColor('')}>Client color</button>
            {CARD_COLORS.map((c) => <button key={c} className={`swatch ${menu.task.color === c ? 'on' : ''}`} style={{ background: c }} aria-label={`Task color ${c}`} onClick={() => onTaskColor(c)} />)}
          </div>
        </>
      )}
    </div>
  );
}

// ---------- Notes ----------
function noteTitle(n) {
  return n.title?.trim() || (n.body || '').split('\n').find((l) => l.trim())?.trim().slice(0, 60) || 'Untitled note';
}
function Notes({ data, clientFilter, clientsById, save, remove }) {
  const notes = data.notes || [];
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [status, setStatus] = useState('');
  const timer = useRef(null);
  const latest = useRef(null);

  const list = notes
    .filter((n) => clientFilter === 'all' || n.clientId === clientFilter)
    .filter((n) => !q.trim() || `${n.title} ${n.body}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const d = latest.current;
    if (!d || !d._dirty) return;
    latest.current = { ...d, _dirty: false };
    const { _dirty, ...doc } = d;
    setStatus('Saving…');
    const r = await save('note', doc);
    setStatus(r ? 'Saved' : 'Not saved');
  }, [save]);

  useEffect(() => () => { flush(); }, [flush]);

  const edit = (patch) => {
    setDraft((d) => {
      const next = { ...d, ...patch, _dirty: true };
      latest.current = next;
      return next;
    });
    setStatus('Typing…');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };

  const open = async (n) => {
    await flush();
    setOpenId(n.id);
    setDraft({ ...n });
    latest.current = { ...n };
    setStatus('');
  };

  const create = async () => {
    await flush();
    const n = { id: uid(), title: '', body: '', clientId: clientFilter !== 'all' ? clientFilter : '', pinned: false, createdAt: new Date().toISOString() };
    setOpenId(n.id);
    setDraft(n);
    latest.current = { ...n };
    setStatus('Saving…');
    await save('note', n);
    setStatus('Saved');
  };

  const current = draft && openId === draft.id ? draft : null;
  return (
    <div className="notes">
      <div className="notes-list">
        <div className="row">
          <input placeholder="Search notes" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn primary" onClick={create}>+ Note</button>
        </div>
        {!list.length && <p className="muted small" style={{ padding: '10px 4px' }}>{notes.length ? 'No notes match.' : 'No notes yet. Click + Note to write your first one: logins to request, meeting notes, ideas, anything.'}</p>}
        {list.map((n) => {
          const c = clientsById[n.clientId];
          const shown = current && current.id === n.id ? current : n;
          return (
            <button key={n.id} className={`note-item ${openId === n.id ? 'on' : ''}`} onClick={() => open(n)}>
              <div className="note-item-top">
                <strong>{shown.pinned ? '📌 ' : ''}{noteTitle(shown)}</strong>
              </div>
              <div className="muted small clamp">{(shown.body || '').replace(/\s+/g, ' ').slice(0, 120) || 'Empty note'}</div>
              <div className="note-item-meta small">
                {c && <span><span className="dot" style={{ background: c.color }} /> {c.name}</span>}
                <span className="muted">{shown.updatedAt ? fmtDateTime(shown.updatedAt) : ''}</span>
              </div>
            </button>
          );
        })}
      </div>
      <div className="note-editor">
        {!current ? (
          <div className="empty">Pick a note on the left, or click + Note.</div>
        ) : (
          <>
            <div className="note-tools">
              <select value={current.clientId || ''} onChange={(e) => edit({ clientId: e.target.value })}>
                <option value="">No client (general)</option>
                {data.clients.filter((c) => !c.archived || c.id === current.clientId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <button className={`btn ghost small-btn ${current.pinned ? 'on' : ''}`} onClick={() => edit({ pinned: !current.pinned })}>{current.pinned ? '📌 Pinned' : 'Pin to top'}</button>
              <span className="muted small" style={{ marginLeft: 'auto' }}>{status}</span>
              <button className="link danger" onClick={async () => { if (!confirmDelete(noteTitle(current))) return; clearTimeout(timer.current); latest.current = null; await remove('note', current.id); setOpenId(null); setDraft(null); }}>Delete</button>
            </div>
            <input className="title-input note-title" placeholder="Note title" value={current.title || ''} onChange={(e) => edit({ title: e.target.value })} />
            <textarea className="note-body" placeholder="Write anything: meeting notes, logins to request, client preferences, ideas…" value={current.body || ''} onChange={(e) => edit({ body: e.target.value })} onBlur={flush} autoFocus={!current.body} />
          </>
        )}
      </div>
    </div>
  );
}

// ---------- Time ----------
function TimeView({ data, clientsById, clientFilter }) {
  const [range, setRange] = useState('week');
  const now = new Date();
  let from;
  if (range === 'week') { from = new Date(now); from.setDate(now.getDate() - now.getDay()); from.setHours(0, 0, 0, 0); }
  else if (range === 'lastweek') { from = new Date(now); from.setDate(now.getDate() - now.getDay() - 7); from.setHours(0, 0, 0, 0); }
  else if (range === 'month') { from = new Date(now.getFullYear(), now.getMonth(), 1); }
  else { from = new Date(now.getFullYear(), now.getMonth() - 1, 1); }
  let to = Infinity;
  if (range === 'lastweek') { to = new Date(from); to.setDate(from.getDate() + 7); to = to.getTime(); }
  if (range === 'lastmonth') { to = new Date(now.getFullYear(), now.getMonth(), 1).getTime(); }

  const rows = {};
  for (const t of data.tasks) {
    if (clientFilter !== 'all' && t.clientId !== clientFilter) continue;
    const ms = trackedMs(t, from.getTime(), to);
    if (!ms) continue;
    const r = (rows[t.clientId] = rows[t.clientId] || { ms: 0, tasks: [] });
    r.ms += ms;
    r.tasks.push({ t, ms });
  }
  const total = Object.values(rows).reduce((s, r) => s + r.ms, 0);
  return (
    <div className="time">
      <div className="row">
        <select value={range} onChange={(e) => setRange(e.target.value)}>
          <option value="week">This week</option>
          <option value="lastweek">Last week</option>
          <option value="month">This month</option>
          <option value="lastmonth">Last month</option>
        </select>
        <strong className="total">{hours(total)} hours tracked</strong>
      </div>
      {!total && <div className="empty">No time tracked in this period. Press ▶ Start on a task to begin.</div>}
      {Object.entries(rows).sort((a, b) => b[1].ms - a[1].ms).map(([cid, r]) => (
        <section key={cid} className="time-client" style={{ borderLeftColor: clientsById[cid]?.color }}>
          <div className="time-row head"><strong>{clientsById[cid]?.name || 'No client'}</strong><strong>{hours(r.ms)}h</strong></div>
          {r.tasks.sort((a, b) => b.ms - a.ms).map(({ t, ms }) => (
            <div key={t.id} className="time-row"><span>{t.title}</span><span>{hours(ms)}h</span></div>
          ))}
        </section>
      ))}
    </div>
  );
}

// ---------- Settings ----------
function Settings({ data, save }) {
  const s = data.settings;
  const [email, setEmail] = useState('');
  const [label, setLabel] = useState('');
  const [color, setColor] = useState('#145CD6');
  return (
    <div className="settings">
      <section className="panel">
        <h2>Your emails</h2>
        <p className="muted">These are the addresses you can make responsible for a client or task, for example your other inboxes or a teammate. Whoever is picked gets the email notifications.</p>
        {(s.team || []).map((e) => (
          <div key={e} className="list-row">
            <span>{e}</span>
            <button className="link danger" onClick={() => save('setting', { ...s, team: s.team.filter((x) => x !== e) })}>Remove</button>
          </div>
        ))}
        <form className="row" onSubmit={(ev) => { ev.preventDefault(); const v = email.trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(v)) return; save('setting', { ...s, team: [...new Set([...(s.team || []), v])] }); setEmail(''); }}>
          <input type="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn primary">Add email</button>
        </form>
      </section>
      <section className="panel">
        <h2>Labels</h2>
        <div className="chips">
          {s.labels.map((l) => (
            <span key={l.name} className="chip" style={{ background: l.color }}>
              {l.name}
              <button className="x light" onClick={() => save('setting', { ...s, labels: s.labels.filter((x) => x.name !== l.name) })}>×</button>
            </span>
          ))}
        </div>
        <form className="row" onSubmit={(ev) => { ev.preventDefault(); const v = label.trim(); if (!v || s.labels.some((l) => l.name === v)) return; save('setting', { ...s, labels: [...s.labels, { name: v, color }] }); setLabel(''); }}>
          <input placeholder="New label" value={label} onChange={(e) => setLabel(e.target.value)} />
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
          <button className="btn primary">Add label</button>
        </form>
      </section>
      <section className="panel">
        <h2>Connections</h2>
        <div className="list-row"><span>Signed in as</span><span>{data.user.name} ({data.user.email})</span></div>
        <div className="list-row"><span>Google account (Gmail + Drive)</span><span>{data.account.googleEmail || (data.account.googleAvailable ? 'Not connected' : 'Not available yet')}</span></div>
        <div className="list-row"><span>Gmail last checked</span><span>{s.lastSync ? fmtDateTime(s.lastSync) : 'Never'} (also checked every morning automatically)</span></div>
        <div className="list-row"><span>Drive folder</span><span>{data.account.driveRoot ? <a className="link" href={data.account.driveRoot} target="_blank" rel="noreferrer">Baddie Planner ↗</a> : 'Created with your first client'}</span></div>
        <div className="row" style={{ marginTop: 12 }}>
          {data.account.googleAvailable && (
            <a className={`btn ${data.account.googleEmail ? 'ghost' : 'primary'}`} href="/connect">{data.account.googleEmail ? "Reconnect Google" : "Connect Google"}</a>
          )}
          {data.account.googleEmail && (
            <button className="btn ghost" onClick={async () => { if (!window.confirm('Disconnect Google? Gmail checks and Drive uploads will stop until you connect again.')) return; await fetch('/api/google/disconnect', { method: 'POST' }); window.location.reload(); }}>Disconnect Google</button>
          )}
          <a className="btn ghost" href="/api/auth/logout">Sign out</a>
        </div>
      </section>
      <PasswordPanel />
    </div>
  );
}

function PasswordPanel() {
  const [f, setF] = useState({ current: '', password: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (f.password !== f.confirm) return setMsg({ bad: true, text: "The new passwords don't match." });
    setBusy(true);
    try {
      await api('/api/auth/password', { method: 'POST', body: JSON.stringify({ current: f.current, password: f.password }) });
      setF({ current: '', password: '', confirm: '' });
      setMsg({ bad: false, text: 'Password changed. Any other device you were signed in on has been signed out.' });
    } catch (err) {
      setMsg({ bad: true, text: err.message });
    } finally {
      setBusy(false);
    }
  };
  const type = show ? 'text' : 'password';
  return (
    <section className="panel">
      <h2>Change password</h2>
      <form className="pw-form" onSubmit={submit}>
        <label>Current password<input type={type} autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} required /></label>
        <label>New password<input type={type} autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
        <label>Confirm new password<input type={type} autoComplete="new-password" minLength={8} value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required /></label>
        <div className="row">
          <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords</label>
          <button className="btn primary" disabled={busy} style={{ marginLeft: 'auto' }}>{busy ? 'Saving…' : 'Change password'}</button>
        </div>
        <p className="muted small">At least 8 characters. Forgot your current one? Sign out and use "Forgot password?" on the sign-in page.</p>
        {msg && <p className={msg.bad ? 'late small' : 'ok small'}>{msg.text}</p>}
      </form>
    </section>
  );
}

// ---------- Task modal ----------
function TaskModal({ task, setTask, data, clientsById, onClose, onSave, onDelete, onTimer, say, onAddSubtask, onOpenTask, onSaveChild, onAddLabel }) {
  const [newLabel, setNewLabel] = useState(null); // { name, color } while adding
  const [item, setItem] = useState('');
  const [subText, setSubText] = useState('');
  const [showEmail, setShowEmail] = useState(!!task._inboxId);
  const [ideas, setIdeas] = useState(null); // null = not asked yet
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [ideasSource, setIdeasSource] = useState('');
  const [ideasNote, setIdeasNote] = useState('');
  const [adding, setAdding] = useState({});
  const [uploading, setUploading] = useState(0);
  const fileRef = useRef(null);
  const t = task;
  const set = (k, v) => setTask((x) => ({ ...x, [k]: v }));
  const projects = data.projects.filter((p) => p.clientId === t.clientId);
  const client = clientsById[t.clientId];
  const emails = allEmails(data);
  const isSaved = data.tasks.some((x) => x.id === t.id);
  const project = data.projects.find((p) => p.id === t.projectId);
  const goals = project?.goals || [];
  const parent = t.parentId ? data.tasks.find((x) => x.id === t.parentId) : null;
  const subtasks = data.tasks.filter((x) => x.parentId === t.id);
  const subDone = subtasks.filter((x) => x.status === 'done').length;
  const gmailId = t.source?.gmailId;

  const suggest = useCallback(async () => {
    if (!gmailId) return;
    setIdeasBusy(true);
    try {
      const r = await api('/api/gmail/suggest', { method: 'POST', body: JSON.stringify({ id: gmailId }) });
      setIdeas(r.tasks.map((x, i) => ({ ...x, key: i })));
      setIdeasSource(r.source);
      setIdeasNote(r.aiError || '');
    } catch (e) {
      say(e.message, true);
      setIdeas([]);
    } finally {
      setIdeasBusy(false);
    }
  }, [gmailId, say]);

  useEffect(() => {
    if (task._suggest) suggest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fill the notes with the full email the first time a task is made from it.
  useEffect(() => {
    if (!task._inboxId || !gmailId) return;
    let live = true;
    api(`/api/gmail/message?id=${encodeURIComponent(gmailId)}`).then((m) => {
      emailCache.set(gmailId, m);
      if (!live) return;
      setTask((x) => (x.id === task.id && x.notes?.startsWith('From ') && x.notes.length < 600 ? { ...x, notes: `From ${m.from}\n${fmtDateTime(m.date)}\n\n${m.text}`.slice(0, 20000) } : x));
    }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addIdea = async (idea) => {
    if (!idea.title.trim()) return;
    setAdding((a) => ({ ...a, [idea.key]: true }));
    const saved = await onAddSubtask(t, idea);
    setAdding((a) => ({ ...a, [idea.key]: false }));
    if (saved) setIdeas((list) => list.map((x) => (x.key === idea.key ? { ...x, addedId: saved.id } : x)));
  };
  const addAllIdeas = async () => {
    for (const idea of (ideas || []).filter((x) => !x.addedId && x.title.trim())) await addIdea(idea);
  };

  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const upload = async (files) => {
    for (const f of files) {
      setUploading((n) => n + 1);
      try {
        const { uploadUrl } = await api('/api/drive/upload', { method: 'POST', body: JSON.stringify({ clientId: t.clientId, name: f.name, mimeType: f.type, size: f.size }) });
        const r = await fetch(uploadUrl, { method: 'PUT', headers: { 'content-type': f.type || 'application/octet-stream' }, body: f });
        if (!r.ok) throw new Error(`Upload of ${f.name} failed (${r.status})`);
        const meta = await r.json();
        setTask((x) => ({ ...x, files: [...(x.files || []), { id: meta.id, name: meta.name || f.name, url: meta.webViewLink || `https://drive.google.com/file/d/${meta.id}/view` }] }));
        say(`${f.name} saved to ${client?.name || 'your'} Drive folder. Remember to save the task.`);
      } catch (e) {
        say(e.message, true);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };

  const checklist = t.checklist || [];
  const done = checklist.filter((c) => c.done).length;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label="Task">
        <div className="modal-head">
          <input className="title-input" placeholder="Task title" value={t.title} onChange={(e) => set('title', e.target.value)} autoFocus={!t.title} />
          <button className="x big" onClick={onClose} aria-label="Close">×</button>
        </div>
        {parent && (
          <div className="source">
            Subtask of <button className="link" onClick={() => onOpenTask(t, parent)}><strong>{parent.title}</strong></button>
          </div>
        )}
        {t.source && (
          <div className="source">
            From email: <strong>{nameOnly(t.source.from)}</strong> · {t.source.subject}{' '}
            {gmailId && <button className="link" onClick={() => setShowEmail((x) => !x)}>{showEmail ? 'Hide email' : 'Show full email & attachments'}</button>}{' '}
            <a className="link" href={`https://mail.google.com/mail/u/0/#all/${t.source.threadId}`} target="_blank" rel="noreferrer">Open in Gmail ↗</a>
          </div>
        )}
        {gmailId && showEmail && (
          <EmailView
            id={gmailId}
            clientId={t.clientId}
            clientName={client?.name}
            savedNames={(t.files || []).map((f) => f.name)}
            onFileSaved={(f) => { setTask((x) => ({ ...x, files: [...(x.files || []), f] })); say(`${f.name} saved to Drive and added to this task`); }}
          />
        )}
        {gmailId && !t.parentId && (
          <div className="ideas">
            <div className="ideas-head">
              <div className="field-title">Suggested tasks from this email</div>
              {ideas === null ? (
                <button className="btn ghost small-btn" onClick={suggest} disabled={ideasBusy}>{ideasBusy ? 'Reading the email…' : '✨ Suggest tasks'}</button>
              ) : (
                <span className="row">
                  <button className="link" onClick={suggest} disabled={ideasBusy}>{ideasBusy ? 'Reading…' : 'Suggest again'}</button>
                  {ideas.some((x) => !x.addedId) && <button className="btn primary small-btn" onClick={addAllIdeas}>Add all</button>}
                </span>
              )}
            </div>
            {ideasBusy && ideas === null && <p className="muted small">Reading the email and working out what needs doing first…</p>}
            {ideas?.length === 0 && <p className="muted small">No clear to-dos in this email. Add your own subtasks below.</p>}
            {ideas?.map((idea, i) => (
              <div key={idea.key} className={`idea ${idea.addedId ? 'added' : ''}`}>
                <span className="idea-num">{i + 1}</span>
                <div className="idea-body">
                  <input className="plain" value={idea.title} disabled={!!idea.addedId} onChange={(e) => setIdeas((l) => l.map((x) => (x.key === idea.key ? { ...x, title: e.target.value } : x)))} />
                  {(idea.due || idea.checklist?.length > 0) && (
                    <div className="idea-meta small">
                      {idea.due && <span>📅 Due {fmtDateTime(new Date(idea.due).toISOString())}</span>}
                      {idea.checklist?.length > 0 && <span>☑ {idea.checklist.length} step{idea.checklist.length > 1 ? 's' : ''}</span>}
                    </div>
                  )}
                  {idea.notes && <div className="muted small">{idea.notes}</div>}
                  {idea.checklist?.length > 0 && (
                    <ul className="idea-steps small">{idea.checklist.map((c, j) => <li key={j}>{c}</li>)}</ul>
                  )}
                  {idea.why && <div className="idea-why small">Why: {idea.why}</div>}
                </div>
                {idea.addedId ? (
                  <button className="link ok" onClick={() => onOpenTask(t, data.tasks.find((x) => x.id === idea.addedId) || { id: idea.addedId })}>✓ Added · open</button>
                ) : (
                  <span className="row">
                    <button className="btn primary small-btn" disabled={adding[idea.key]} onClick={() => addIdea(idea)}>{adding[idea.key] ? 'Adding…' : 'Add this task'}</button>
                    <button className="x" title="Remove suggestion" onClick={() => setIdeas((l) => l.filter((x) => x.key !== idea.key))}>×</button>
                  </span>
                )}
              </div>
            ))}
            {ideas?.length > 0 && <p className="muted small">Each one is added as a subtask inside this task (you'll see it on this task's card, not as a separate card), with the same client, project and goal. Open it to add labels, dates, a checklist or a different person.{ideasSource === 'basic' ? ` These are basic suggestions because the AI reader is off${ideasNote ? ` (${ideasNote})` : ''}.` : ''}</p>}
          </div>
        )}
        <div className="grid2">
          <label>Client
            <select value={t.clientId} onChange={(e) => { const c = clientsById[e.target.value]; setTask((x) => ({ ...x, clientId: e.target.value, projectId: '', assignee: x.assignee || c?.ownerEmail || '' })); }}>
              {data.clients.filter((c) => !c.archived || c.id === t.clientId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label>Project
            <select value={t.projectId || ''} onChange={(e) => setTask((x) => ({ ...x, projectId: e.target.value, goalId: '' }))}>
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Goal
            <select value={t.goalId || ''} onChange={(e) => set('goalId', e.target.value)} disabled={!project}>
              <option value="">{project ? (goals.length ? 'No goal' : 'This project has no goals yet') : 'Pick a project first'}</option>
              {goals.map((g) => <option key={g.id} value={g.id}>{g.text}</option>)}
            </select>
          </label>
          <label>Part of (main task)
            <select value={t.parentId || ''} onChange={(e) => set('parentId', e.target.value)}>
              <option value="">Nothing, this is a main task</option>
              {data.tasks.filter((x) => x.id !== t.id && !x.parentId && x.clientId === t.clientId && x.status !== 'done' || x.id === t.parentId).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
            </select>
          </label>
          <label>Start
            <input type="datetime-local" value={toLocalInput(t.start)} onChange={(e) => set('start', fromLocalInput(e.target.value))} />
          </label>
          <label>Finish
            <input type="datetime-local" value={toLocalInput(t.finish)} onChange={(e) => set('finish', fromLocalInput(e.target.value))} />
          </label>
          <label>Responsible email
            <select value={t.assignee || ''} onChange={(e) => set('assignee', e.target.value)}>
              <option value="">Nobody yet</option>
              {emails.map((e) => <option key={e}>{e}</option>)}
            </select>
            <small className="muted">They get an email when assigned, the day before it's due, and if it's overdue.</small>
          </label>
          <label>Status
            <select value={t.status} onChange={(e) => set('status', e.target.value)}>
              {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        </div>

        <div className="field">
          <div className="field-title">Card color</div>
          <div className="swatches">
            <button type="button" className={`swatch none ${!t.color ? 'on' : ''}`} title="Use the client's color" onClick={() => set('color', '')}>Client color</button>
            {CARD_COLORS.map((c) => (
              <button type="button" key={c} className={`swatch ${t.color === c ? 'on' : ''}`} style={{ background: c }} title={c} aria-label={`Card color ${c}`} onClick={() => set('color', c)} />
            ))}
            <label className="swatch custom" title="Pick any color">
              <input type="color" value={t.color || '#145CD6'} onChange={(e) => set('color', e.target.value)} />
              <span>Custom</span>
            </label>
          </div>
        </div>

        <div className="field">
          <div className="field-title">Labels</div>
          <div className="chips">
            {data.settings.labels.map((l) => {
              const on = t.labels?.includes(l.name);
              return (
                <button key={l.name} className={`chip toggle ${on ? 'on' : ''}`} style={on ? { background: l.color, borderColor: l.color } : { borderColor: l.color, color: l.color }} onClick={() => set('labels', on ? t.labels.filter((x) => x !== l.name) : [...(t.labels || []), l.name])}>
                  {l.name}
                </button>
              );
            })}
            {!newLabel && <button type="button" className="chip add-label" onClick={() => setNewLabel({ name: '', color: CARD_COLORS[data.settings.labels.length % CARD_COLORS.length] })}>+ New label</button>}
          </div>
          {newLabel && (
            <form className="new-label" onSubmit={async (e) => {
              e.preventDefault();
              const name = newLabel.name.trim();
              if (!name) return;
              if (data.settings.labels.some((l) => l.name.toLowerCase() === name.toLowerCase())) return say('That label already exists', true);
              await onAddLabel({ name, color: newLabel.color });
              set('labels', [...(t.labels || []), name]);
              setNewLabel(null);
            }}>
              <input autoFocus placeholder="Label name, e.g. Waiting on client" maxLength={30} value={newLabel.name} onChange={(e) => setNewLabel({ ...newLabel, name: e.target.value })} />
              <div className="swatches">
                {CARD_COLORS.map((c) => <button type="button" key={c} className={`swatch ${newLabel.color === c ? 'on' : ''}`} style={{ background: c }} aria-label={`Label color ${c}`} onClick={() => setNewLabel({ ...newLabel, color: c })} />)}
              </div>
              <div className="row">
                <span className="chip" style={{ background: newLabel.color }}>{newLabel.name.trim() || 'Preview'}</span>
                <button className="btn primary small-btn" style={{ marginLeft: 'auto' }}>Add label</button>
                <button type="button" className="btn ghost small-btn" onClick={() => setNewLabel(null)}>Cancel</button>
              </div>
            </form>
          )}
        </div>

        <label className="field">Notes
          <textarea rows={4} value={t.notes || ''} onChange={(e) => set('notes', e.target.value)} placeholder="Details, links, login notes…" />
        </label>

        {!t.parentId && (
          <div className="field">
            <div className="field-title">Subtasks {subtasks.length > 0 && <span className="muted">({subDone}/{subtasks.length} done)</span>}</div>
            {subtasks.length > 0 && <div className="bar"><span style={{ width: `${(subDone / subtasks.length) * 100}%` }} /></div>}
            {subtasks.map((c) => (
              <div key={c.id} className={`check ${c.status === 'done' ? 'done' : ''}`}>
                <input type="checkbox" checked={c.status === 'done'} onChange={() => onSaveChild({ ...c, status: c.status === 'done' ? 'todo' : 'done', completedAt: c.status === 'done' ? null : new Date().toISOString() })} />
                <button className="plain sub-open" onClick={() => onOpenTask(t, c)}>{c.title}</button>
                <span className="muted small">{c.assignee ? c.assignee.split('@')[0] : ''}{c.finish ? ` · ${fmtDateTime(c.finish)}` : ''}</span>
              </div>
            ))}
            <form className="row" onSubmit={async (e) => { e.preventDefault(); if (!subText.trim()) return; const ok = await onAddSubtask(t, { title: subText }); if (ok) setSubText(''); }}>
              <input placeholder="Add a subtask and press Enter" value={subText} onChange={(e) => setSubText(e.target.value)} />
            </form>
          </div>
        )}

        <div className="field">
          <div className="field-title">Checklist {checklist.length > 0 && <span className="muted">({done}/{checklist.length})</span>}</div>
          {checklist.length > 0 && <div className="bar"><span style={{ width: `${(done / checklist.length) * 100}%` }} /></div>}
          {checklist.map((c) => (
            <div key={c.id} className={`check ${c.done ? 'done' : ''}`}>
              <input type="checkbox" checked={c.done} onChange={() => set('checklist', checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)))} />
              <input className="plain" value={c.text} onChange={(e) => set('checklist', checklist.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)))} />
              <button className="x" onClick={() => set('checklist', checklist.filter((x) => x.id !== c.id))}>×</button>
            </div>
          ))}
          <form className="row" onSubmit={(e) => { e.preventDefault(); if (!item.trim()) return; set('checklist', [...checklist, { id: uid(), text: item.trim(), done: false }]); setItem(''); }}>
            <input placeholder="Add a checklist item and press Enter" value={item} onChange={(e) => setItem(e.target.value)} />
          </form>
        </div>

        <div className="field">
          <div className="field-title">Files {client?.driveFolderUrl && <a className="link" href={client.driveFolderUrl} target="_blank" rel="noreferrer">· {client.name} Drive folder ↗</a>}</div>
          {(t.files || []).map((f) => (
            <div key={f.id} className="list-row">
              <a className="link" href={f.url} target="_blank" rel="noreferrer">📎 {f.name}</a>
              <button className="x" title="Remove from task (stays in Drive)" onClick={() => set('files', t.files.filter((x) => x.id !== f.id))}>×</button>
            </div>
          ))}
          <div
            className="drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); upload([...e.dataTransfer.files]); }}
            onClick={() => fileRef.current?.click()}
          >
            {uploading ? `Uploading ${uploading} file${uploading > 1 ? 's' : ''} to Google Drive…` : 'Drop files here or click to upload to Google Drive'}
          </div>
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} />
        </div>

        <div className="field">
          <div className="field-title">Time tracked: {hours(trackedMs(t))}h</div>
          <div className="row">
            {isSaved ? (
              <button className={`btn ${t.runningSince ? 'danger' : 'ghost'}`} onClick={() => onTimer(t)}>
                {t.runningSince ? `■ Stop timer (running since ${fmtTime(t.runningSince)})` : '▶ Start timer'}
              </button>
            ) : (
              <span className="muted small">Save the task to start its timer.</span>
            )}
          </div>
          {(t.timeLogs || []).length > 0 && (
            <details>
              <summary className="muted small">{t.timeLogs.length} time entr{t.timeLogs.length === 1 ? 'y' : 'ies'}</summary>
              {t.timeLogs.map((l, i) => (
                <div key={i} className="list-row small">
                  <span>{fmtDateTime(l.start)} to {fmtTime(l.end)}</span>
                  <span>{hours(new Date(l.end) - new Date(l.start))}h <button className="x" onClick={() => set('timeLogs', t.timeLogs.filter((_, j) => j !== i))}>×</button></span>
                </div>
              ))}
            </details>
          )}
        </div>

        <div className="modal-foot">
          {isSaved && <button className="link danger" onClick={() => onDelete(t)}>Delete task</button>}
          <div className="row" style={{ marginLeft: 'auto' }}>
            <button className="btn ghost" onClick={onClose}>Cancel</button>
            <button className="btn primary" onClick={() => onSave(t)} disabled={uploading > 0}>{t._new ? 'Create task' : 'Save'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------- Client modal ----------
function ClientModal({ client, data, onClose, onSave, onArchive }) {
  const [c, setC] = useState({ ...client, sendersText: (client.senders || []).join('\n') });
  const emails = allEmails(data);
  const submit = () => {
    const senders = c.sendersText.split(/[\n,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    const { sendersText, ...rest } = c;
    onSave({ ...rest, senders });
  };
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal narrow" role="dialog" aria-label="Client">
        <div className="modal-head">
          <h2>{client._new ? 'New client' : `Edit ${client.name}`}</h2>
          <button className="x big" onClick={onClose}>×</button>
        </div>
        <label className="field">Client name
          <input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} placeholder="e.g. Bloom Med Spa" autoFocus />
        </label>
        <div className="field">
          <div className="field-title">Color</div>
          <div className="row">
            {CLIENT_COLORS.map((col) => (
              <button key={col} className={`swatch ${c.color === col ? 'on' : ''}`} style={{ background: col }} onClick={() => setC({ ...c, color: col })} aria-label={col} />
            ))}
          </div>
        </div>
        <label className="field">Responsible email for this client
          <select value={c.ownerEmail || ''} onChange={(e) => setC({ ...c, ownerEmail: e.target.value })}>
            <option value="">Pick one</option>
            {emails.map((e) => <option key={e}>{e}</option>)}
          </select>
          <small className="muted">New tasks for this client are assigned here by default. Add more addresses in Settings.</small>
        </label>
        <label className="field">Turn emails from these senders into tasks
          <textarea rows={3} value={c.sendersText} onChange={(e) => setC({ ...c, sendersText: e.target.value })} placeholder={'owner@bloommedspa.com\n@bloommedspa.com  (anyone at that domain)'} />
          <small className="muted">One per line. Their new emails show up in To review.</small>
        </label>
        {c.driveFolderUrl && <p><a className="link" href={c.driveFolderUrl} target="_blank" rel="noreferrer">Open Drive folder ↗</a></p>}
        <div className="modal-foot">
          {!client._new && <button className="link danger" onClick={() => onArchive(client)}>{client.archived ? 'Restore client' : 'Archive client'}</button>}
          <div className="row" style={{ marginLeft: 'auto' }}>
            <button className="btn ghost" onClick={onClose}>Cancel</button>
            <button className="btn primary" onClick={submit}>Save client</button>
          </div>
        </div>
      </div>
    </div>
  );
}
