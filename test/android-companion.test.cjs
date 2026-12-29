const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/pet-catalog.js');
require('../src/pet-routine.js');
require('../android/app/src/main/assets/companion/director.js');

function setup() {
  const routine = createRoutine(petCatalog);
  const clips = [], sparks = [];
  const director = createDirector(routine, action => {
    assert.ok(petCatalog.some(c => c.id === action), action);
    clips.push(action);
  }, symbol => sparks.push(symbol));
  director.restore();
  return { ...director, clips, sparks, routine };
}

test('overlay remembers the newest work state through a fling and restores after landing', () => {
  const { event, ended, clips } = setup();
  event('work', 'thinking');
  event('drag');
  event('throw');
  event('work', 'working');
  event('impact');
  event('land');
  ended();
  ended();
  assert.deepEqual(clips, ['idle','thinking','pet-106','pet-106','pet-096','pet-096','working','pet-112']);
  event('work', 'unknown');
  assert.equal(clips.at(-1), 'idle');
});

test('pat calms repeated pokes, releasing does not interrupt a pat and music does not interrupt work', () => {
  const { event, ended, clips, sparks, routine } = setup();
  event('work', 'waiting');
  for (let i = 0; i < 4; i++) event('tap');
  assert.equal(clips.at(-1), 'click-angry');
  event('pat');
  event('release');
  assert.equal(clips.at(-1), 'click-happy');
  assert.equal(sparks.at(-1), '♥');
  ended();
  event('music', true);
  assert.equal(clips.at(-1), 'waiting');
  event('work', 'idle');
  event('music', false);
  event('music', true);
  assert.ok(routine.music.includes(clips.at(-1)));
  event('music', false);
  assert.equal(clips.at(-1), 'idle');
});

test('drop, wake-up and one-shot completion return to daily activities', () => {
  const { event, ended, clips, routine } = setup();
  event('drag');
  event('release');
  event('throw');
  event('land');
  ended();
  event('work', 'success');
  ended();
  assert.deepEqual(clips, ['idle','pet-106','idle','pet-106','pet-024','idle','success','idle']);
  routine.next = () => 'pet-091';
  ended();
  event('music', true);
  assert.equal(clips.at(-1), 'pet-092');
});

test('gallery discovers only natural playback, supports previews of all 115 clips and category filters', () => {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const script = fs.readFileSync(require.resolve('../android/app/src/main/assets/companion/companion.js'), 'utf8');
  const storage = new Map();
  const localStorage = { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) };
  function view(hash) {
    function element() {
      return {
        classList: { toggle() {}, add() {}, remove() {} },
        value: '', children: [], setAttribute() {}, add() {},
        set textContent(v) { this.children = []; },
        appendChild(child) { this.children.push(child); },
        play() { this.playing = true; return Promise.resolve(); },
        pause() { this.playing = false; }
      };
    }
    const elements = {};
    const $ = selector => elements[selector] ||= element();
    const window = { petCatalog, localStorage };
    vm.runInNewContext(script, {
      document: { body: element(), querySelector: $, createElement: element },
      window, location: { hash }, Option: function() {}, createRoutine, createDirector
    });
    return { $, event: window.petEvent, video: $('video') };
  }
  const overlay = view('');
  overlay.video.onplaying();
  overlay.event('pat');
  overlay.video.onplaying();
  overlay.event('pause');
  assert.equal(overlay.video.playing, false);
  overlay.event('resume');
  assert.equal(overlay.video.playing, true);
  const { $, video } = view('#gallery');
  const list = $('section');
  assert.equal(list.children.filter(c => !c.disabled).length, 2);
  $('#all').checked = true;
  $('#all').onchange();
  assert.equal(list.children.length, 115);
  for (const button of list.children) {
    assert.equal(button.disabled, false);
    button.onclick();
    video.onplaying();
    assert.equal(video.src, '../pet/' + button.value + '.webm');
  }
  assert.deepEqual(JSON.parse(storage.get('pet.mobile.seen')), ['idle','click-happy']);
  $('select').value = '音乐';
  $('select').onchange();
  assert.equal(list.children.length, petCatalog.filter(c => c.group === '音乐').length);
});
