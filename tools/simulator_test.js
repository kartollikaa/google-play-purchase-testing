// node tools/simulator_test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { CARDS, actions, start, can, act } = require(process.argv[2] ?? '../docs/simulator.js');

const RU = require('../docs/ru.js');

const page = fs.readFileSync(path.join(__dirname, '../docs/index.html'), 'utf8');
const LEVERS = [{}, { closes: true }, { forgets: true }, { closes: true, forgets: true }];
const REPEATED = /^[A-Z]+$/;

// An object among the names moves a switch or picks a card between two actions.
function play(options, ...names) {
  const endings = [];
  let state = start(options);
  for (const name of names) {
    if (typeof name === 'object') { state = { ...state, ...name }; continue; }
    assert.ok(can(state, name), `${name} is possible`);
    for (const step of act(state, name)) {
      state = step.state;
      if (step.ending) endings.push(step.ending);
    }
  }
  return { state, endings };
}

// Walks every state within one bought product and a second attempt.
function walk(visit) {
  const seen = new Set();
  const queue = LEVERS.flatMap((levers) => CARDS.map(({ id }) => start({ ...levers, card: id })));
  while (queue.length) {
    const state = queue.pop();
    const key = JSON.stringify(state);
    if (seen.has(key) || Math.abs(state.owned) > 1) continue;
    seen.add(key);
    for (const name of actions) {
      const steps = act(state, name);
      steps.forEach((step) => visit(step, state, name));
      if (steps.length) queue.push(steps.at(-1).state);
    }
    // The switches can be moved at any time.
    LEVERS.forEach((levers) => queue.push({ ...state, closes: false, forgets: false, ...levers }));
  }
  return seen.size;
}

const tests = {
  'every text of the site has a Russian version'() {
    const texts = new Set(CARDS.map(({ name }) => name));
    walk(({ text, tag }) => { texts.add(text); if (tag && !REPEATED.test(tag)) texts.add(tag); });
    const [body, script] = page.split('<body>')[1].split('<script src="simulator.js">');
    for (const [, text] of body.matchAll(/>([^<>]*[a-z][^<>]*)</g)) texts.add(text.replace('&nbsp;', '').trim());
    for (const [, text] of body.matchAll(/aria-label="([^"]+)"/g)) texts.add(text);
    for (const [, text] of script.matchAll(/(?<![\w])'([A-Z][^'\n]*[a-z][^'\n]*)'/g)) if (!/^M\d/.test(text)) texts.add(text);
    ['GitHub', 'Google Play', 'Turn on JavaScript to use the sandbox.', 'Русский', 'English', 'Escape'].forEach((text) => texts.delete(text));
    assert.ok(texts.size > 120, `only ${texts.size} texts`);
    assert.deepEqual([...texts].filter((text) => !RU[text]), []);
    assert.deepEqual(Object.keys(RU).filter((text) => !texts.has(text)), []);
  },
  'the product is delivered only for a paid purchase, and once per token'() {
    const visited = walk(({ state }, before) => {
      const { purchase } = state;
      assert.ok(state.owned >= 0);
      if (state.owned > before.owned) assert.equal(purchase.google, 'PURCHASED');
      if (purchase) assert.ok(purchase.deliveries <= 1);
      if (purchase?.google === 'PENDING') assert.notEqual(purchase.server, 'delivered');
      if (purchase?.server === 'revoked') assert.equal(purchase.google, 'CANCELLED');
    });
    assert.ok(visited > 50, `only ${visited} states`);
  },
  'every ending on the page can be reached, and no other exists'() {
    const reached = new Set();
    walk(({ ending }) => ending && reached.add(ending));
    const listed = [...page.matchAll(/\{ id: '(\w+)', title:/g)].map((match) => match[1]);
    assert.deepEqual([...reached].sort(), listed.sort());
  },
  'each ready case on the page ends the way its name says'() {
    const cases = [...page.matchAll(/\{ id: '(\w+)', title: '[^']+',(?: set: (\{[^}]*\}),)? play: \[([^\]]+)\]/g)];
    assert.equal(cases.length, 10);
    for (const [, id, set = '{}', names] of cases) {
      const options = Object.fromEntries([...set.matchAll(/(\w+): (?:'(\w+)'|true)/g)].map(([, key, value]) => [key, value ?? true]));
      assert.equal(play(options, ...names.match(/\w+/g)).endings.at(-1), id);
    }
  },
  'every message between two sides has a short name, and an action ends at rest'() {
    walk(({ from, to, tag, text }) => { if (from && to) assert.ok(tag, text); });
    const steps = act({ ...start(), screen: 'pay' }, 'pay');
    assert.deepEqual(steps.map(({ rest = false }) => rest), [...Array(steps.length - 1).fill(false), true]);
    assert.equal(steps[0].action, 'pay');
  },
  'the phone changes only when a message reaches it'() {
    const last = new Map();
    walk((step, before) => {
      const previous = step.action ? before : last.get('step');
      last.set('step', step.state);
      if (step.to === 'app' || step.from === 'app') return;
      assert.deepEqual([step.state.shown, step.state.notice], [previous.shown, previous.notice], step.text);
    });
    assert.equal(play({}, 'buy', 'pay', 'refund').state.shown, 0);
    assert.equal(play({ closes: true }, 'buy', 'pay', 'wait').state.shown, 0);
    assert.equal(play({ closes: true }, 'buy', 'pay', 'wait', 'reopen').state.shown, 1);
  },
  'a slow card gives a token first and the product later'() {
    assert.equal(play({ card: 'slowApprove' }, 'buy', 'pay').state.owned, 0);
    assert.equal(play({ card: 'slowApprove' }, 'buy', 'pay', 'wait').state.owned, 1);
    assert.equal(play({ card: 'slowDecline' }, 'buy', 'pay', 'wait').state.owned, 0);
  },
  'an app that closed after the payment still delivers once'() {
    const { state, endings } = play({ closes: true }, 'buy', 'pay', 'reopen', 'again');
    assert.equal(state.owned, 1);
    assert.deepEqual(endings, ['restart', 'twice']);
  },
  'a message from Google delivers while the app stays closed'() {
    const { state, endings } = play({ closes: true }, 'buy', 'pay', 'wait');
    assert.deepEqual([state.screen, state.owned, state.purchase.finished, endings], ['home', 1, true, ['restart']]);
  },
  'the same token finishes a purchase only when the server no longer forgets'() {
    const outcome = ({ state }) => [state.owned, state.purchase.deliveries, state.purchase.finished];
    assert.deepEqual(outcome(play({ forgets: true }, 'buy', 'pay', 'again')), [1, 1, false]);
    assert.deepEqual(outcome(play({ forgets: true }, 'buy', 'pay', { forgets: false }, 'again')), [1, 1, true]);
    assert.deepEqual(outcome(play({ closes: true, forgets: true }, 'buy', 'pay', 'wait', { forgets: false }, 'reopen')), [1, 1, true]);
  },
  'an unfinished purchase blocks the next one, then the money goes back'() {
    assert.equal(play({ forgets: true }, 'buy', 'pay', 'buy').state.screen, 'owned');
    const { state } = play({ forgets: true }, 'buy', 'pay', 'wait');
    assert.deepEqual([state.owned, state.purchase.money], [0, 'returned']);
  },
  'only a refund with revoke takes the product back'() {
    assert.equal(play({}, 'buy', 'pay', 'refund').state.owned, 0);
    assert.equal(play({}, 'buy', 'pay', 'refundOnly').state.owned, 1);
    assert.equal(play({ card: 'chargeback' }, 'buy', 'pay', 'wait').state.owned, 1);
  },
};

for (const [name, test] of Object.entries(tests)) {
  test();
  console.log('ok', name);
}
