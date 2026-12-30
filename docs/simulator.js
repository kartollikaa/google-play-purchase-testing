// The purchase model behind index.html. No page code here, so tools/simulator_test.js can walk every path.
'use strict';
const Simulator = (() => {
  const CARDS = [
    { id: 'approve', name: 'Always approves' },
    { id: 'decline', name: 'Always declines' },
    { id: 'slowApprove', name: 'Slow, then approves' },
    { id: 'slowDecline', name: 'Slow, then declines' },
    { id: 'chargeback', name: 'Approves, then disputes' },
  ];

  // `owned` is the truth on the server, `shown` is what the phone was last told.
  // `closes`: the app dies right after the payment. `forgets`: the server never tells Google that it delivered.
  const start = (options = {}) => ({
    screen: 'shop', card: 'approve', closes: false, forgets: false, owned: 0, shown: 0, notice: '', purchase: null, ...options,
  });

  const open = (s) => s.screen !== 'home';
  const waiting = (s) => s.purchase?.google === 'PENDING';
  const unfinished = (s) => s.purchase?.google === 'PURCHASED' && !s.purchase.finished;

  // Every step carries the whole next state, so the page only has to show it.
  // `tag` is the short name of what travels from one side to the other.
  function recorder(initial) {
    let state = initial;
    const steps = [];
    return {
      steps,
      get state() { return state; },
      step(from, to, text, change = {}, extra = {}) {
        const { purchase, ...rest } = change;
        state = { ...state, ...rest };
        if ('purchase' in change) state.purchase = purchase && { ...state.purchase, ...purchase };
        steps.push({ from, to, text, state, ...extra });
      },
    };
  }

  // The phone learns nothing by itself: only a message changes what it shows. A closed app hears nothing.
  function tell(r, text, notice, extra) {
    if (open(r.state)) r.step('server', 'app', text, { notice, shown: r.state.owned }, extra);
  }
  const forget = (r) => r.step('server', null, 'The server forgets to tell Google. A tester has 3 minutes to fix that.', {}, { tone: 'wait' });

  function deliver(r, ending) {
    r.step('server', null, 'The server delivers the product, once.',
      { owned: r.state.owned + 1, purchase: { server: 'delivered', deliveries: r.state.purchase.deliveries + 1 } });
    if (r.state.forgets) {
      forget(r);
      tell(r, 'The app shows the product, but the purchase is not finished.', 'paid', { tone: 'wait', tag: 'Product' });
      return;
    }
    r.step('server', 'google', 'Delivered. The purchase is finished.', { purchase: { finished: true } }, { tag: 'Finished' });
    if (open(r.state)) tell(r, 'The app shows the product. Done.', 'paid', { tone: 'good', ending, tag: 'Product' });
    else r.step('server', null, 'The product is ready before the buyer opens the app.', {}, { tone: 'good', ending });
  }

  function check(r, ending) {
    r.step('server', 'google', 'Is it paid?', {}, { tag: 'Paid?' });
    if (waiting(r.state)) {
      r.step('google', 'server', 'Not yet: PENDING.', {}, { tag: 'PENDING', tone: 'wait' });
      if (open(r.state)) tell(r, 'The server delivers nothing and waits.', 'waiting', { tone: 'wait', tag: 'Wait' });
      else r.step('server', null, 'The server delivers nothing and waits.', {}, { tone: 'wait' });
    } else {
      r.step('google', 'server', 'Yes: PURCHASED.', {}, { tag: 'PURCHASED', tone: 'good' });
      deliver(r, ending);
    }
  }

  function recognise(r) {
    const delivered = r.state.purchase.server === 'delivered';
    r.step('server', null, delivered ? 'I know this token. Nothing new is delivered.' : 'This token is closed. Nothing is delivered.',
      {}, { tone: 'good', ending: delivered ? 'twice' : undefined });
    if (!delivered) return;
    if (unfinished(r.state) && r.state.forgets) forget(r);
    else if (unfinished(r.state)) r.step('server', 'google', 'But I forgot to finish it. Now the purchase is finished.', { purchase: { finished: true } }, { tone: 'good', tag: 'Finished' });
    if (r.state.notice !== 'paid') tell(r, 'The product is here.', 'paid', { tone: 'good', tag: 'Product' });
  }

  // A message from Google is a reason to ask, not a proof.
  function takeBack(r, extra) {
    const delivered = r.state.purchase.server === 'delivered';
    r.step('server', 'google', 'Is it paid?', {}, { tag: 'Paid?' });
    r.step('google', 'server', 'No: CANCELLED.', {}, { tone: 'bad', tag: 'CANCELLED' });
    r.step('server', null, delivered ? 'The server takes the product back, once.' : 'The server closes this token. It will never deliver the product for it.',
      { owned: r.state.owned - (delivered ? 1 : 0), purchase: { server: 'revoked' } }, extra);
    tell(r, 'The app hears about the refund.', 'returned', { tone: 'bad', tag: 'Refund' });
  }

  function send(r, ending) {
    const known = ['delivered', 'revoked'].includes(r.state.purchase.server);
    r.step('app', 'server', known ? 'Here is the same token again.' : 'Here is a token.',
      { purchase: { server: r.state.purchase.server ?? 'received' } }, { tag: 'Token' });
    if (known) recognise(r); else check(r, ending);
  }

  const actions = {
    buy: {
      can: (s) => s.screen === 'shop' && !waiting(s),
      run(r) {
        if (unfinished(r.state)) {
          r.step('google', 'app', 'You already own this item. The last purchase was never finished.', { screen: 'owned' }, { tone: 'bad', tag: 'Refusal' });
        } else {
          r.step('app', 'google', 'Google Play opens its own window. Choose a test card and pay.', { screen: 'pay', notice: '', purchase: null }, { tag: 'Buy' });
        }
      },
    },
    close: {
      can: (s) => s.screen === 'pay',
      run: (r) => r.step('google', 'app', 'Not completed. No token, no order, no product.', { screen: 'shop', notice: 'failed', purchase: null }, { tone: 'bad', ending: 'closed', tag: 'Not completed' }),
    },
    dismiss: {
      can: (s) => ['declined', 'owned'].includes(s.screen),
      run(r) {
        const declined = r.state.screen === 'declined';
        if (declined) r.step('google', 'app', 'Not completed. No product, and the buyer can try again.', { screen: 'shop', notice: 'failed' }, { tone: 'bad', ending: 'declined', tag: 'Not completed' });
        else r.step('app', null, 'Nothing was charged twice.', { screen: 'shop' });
      },
    },
    pay: {
      can: (s) => s.screen === 'pay',
      run(r) {
        const { card, closes } = r.state;
        r.step('app', 'google', 'The test bank is thinking.', { screen: 'busy' }, { tag: 'Payment' });
        if (card === 'decline') {
          r.step('google', null, 'The card was declined. The app may not learn why.', { screen: 'declined', purchase: null }, { tone: 'bad' });
          return;
        }
        const pending = card.startsWith('slow');
        r.step('google', 'app', pending ? 'A token, but no money yet. A web app cannot tell the difference.' : 'Here is a token, the key of this purchase.', {
          screen: closes ? 'busy' : 'shop', notice: 'checking',
          purchase: {
            card, google: pending ? 'PENDING' : 'PURCHASED', money: pending ? 'waiting' : 'received',
            server: null, finished: false, disputed: false, deliveries: 0,
          },
        }, { tag: 'Token' });
        if (closes) {
          r.step('app', null, 'The app closed before it sent the token. Your server does not know yet.', { screen: 'home', notice: '' }, { tone: 'bad' });
        } else {
          send(r, 'paid');
        }
      },
    },
    reopen: {
      can: (s) => s.screen === 'home',
      run(r) {
        r.step('app', 'google', 'Any unfinished purchases?', { screen: 'shop', notice: 'checking' }, { tag: 'Purchases?' });
        if (waiting(r.state) || unfinished(r.state)) {
          r.step('google', 'app', 'Yes, one. Here is its token.', {}, { tag: 'Token' });
          send(r, 'restart');
        } else {
          const delivered = r.state.purchase.server === 'delivered';
          r.step('google', 'app', 'No. Nothing to pick up.', {}, { tag: 'Nothing' });
          r.step('server', 'app', delivered ? 'The product is here.' : 'There is no paid purchase.',
            { shown: r.state.owned, notice: delivered ? 'paid' : r.state.purchase.money === 'returned' ? 'returned' : 'failed' },
            { tone: delivered ? 'good' : 'bad', tag: delivered ? 'Product' : 'Nothing' });
        }
      },
    },
    wait: {
      can: (s) => ['shop', 'home'].includes(s.screen) && (waiting(s) || unfinished(s) && s.purchase.money === 'received'
        || s.purchase?.card === 'chargeback' && s.purchase.money === 'received' && !s.purchase.disputed),
      run(r) {
        const { purchase } = r.state;
        if (purchase.google === 'PENDING') {
          const paid = purchase.card === 'slowApprove';
          r.step('google', 'server', 'A few minutes later: this purchase has changed.', {
            purchase: { google: paid ? 'PURCHASED' : 'CANCELLED', money: paid ? 'received' : 'failed', server: purchase.server ?? 'received' },
          }, { tag: 'Update' });
          if (paid) {
            check(r, 'slowPaid');
          } else {
            r.step('server', 'google', 'Is it paid?', {}, { tag: 'Paid?' });
            r.step('google', 'server', 'No: CANCELLED. Nothing was delivered, so there is nothing to take back.',
              { purchase: { server: 'revoked' } }, { tone: 'bad', ending: 'slowDeclined', tag: 'CANCELLED' });
            tell(r, 'The app hears that the payment failed.', 'failed', { tone: 'bad', tag: 'Not completed' });
          }
        } else if (purchase.server === null) {
          r.step('google', 'server', 'There is a new purchase. Here is its token.', { purchase: { server: 'received' } }, { tag: 'Token' });
          check(r, 'restart');
        } else if (!purchase.finished) {
          r.step('google', 'server', 'Three minutes passed, the limit for a tester. The purchase is not finished, so the money goes back.',
            { purchase: { google: 'CANCELLED', money: 'returned' } }, { tone: 'bad', tag: 'Refund' });
          takeBack(r, { tone: 'bad', ending: 'late' });
        } else {
          r.step('google', 'server', 'The buyer disputes the payment. Do you agree to a refund?', { purchase: { disputed: true } }, { tone: 'wait', tag: 'Dispute' });
          r.step('server', null, 'This is a question, not a refund. The product stays for now.', {}, { tone: 'wait', ending: 'dispute' });
        }
      },
    },
    again: {
      can: (s) => s.screen === 'shop' && ['delivered', 'revoked'].includes(s.purchase?.server),
      run: (r) => send(r),
    },
    refund: {
      can: (s) => ['shop', 'home'].includes(s.screen) && s.purchase?.google === 'PURCHASED' && s.purchase.money === 'received',
      run(r) {
        const delivered = r.state.purchase.server === 'delivered';
        r.step('google', 'server', 'The money is returned and the purchase is revoked.', { purchase: { google: 'CANCELLED', money: 'returned' } }, { tag: 'Refund' });
        takeBack(r, { tone: 'good', ending: delivered ? 'refund' : undefined });
      },
    },
    refundOnly: {
      can: (s) => actions.refund.can(s) && s.purchase.finished,
      run(r) {
        r.step('google', null, 'The money is returned. Google sends no message to the server.', { purchase: { money: 'returned' } }, { tone: 'wait' });
        r.step('server', null, 'The server heard nothing, so the product stays.', {}, { tone: 'wait' });
      },
    },
  };

  const can = (state, name) => Boolean(actions[name].can(state));
  // The last step of an action is marked `rest`: only there the next action may begin.
  function act(state, name) {
    if (!can(state, name)) return [];
    const r = recorder(state);
    actions[name].run(r);
    r.steps[0].action = name;
    r.steps.at(-1).rest = true;
    return r.steps;
  }

  return { CARDS, actions: Object.keys(actions), start, can, act };
})();
if (typeof module !== 'undefined') module.exports = Simulator;
