// node tools/trial_page_test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const page = process.argv[2] ?? path.join(__dirname, '../templates/trial-page.html');
const script = /<script>([\s\S]*)<\/script>/.exec(fs.readFileSync(page, 'utf8'))[1]
  .replace("const SERVER = ''", "const SERVER = '/trial'")
  .replace("const ACCOUNT = ''", "const ACCOUNT = 'buyer'");
const EMAIL = 'someone@example.com';
const TOKEN = 'T'.repeat(40);
const PRICED = [{ itemId: 'credits_pack', price: { currency: 'USD', value: '1' } }];

function open({ products = PRICED, failure = null } = {}) {
  const elements = {};
  const element = (id) => (elements[id] ??= {
    textContent: '',
    disabled: id === 'buy',
    prepend(text) { this.textContent = text + this.textContent; },
  });
  const result = { shown: 0, sent: [], copied: '', element, click: (id) => element(id).onclick() };
  const service = {
    getDetails: async () => products,
    listPurchases: async () => {
      if (failure) throw Object.assign(new Error(failure), { name: 'OperationError' });
      return [{ itemId: 'credits_pack', purchaseToken: TOKEN }, { itemId: 'other', purchaseToken: 'O'.repeat(40) }];
    },
  };
  class PaymentRequest {
    async canMakePayment() { return true; }
    async show() {
      result.shown += 1;
      return { details: { purchaseToken: TOKEN }, complete: async () => {} };
    }
  }
  const fetch = async (url, options) => {
    result.sent.push(JSON.parse(options.body));
    return { status: 200, json: async () => ({ state: 'PENDING', granted: false, contact: EMAIL }) };
  };
  const navigator = { clipboard: { writeText: (text) => { result.copied = text; } } };
  new Function('document', 'window', 'PaymentRequest', 'fetch', 'navigator', script)(
    { getElementById: element }, { getDigitalGoodsService: async () => service }, PaymentRequest, fetch, navigator,
  );
  return result;
}

const tests = {
  async 'does not pay before the price and the list were read'() {
    const trial = open();
    await trial.click('buy');
    assert.equal(trial.shown, 0);
    await trial.click('list');
    assert.equal(trial.element('buy').disabled, true);
    await trial.click('details');
    assert.equal(trial.element('buy').disabled, false);
    await trial.click('buy');
    assert.equal(trial.shown, 1);
  },
  async 'reading the list sends nothing, recovery sends only this product'() {
    const trial = open();
    await trial.click('list');
    assert.deepEqual(trial.sent, []);
    await trial.click('recover');
    assert.deepEqual(trial.sent, [{ productId: 'credits_pack', purchaseToken: TOKEN }]);
  },
  async 'a missing price or a failed list keeps Buy locked'() {
    for (const options of [{ products: [] }, { failure: 'clientAppUnavailable' }]) {
      const trial = open(options);
      await trial.click('details');
      await trial.click('list');
      assert.equal(trial.element('buy').disabled, true);
    }
  },
  async 'the copied summary has the state but no token or free text'() {
    const trial = open();
    await trial.click('recover');
    trial.click('copy');
    assert.match(trial.copied, /state PENDING, granted false/);
    assert.doesNotMatch(trial.copied, /TTTT|example\.com/);
    assert.doesNotMatch(trial.element('answers').textContent, /TTTT/);
    const failed = open({ failure: `clientAppUnavailable ${EMAIL}` });
    await failed.click('list');
    failed.click('copy');
    assert.match(failed.copied, /clientAppUnavailable$/m);
    assert.doesNotMatch(failed.copied, /example\.com/);
  },
};

(async () => {
  for (const [name, test] of Object.entries(tests)) {
    try {
      await test();
      console.log(`ok: ${name}`);
    } catch (error) {
      process.exitCode = 1;
      console.log(`FAILED: ${name}: ${error.message}`);
    }
  }
})();
