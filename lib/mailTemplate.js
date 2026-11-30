export function esc(s = '') {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

export function shell(inner) {
  return `<div style="font-family:Arial,sans-serif;background:#FBF8F4;padding:24px;color:#102544">
    <div style="max-width:560px;margin:auto;background:#fff;border-radius:12px;padding:24px;border-top:4px solid #145CD6">
      <p style="margin:0 0 4px;font-size:12px;letter-spacing:.08em;color:#B68A42">BADDIE PLANNER · BUILT FOR VAs</p>
      ${inner}
    </div>
  </div>`;
}
