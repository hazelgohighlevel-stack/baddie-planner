import Crown from './Crown';

export default function Legal({ title, children, updated = true }) {
  return (
    <main className="legal">
      <a href="/" className="legal-brand"><Crown size={32} /> <strong>Baddie Planner</strong> <span>Built for VAs</span></a>
      <article className="glass legal-card">
        <h1>{title}</h1>
        {updated && <p className="muted small">Last updated November 30, 2026</p>}
        {children}
      </article>
    </main>
  );
}
