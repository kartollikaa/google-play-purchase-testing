// The purchase model behind index.html. No page code here, so tools/simulator_test.js can walk every path.
'use strict';
const Simulator = (() => {
  const CARDS = [
    { id: 'approve', name: 'Test card, always approves' },
    { id: 'decline', name: 'Test card, always declines' },
    { id: 'slowApprove', name: 'Slow test card, approves after a few minutes' },
    { id: 'slowDecline', name: 'Slow test card, declines after a few minutes' },
    { id: 'chargeback', name: 'Test card, approves then charges back' },
  ];

  const start = (card = 'approve', trouble = 'none') => ({
    screen: 'shop', card, trouble, owned: 0, notice: '', purchase: null,
  });

  const open = (s) => s.screen !== 'home';
  const waiting = (s) => s.purchase?.google === 'PENDING';
  const unfinished = (s) => s.purchase?.google === 'PURCHASED' && !s.purchase.finished;

  // Every step carries the whole next state, so the page only has to show it.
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

  function deliver(r, ending) {
    const appOpen = open(r.state);
    r.step('server', null, 'The server delivers the product, once.',
      { owned: r.state.owned + 1, purchase: { server: 'delivered', deliveries: r.state.purchase.deliveries + 1 } });
    if (r.state.trouble === 'forget') {
      r.step('server', null, 'The server forgets to tell Google. A tester has 3 minutes to fix that.',
        appOpen ? { notice: 'paid' } : {}, { tone: 'wait' });
      return;
    }
    r.step('server', 'google', 'Delivered. The purchase is finished.', { purchase: { finished: true } });
    r.step('server', appOpen ? 'app' : null,
      appOpen ? 'The app shows the product. Done.' : 'The product is ready before the buyer opens the app.',
      appOpen ? { notice: 'paid' } : {}, { tone: 'good', ending });
  }

  function check(r, ending) {
    r.step('server', 'google', 'Is it paid?');
    const { google } = r.state.purchase;
    if (google === 'PENDING') {
      r.step('google', 'server', 'Not yet: PENDING.');
      r.step('server', 'app', 'The server delivers nothing and waits.', { notice: 'waiting' }, { tone: 'wait' });
    } else {
      r.step('google', 'server', 'Yes: PURCHASED.');
      deliver(r, ending);
    }
  }

  function send(r, ending) {
    r.step('app', 'server', 'Here is a token.', { purchase: { server: r.state.purchase.server ?? 'received' } });
    check(r, ending);
  }

  const actions = {
    buy: {
      can: (s) => s.screen === 'shop' && !waiting(s),
      run(r) {
        if (unfinished(r.state)) {
          r.step('google', 'app', 'You already own this item. The last purchase was never finished.', { screen: 'owned' }, { tone: 'bad' });
        } else {
          r.step('app', 'google', 'Google Play opens its own window. The app cannot see inside.', { screen: 'pay', notice: '', purchase: null });
        }
      },
    },
    choose: { can: (s) => s.screen === 'pay', run: (r) => r.step(null, null, 'Each test card has its own ending.', { screen: 'cards' }) },
    card: {
      can: (s) => s.screen === 'cards',
      run(r, id) {
        const card = CARDS.find((item) => item.id === id);
        r.step(null, null, `${card.name}. Now pay.`, { card: card.id, screen: 'pay' });
      },
    },
    close: {
      can: (s) => ['pay', 'cards'].includes(s.screen),
      run: (r) => r.step('google', 'app', 'Not completed. No token, no order, no product.', { screen: 'shop', notice: 'failed', purchase: null }, { tone: 'bad', ending: 'closed' }),
    },
    dismiss: {
      can: (s) => ['declined', 'owned'].includes(s.screen),
      run(r) {
        const declined = r.state.screen === 'declined';
        r.step('google', 'app', declined ? 'Not completed. No product, and the buyer can try again.' : 'Nothing was charged twice.',
          { screen: 'shop', notice: declined ? 'failed' : r.state.notice }, declined ? { tone: 'bad', ending: 'declined' } : {});
      },
    },
    pay: {
      can: (s) => s.screen === 'pay',
      run(r) {
        const { card, trouble } = r.state;
        r.step(null, 'google', 'The test bank is thinking.', { screen: 'busy' });
        if (card === 'decline') {
          r.step('google', null, 'The card was declined. The app may not learn why.', { screen: 'declined', purchase: null }, { tone: 'bad' });
          return;
        }
        const pending = card.startsWith('slow');
        r.step('google', 'app', pending ? 'A token, but no money yet. A web app cannot tell the difference.' : 'Here is a token, the key of this purchase.', {
          screen: trouble === 'close' ? 'busy' : 'shop', notice: 'checking',
          purchase: {
            card, google: pending ? 'PENDING' : 'PURCHASED', money: pending ? 'waiting' : 'received',
            server: null, finished: false, disputed: false, deliveries: 0,
          },
        });
        if (trouble === 'close') {
          r.step('app', null, 'The app closed before it sent the token. Your server does not know yet.', { screen: 'home', notice: '' }, { tone: 'bad' });
        } else {
          send(r, 'paid');
        }
      },
    },
    reopen: {
      can: (s) => s.screen === 'home',
      run(r) {
        r.step('app', 'google', 'Any unfinished purchases?', { screen: 'shop', notice: 'checking' });
        if (waiting(r.state) || unfinished(r.state) && r.state.purchase.money === 'received' && r.state.purchase.server !== 'delivered') {
          r.step('google', 'app', 'Yes, one. Here is its token.');
          send(r, 'restart');
        } else {
          const delivered = r.state.purchase.server === 'delivered';
          r.step('google', 'app', 'No. Nothing to pick up.');
          r.step('server', 'app', delivered ? 'The product is here.' : 'There is no paid purchase.', { notice: delivered ? 'paid' : r.state.purchase.money === 'returned' ? 'returned' : 'failed' }, { tone: delivered ? 'good' : 'bad' });
        }
      },
    },
    skip: {
      can: (s) => ['shop', 'home'].includes(s.screen) && (waiting(s) || unfinished(s) && s.purchase.money === 'received'
        || s.purchase?.card === 'chargeback' && s.purchase.money === 'received' && !s.purchase.disputed),
      run(r) {
        const { purchase } = r.state;
        if (purchase.google === 'PENDING') {
          const paid = purchase.card === 'slowApprove';
          r.step('google', 'server', 'A few minutes later: this purchase has changed.', {
            purchase: { google: paid ? 'PURCHASED' : 'CANCELLED', money: paid ? 'received' : 'failed', server: purchase.server ?? 'received' },
          });
          if (paid) {
            check(r, 'slowPaid');
          } else {
            r.step('server', 'google', 'Is it paid?');
            r.step('google', 'server', 'No: CANCELLED. Nothing was delivered, so there is nothing to take back.',
              { purchase: { server: 'revoked' }, notice: open(r.state) ? 'failed' : '' }, { tone: 'bad', ending: 'slowDeclined' });
          }
        } else if (purchase.server === null) {
          r.step('google', 'server', 'There is a new purchase. Here is its token.', { purchase: { server: 'received' } });
          check(r, 'restart');
        } else if (!purchase.finished) {
          r.step('google', 'server', 'Three minutes passed, the limit for a tester. The purchase is not finished, so the money goes back.',
            { purchase: { google: 'CANCELLED', money: 'returned' } }, { tone: 'bad' });
          r.step('server', null, 'The server takes the product back.', {
            owned: r.state.owned - 1, purchase: { server: 'revoked' }, notice: open(r.state) ? 'returned' : '',
          }, { tone: 'bad', ending: 'late' });
        } else {
          r.step('google', 'server', 'The buyer disputes the payment. Do you agree to a refund?', { purchase: { disputed: true } }, { tone: 'wait' });
          r.step('server', null, 'This is a question, not a refund. The product stays for now.', {}, { tone: 'wait', ending: 'dispute' });
        }
      },
    },
    again: {
      can: (s) => s.screen === 'shop' && ['delivered', 'revoked'].includes(s.purchase?.server),
      run(r) {
        const { server } = r.state.purchase;
        r.step('app', 'server', 'Here is the same token again.');
        r.step('server', null, server === 'delivered' ? 'I know this token. Nothing new is delivered.' : 'This token is closed. Nothing is delivered.', {},
          { tone: 'good', ending: server === 'delivered' ? 'twice' : undefined });
        if (unfinished(r.state) && server === 'delivered') {
          r.step('server', 'google', 'But I forgot to finish it. Now the purchase is finished.', { purchase: { finished: true } }, { tone: 'good' });
        }
      },
    },
    refund: {
      can: (s) => ['shop', 'home'].includes(s.screen) && s.purchase?.google === 'PURCHASED' && s.purchase.money === 'received',
      run(r) {
        const delivered = r.state.purchase.server === 'delivered';
        r.step('google', 'server', 'The money is returned and the purchase is revoked.', { purchase: { google: 'CANCELLED', money: 'returned' } });
        r.step('server', null, delivered ? 'The server takes the product back, once.' : 'The server closes this token. It will never deliver the product for it.', {
          owned: r.state.owned - (delivered ? 1 : 0), purchase: { server: 'revoked' }, notice: open(r.state) ? 'returned' : '',
        }, { tone: 'good', ending: delivered ? 'refund' : undefined });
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
  function act(state, name, value) {
    if (!can(state, name)) return [];
    const r = recorder(state);
    actions[name].run(r, value);
    return r.steps;
  }

  return { CARDS, actions: Object.keys(actions), start, can, act };
})();
if (typeof module !== 'undefined') module.exports = Simulator;
