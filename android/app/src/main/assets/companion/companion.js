'use strict';
(() => {
  const $ = selector => document.querySelector(selector);
  const video = $('video'), gallery = location.hash === '#gallery';
  const catalog = window.petCatalog, registry = new Map(catalog.map(c => [c.id, c]));
  const discoveryKey = 'pet.mobile.seen';
  let storage, seen = new Set(), current = '', paused = false, generation = 0;
  try {
    storage = window.localStorage;
    seen = new Set(JSON.parse(storage.getItem(discoveryKey) || '[]').filter(id => registry.has(id)));
  } catch { /* Storage disabled: discovery lasts for this view. */ }
  const routine = createRoutine(catalog, storage);
  function spark(symbol) {
    const el = $('#spark');
    el.textContent = symbol;
    el.classList.remove('rise');
    void el.offsetWidth;
    el.classList.add('rise');
  }
  const director = createDirector(routine, play, spark);
  function failed() {
    if (!gallery && current !== 'idle') play('idle', 'daily');
    else $('#hint').hidden = false;
  }
  function start() {
    const request = generation;
    const token = window.petStarting;
    video.play().then(() => {
      if (token && request === generation && !paused) window.petPlayed = token;
    }).catch(error => {
      if (!paused && generation === request && error.name !== 'AbortError') failed();
    });
  }
  function play(id, kind) {
    if (!registry.has(id)) return;
    ++generation;
    $('#hint').hidden = true;
    $('#stage').classList.toggle('lift', kind === 'moving' && id === routine.id(106));
    if (current !== id) {
      current = id;
      video.src = '../pet/' + id + '.webm';
    } else if (video.ended || gallery) {
      video.currentTime = 0;
    }
    if (!paused) start();
  }
  video.muted = true;
  video.onerror = failed;
  video.onplaying = () => {
    if (gallery || paused || seen.has(current)) return;
    seen.add(current);
    try { storage.setItem(discoveryKey, JSON.stringify([...seen])); } catch {}
  };
  function initGallery() {
    document.body.classList.add('gallery');
    $('main').hidden = false;
    const filter = $('select'), all = $('#all'), list = $('section');
    filter.add(new Option('全部分类', ''));
    for (const group of new Set(catalog.map(c => c.group))) filter.add(new Option(group, group));
    function preview(clip) {
      $('#caption').textContent = clip.group + ' · ' + clip.name;
      play(clip.id);
      for (const button of list.children) button.setAttribute('aria-pressed', String(button.value === current));
    }
    function render() {
      $('#count').textContent = '已发现 ' + seen.size + ' / ' + registry.size;
      list.textContent = '';
      for (const clip of catalog) {
        if (filter.value && clip.group !== filter.value) continue;
        const button = document.createElement('button');
        button.value = clip.id;
        button.disabled = !all.checked && !seen.has(clip.id);
        button.textContent = button.disabled ? '未发现' : clip.name;
        button.setAttribute('aria-pressed', String(current === clip.id));
        button.onclick = () => preview(clip);
        list.appendChild(button);
      }
      list.scrollTop = 0;
    }
    filter.onchange = all.onchange = render;
    video.loop = true;
    preview(registry.get('idle'));
    render();
  }
  window.petEvent = (name, value) => {
    if (name === 'pause') {
      paused = true;
      if (!gallery) director.event('release');
      video.pause();
    } else if (name === 'resume') {
      paused = false;
      if (current) start();
    } else if (!gallery && name === "unlike") {
      spark("♡");
    } else if (!gallery) {
      window.petStarting = name === 'expression' ? value.token : null;
      try { director.event(name, value); } finally { window.petStarting = null; }
    }
  };
  if (gallery) initGallery();
  else {
    video.onended = director.ended;
    director.restore();
  }
})();
