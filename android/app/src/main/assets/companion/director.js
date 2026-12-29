'use strict';
// Keep the desktop routine and IDs authoritative. Only interruption policy is mobile-specific.
globalThis.createDirector = function (routine, play, spark) {
  const { id, music } = routine;
  const work = new Set(['working', 'waiting', 'thinking', 'result', 'error', 'success']);
  const alternate = { working: id(112), thinking: id(80) };
  let status = 'idle', clip = 'idle', mode = 'daily', musicOn = false, taps = [], collided = false;
  let expiry;
  function show(action, kind) {
    clearTimeout(expiry);
    clip = action;
    mode = kind;
    play(action, kind);
  }
  function restore() {
    if (work.has(status)) show(status, 'work');
    else show('idle', 'daily');
  }
  function ended() {
    if (mode === 'moving') return show(clip, mode);
    if (mode === 'expression') return play(clip, mode);
    if (mode === 'reaction') return restore();
    if (mode === 'work') {
      if (status === 'success' || status === 'error') {
        status = 'idle';
        return restore();
      }
      return show(clip === status && alternate[status] ? alternate[status] : status, mode);
    }
    const action = routine.next(clip, new Date(), musicOn);
    if (musicOn && music.includes(action)) spark('♫');
    show(action, 'daily');
  }
  function event(name, value) {
    switch (name) {
      case 'work': {
        const state = work.has(value) ? value : 'idle';
        if (status === state) return;
        status = state;
        if (mode !== 'moving' && mode !== 'expression') restore();
        return;
      }
      case 'expression': {
        const clips = {happy:84, shy:83, angry:81, confused:2, celebrate:59, sleep:91, wave:82, surprise:104, sad:55, dance:26, think:80};
        if (mode === 'moving' || !Object.hasOwn(clips, value.action)) return;
        const effects = {heart:'♥', spark:'✦', sweat:'◢', question:'?', confetti:'✧', sleep:'Zz', music:'♫', none:''};
        const effect = Object.hasOwn(effects,value.effect) ? value.effect :
          ({happy:'heart', shy:'heart', celebrate:'confetti', sleep:'sleep', dance:'music', confused:'question', sad:'sweat'}[value.action] || 'spark');
        if (effects[effect]) spark(effects[effect]);
        show(id(clips[value.action]), 'expression');
        expiry = setTimeout(restore, Math.max(2000, Math.min(9000, value.duration || 5000)));
        return;
      }
      case 'music':
        if (musicOn === value) return;
        musicOn = Boolean(value);
        if (mode !== 'daily') return;
        if (musicOn) {
          spark('♫');
          if ([id(48), id(90), id(91)].includes(clip)) show(id(92), 'daily');
          else show(music[Math.floor(Math.random() * music.length)], 'daily');
        } else if (music.includes(clip)) restore();
        return;
      case 'heart': spark('♥'); return;
      case 'drag':
        taps = [];
        collided = false;
        return show(id(106), 'moving');
      case 'throw': return show(id(106), 'moving');
      case 'impact':
        collided = true;
        spark('✦');
        return show(id(96), 'moving');
      case 'land':
        spark('✧');
        show(id(collided ? 96 : 24), 'reaction');
        collided = false;
        return;
      case 'release':
        if (mode === 'moving') restore();
        return;
      case 'pat':
        taps = [];
        spark('♥');
        return show('click-happy', 'reaction');
      case 'tap': {
        const now = Date.now();
        taps = taps.filter(t => now - t < 4500).slice(-3);
        taps.push(now);
        if (taps.length >= 4) spark('!');
        const response = ['click-wave', 'click-tickle', 'click-shy', 'click-angry'];
        return show(response[taps.length - 1], 'reaction');
      }
    }
  }
  return { event, ended, restore };
};
