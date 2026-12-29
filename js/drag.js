// Dragging cards with a mouse, finger or pen. This file moves the pictures;
// what a drag means and whether a drop counts is decided by the caller.
//
// grab(node)       -> { keys, faces, ... } for a card that can be dragged, or null
// aim(drag, point) -> what the cards are over, or null
// drop(drag, spot, boxes) -> true if the move was sent
// home(key)        -> the card's own element, to glide back to
const LIFT = { mouse: 5, touch: 8, pen: 6 };

export function makeDrag(area, { grab, aim, drop, home, over }) {
  const held = new Set();   // keys of cards in the air; their own elements stay hidden
  let press = null, drag = null, waiting = null, ate = false;

  const show = (key, on) => { const n = home(key); if (n) n.style.visibility = on ? '' : 'hidden'; };

  function lift(e) {
    const { info, node } = press;
    const w = node.offsetWidth, h = node.offsetHeight;
    drag = { ...info, w, h, id: e.pointerId, touch: e.pointerType !== 'mouse', tilt: 0, lastX: e.clientX };
    drag.nodes = info.faces.map((src, i) => {
      const n = document.createElement('div');
      n.className = 'held-card';
      n.style.cssText = `width:${w}px;height:${h}px;background-image:url(${src});z-index:${40 - i}`;
      document.body.append(n);
      return n;
    });
    for (const k of info.keys) { held.add(k); show(k, false); }
    // The card's own element may be redrawn at any time, so the row keeps the pointer.
    try { area.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    document.body.classList.add('dragging');
  }

  // On a touch screen the card floats above the finger so it stays in sight.
  const box = (e, i = 0) => ({ left: e.clientX - drag.w / 2 + i * drag.w * 0.28, top: e.clientY - drag.h * (drag.touch ? 0.78 : 0.5) + i * 5, width: drag.w, height: drag.h });

  function follow(e) {
    drag.tilt += (Math.max(-16, Math.min(16, (e.clientX - drag.lastX) * 1.4)) - drag.tilt) * 0.3;
    drag.lastX = e.clientX;
    drag.boxes = drag.nodes.map((n, i) => {
      const b = box(e, i);
      n.style.transform = `translate(${b.left}px,${b.top}px) rotate(${drag.tilt + i * 7}deg) scale(1.08)`;
      return b;
    });
    drag.spot = aim(drag, { x: e.clientX, y: e.clientY, box: drag.boxes[0] });
    over(drag, drag.spot);
  }

  function clear(d) {
    d.nodes.forEach(n => n.remove());
    for (const k of d.keys) { held.delete(k); show(k, true); }
    if (waiting?.d === d) { clearTimeout(waiting.timer); waiting = null; }
  }

  async function glideBack(d) {
    await Promise.all(d.nodes.map((n, i) => {
      const r = home(d.keys[i])?.getBoundingClientRect();
      if (!r?.width) return null;
      return n.animate([{ transform: n.style.transform }, { transform: `translate(${r.left + (r.width - d.w) / 2}px,${r.top + (r.height - d.h) / 2}px)` }],
        { duration: 230, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' }).finished.catch(() => {});
    }));
    clear(d);
  }

  function end(ok) {
    press = null;
    if (!drag) return;
    const d = drag;
    drag = null;
    document.body.classList.remove('dragging');
    over(null, null);
    // Letting go also counts as a click on whatever is there. Swallow that one.
    ate = true;
    setTimeout(() => { ate = false; }, 60);
    // The cards wait where they were dropped until the table answers.
    waiting = { d, timer: setTimeout(() => { waiting = null; glideBack(d); }, 1600) };
    if (!ok || !drop(d, d.spot, d.boxes)) { clearTimeout(waiting?.timer); waiting = null; glideBack(d); }
  }

  area.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary || drag) return;
    const node = e.target.closest('button.card');
    if (!node) return;
    if (waiting) return;
    press = { node, x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  addEventListener('pointermove', e => {
    if (press && !drag && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > (LIFT[e.pointerType] || 6)) {
      press.info = press.node.isConnected ? grab(press.node) : null;
      if (press.info) lift(e); else press = null;
    }
    if (drag && e.pointerId === drag.id) follow(e);
  });
  addEventListener('pointerup', e => { if (e.pointerId === (drag?.id ?? press?.id)) end(true); });
  addEventListener('pointercancel', e => { if (e.pointerId === (drag?.id ?? press?.id)) end(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && drag) { e.preventDefault(); end(false); } });
  addEventListener('click', e => { if (ate) { ate = false; e.preventDefault(); e.stopPropagation(); } }, true);

  return {
    held,
    // The table answered: take the cards out of the air if the move went through.
    settle(done) { if (waiting && done(waiting.d)) clear(waiting.d); },
    cancel() {
      if (drag) { const d = drag; drag = null; document.body.classList.remove('dragging'); over(null, null); clear(d); }
      if (waiting) clear(waiting.d);
      press = null;
    },
  };
}
