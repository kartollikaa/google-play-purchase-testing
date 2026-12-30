// node tools/simulator_test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { CARDS, actions, start, can, act } = require(process.argv[2] ?? '../docs/simulator.js');

const RU = require('../docs/ru.js');

const page = fs.readFileSync(path.join(__dirname, '../docs/index.html'), 'utf8');
const TROUBLES = ['none', 'close', 'forget'];

function play(card, trouble, ...names) {
  const endings = [];
  let state = start(card, trouble);
  for (const name of names) {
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
  const queue = TROUBLES.flatMap((trouble) => CARDS.map(({ id }) => start(id, trouble)));
  while (queue.length) {
    const state = queue.pop();
    const key = JSON.stringify(state);
    if (seen.has(key) || Math.abs(state.owned) > 1) continue;
    seen.add(key);
    for (const name of actions) {
      if (name === 'card') continue;
      const steps = act(state, name);
      steps.forEach((step) => visit(step, state, name));
      if (steps.length) queue.push(steps.at(-1).state);
    }
  }
  return seen.size;
}

const tests = {
  'every text of the site has a Russian version'() {
    const texts = new Set(CARDS.map(({ name }) => name));
    CARDS.forEach(({ id }) => act({ ...start(), screen: 'cards' }, 'card', id).forEach((step) => texts.add(step.text)));
    walk((step) => texts.add(step.text));
    const [body, script] = page.split('<body>')[1].split('<script src="simulator.js">');
    for (const [, text] of body.matchAll(/>([^<>]*[a-z][^<>]*)</g)) texts.add(text.replace('&nbsp;', '').trim());
    for (const [, text] of body.matchAll(/aria-label="([^"]+)"/g)) texts.add(text);
    for (const [, text] of script.matchAll(/(?<![\w])'([A-Z][^'\n]*[a-z][^'\n]*)'/g)) if (!/^[MA][\d.]/.test(text)) texts.add(text);
    ['GitHub', 'Google Play', 'Turn on JavaScript to use the sandbox.', 'Русский', 'English', 'Escape'].forEach((text) => texts.delete(text));
    assert.ok(texts.size > 120, `only ${texts.size} texts`);
    assert.deepEqual([...texts].filter((text) => !RU[text]), []);
    assert.deepEqual(Object.keys(RU).filter((text) => !texts.has(text) && !/^(done|chosen|to|\{.*)$/.test(text)), []);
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
  'a slow card gives a token first and the product later'() {
    assert.equal(play('slowApprove', 'none', 'buy', 'pay').state.owned, 0);
    assert.equal(play('slowApprove', 'none', 'buy', 'pay', 'skip').state.owned, 1);
    assert.equal(play('slowDecline', 'none', 'buy', 'pay', 'skip').state.owned, 0);
  },
  'an app that closed after the payment still delivers once'() {
    const { state, endings } = play('approve', 'close', 'buy', 'pay', 'reopen', 'again');
    assert.equal(state.owned, 1);
    assert.deepEqual(endings, ['restart', 'twice']);
  },
  'a message from Google delivers while the app stays closed'() {
    const { state, endings } = play('approve', 'close', 'buy', 'pay', 'skip');
    assert.deepEqual([state.screen, state.owned, state.purchase.finished, endings], ['home', 1, true, ['restart']]);
  },
  'the same token finishes a purchase the server forgot'() {
    const { state } = play('approve', 'forget', 'buy', 'pay', 'again');
    assert.deepEqual([state.owned, state.purchase.deliveries, state.purchase.finished], [1, 1, true]);
  },
  'an unfinished purchase blocks the next one, then the money goes back'() {
    assert.equal(play('approve', 'forget', 'buy', 'pay', 'buy').state.screen, 'owned');
    const { state } = play('approve', 'forget', 'buy', 'pay', 'skip');
    assert.deepEqual([state.owned, state.purchase.money], [0, 'returned']);
  },
  'only a refund with revoke takes the product back'() {
    assert.equal(play('approve', 'none', 'buy', 'pay', 'refund').state.owned, 0);
    assert.equal(play('approve', 'none', 'buy', 'pay', 'refundOnly').state.owned, 1);
    assert.equal(play('chargeback', 'none', 'buy', 'pay', 'skip').state.owned, 1);
  },
};

for (const [name, test] of Object.entries(tests)) {
  test();
  console.log('ok', name);
}
