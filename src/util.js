/* Focus Break — shared utilities */
(function (global) {
  'use strict';

  const FB = global.FB || (global.FB = {});

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
  function rand(min, max) {
    return Math.random() * (max - min) + min;
  }
  function choice(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function sample(arr, n) {
    return shuffle(arr).slice(0, n);
  }
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }
  function wait(ms) {
    return new Promise((res) => setTimeout(res, ms));
  }

  /* Tiny hyperscript-style DOM builder.
     h('div.card#id', { onclick }, child, child) */
  function h(spec, props, ...children) {
    let tag = 'div';
    const classes = [];
    let id = null;
    spec.replace(/([.#]?[^.#]+)/g, (m) => {
      if (m[0] === '.') classes.push(m.slice(1));
      else if (m[0] === '#') id = m.slice(1);
      else tag = m;
    });
    const node = document.createElement(tag);
    if (id) node.id = id;
    if (classes.length) node.className = classes.join(' ');
    // Allow omitting props: if the 2nd arg is a node/string/number/array,
    // treat it as the first child rather than a props object.
    if (props != null && (props.nodeType || Array.isArray(props) || typeof props !== 'object')) {
      children.unshift(props);
      props = null;
    }
    if (props) {
      for (const k in props) {
        const v = props[k];
        if (v == null || v === false) continue;
        if (k === 'style' && typeof v === 'object') {
          for (const sk in v) {
            if (sk[0] === '-' && sk[1] === '-') node.style.setProperty(sk, v[sk]);
            else node.style[sk] = v[sk];
          }
        } else if (k === 'dataset' && typeof v === 'object') {
          Object.assign(node.dataset, v);
        } else if (k.slice(0, 2) === 'on' && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === 'class') {
          node.className += ' ' + v;
        } else if (k === 'html') {
          node.innerHTML = v;
        } else if (k in node) {
          try { node[k] = v; } catch (e) { node.setAttribute(k, v); }
        } else {
          node.setAttribute(k, v);
        }
      }
    }
    for (const c of children.flat()) {
      if (c == null || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number'
        ? document.createTextNode(String(c))
        : c);
    }
    return node;
  }

  const reducedMotion = () =>
    global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

  Object.assign(FB, {
    randInt, rand, choice, shuffle, sample, clamp, wait, h, reducedMotion,
  });
})(window);
