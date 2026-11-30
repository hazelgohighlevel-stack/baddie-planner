'use client';

import { useState } from 'react';
import Crown from './Crown';

const TITLES = {
  signin: 'Welcome back',
  signup: 'Create your account',
  forgot: 'Forgot your password?',
  reset: 'Choose a new password',
};

export default function AuthForm({ initialMode = 'signin', token = '' }) {
  const [mode, setMode] = useState(initialMode);
  const [f, setF] = useState({ name: '', email: '', password: '', confirm: '' });
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const go = (m) => { setMode(m); setErr(''); setNote(''); };

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setNote('');
    if ((mode === 'signup' || mode === 'reset') && f.password !== f.confirm) return setErr('The two passwords don\'t match.');
    const path = { signin: 'signin', signup: 'signup', forgot: 'forgot', reset: 'reset' }[mode];
    const body = mode === 'reset' ? { token, password: f.password } : f;
    setBusy(true);
    try {
      const r = await fetch(`/api/auth/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.');
      if (mode === 'forgot') {
        setNote('If that email has an account, a reset link is on its way. Check your inbox and spam folder.');
      } else {
        window.location.href = '/';
        return;
      }
    } catch (e2) {
      setErr(e2.message);
    }
    setBusy(false);
  };

  return (
    <main className="login">
      <div className="login-wrap">
        <section className="login-pitch glass-dark">
          <Crown size={56} white />
          <h1>Baddie Planner</h1>
          <p className="tag">Built for VAs</p>
          <ul>
            <li>Every client, task and deadline in one board and calendar</li>
            <li>Client emails turn into tasks you approve with one click</li>
            <li>Files saved straight to each client's Google Drive folder</li>
            <li>Checklists, labels, goals and a timer for billable hours</li>
          </ul>
        </section>
        <form className="login-card glass" onSubmit={submit}>
          <h2>{TITLES[mode]}</h2>
          {mode === 'forgot' && <p className="muted">Enter your email and we'll send you a link to set a new password.</p>}
          {mode === 'reset' && !token && <p className="error">This reset link is missing its code. Ask for a new one.</p>}

          {mode === 'signup' && (
            <label>Your name
              <input value={f.name} onChange={set('name')} autoComplete="name" required />
            </label>
          )}
          {mode !== 'reset' && (
            <label>Email
              <input type="email" value={f.email} onChange={set('email')} autoComplete="email" required />
            </label>
          )}
          {mode !== 'forgot' && (
            <label>{mode === 'signin' ? 'Password' : 'Create a password'}
              <div className="pw">
                <input type={show ? 'text' : 'password'} value={f.password} onChange={set('password')} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} minLength={mode === 'signin' ? undefined : 8} required />
                <button type="button" className="link" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
              </div>
              {mode !== 'signin' && <small className="muted">At least 8 characters.</small>}
            </label>
          )}
          {(mode === 'signup' || mode === 'reset') && (
            <label>Confirm password
              <input type={show ? 'text' : 'password'} value={f.confirm} onChange={set('confirm')} autoComplete="new-password" required />
            </label>
          )}
          {mode === 'signin' && (
            <button type="button" className="link forgot" onClick={() => go('forgot')}>Forgot password?</button>
          )}

          {err && <p className="error">{err}</p>}
          {note && <p className="ok">{note}</p>}

          <button className="btn primary big" disabled={busy || (mode === 'reset' && !token)}>
            {busy ? 'One moment…' : { signin: 'Sign in', signup: 'Create account', forgot: 'Send reset link', reset: 'Save new password' }[mode]}
          </button>

          <p className="switch">
            {mode === 'signin' && <>New here? <button type="button" className="link" onClick={() => go('signup')}>Create an account</button></>}
            {mode === 'signup' && <>Already have an account? <button type="button" className="link" onClick={() => go('signin')}>Sign in</button></>}
            {(mode === 'forgot' || mode === 'reset') && <button type="button" className="link" onClick={() => { if (mode === 'reset') window.history.replaceState(null, '', '/'); go('signin'); }}>Back to sign in</button>}
          </p>
          <p className="legal-links"><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
        </form>
      </div>
    </main>
  );
}
