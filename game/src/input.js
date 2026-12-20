(function(){
// input.js — keyboard + mouse steering, wheel throttle, one-shot actions.
function makeInput(canvas, hooks) {
  const keys = new Set();
  let drag = null, wheelThrottle = 0;
  const state = { bankIn: 0, pitchIn: 0, throttleIn: 0, drop: false };
  addEventListener('keydown', e => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
      e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space') state.drop = true;
    hooks.key(e.code);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  canvas.addEventListener('pointerdown', e => {
    drag = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    hooks.pointer();
  });
  canvas.addEventListener('pointermove', e => {
    if (drag) { drag.dx = e.clientX - drag.x; drag.dy = e.clientY - drag.y; }
  });
  const end = () => { drag = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  addEventListener('wheel', e => {
    wheelThrottle += e.deltaY < 0 ? 0.09 : -0.09;
  }, { passive: true });
  return {
    poll() {
      state.bankIn = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
        - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      state.pitchIn = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
      state.throttleIn = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
      if (drag && drag.dx != null) {
        state.bankIn = Math.max(-1, Math.min(1, drag.dx / 130));
        state.pitchIn = Math.max(-1, Math.min(1, -drag.dy / 130));
      }
      state.throttleSet = null;
      if (wheelThrottle !== 0) {
        state.throttleDelta = wheelThrottle; wheelThrottle = 0;
      } else state.throttleDelta = 0;
      const out = { ...state };
      state.drop = false;
      return out;
    },
    clear() { keys.clear(); drag = null; state.drop = false; },
  };
}

const api={makeInput};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else (window.FB=window.FB||{}).input=api;
})();
