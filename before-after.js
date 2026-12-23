/* Before and After slider on the Services page. The photos are listed in results.js. */
{
  const list = (window.DBM_RESULTS || []).filter(x => x && x.before && x.after), $ = id => document.getElementById(id);
  const box = $('baBox'), range = $('baR');
  const set = v => { box.style.setProperty('--x', v + '%'); range.setAttribute('aria-valuetext', Math.round(v) + '% before, ' + Math.round(100 - v) + '% after'); };
  const show = i => {
    const x = list[i];
    $('baB').src = x.before; $('baB').alt = x.name + ', before'; $('baA').src = x.after; $('baA').alt = x.name + ', after';
    $('baC').textContent = x.note || '';
    range.value = 50; set(50);
    $('baPick').querySelectorAll('button').forEach((b, n) => b.setAttribute('aria-pressed', n === i));
  };
  if (list.length) {
    $('baP').textContent = 'Slide across the picture to see the difference.';
    list.forEach((x, i) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = x.name; b.addEventListener('click', () => show(i)); $('baPick').append(b); });
    $('ba').hidden = false; show(0);
    let touched = false;
    range.addEventListener('input', () => { touched = true; set(Number(range.value)); });
    // The first time it is seen, the line drifts once to show that it moves
    if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const seen = new IntersectionObserver(es => {
        if (!es[0].isIntersecting) return;
        seen.disconnect(); let t0 = 0;
        const step = t => { t0 = t0 || t; const p = Math.min(1, (t - t0) / 2600); if (touched) return; set(50 + 20 * Math.sin(p * Math.PI * 2) * (1 - p * .4)); if (p < 1) requestAnimationFrame(step); else set(50); };
        setTimeout(() => requestAnimationFrame(step), 500);
      }, { threshold: .6 });
      seen.observe(box);
    }
  }
}
