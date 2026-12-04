// Card value: the stored value on an EZ-Link or NETS FlashPay card, read by holding it to the
// back of the phone. Only in the Android app (2.0.0 and later) on a phone with NFC, which the
// app reads the card with (CardPlugin.java, through js/app-bridge.js); a web page can't. The
// tray's card button shows only there, and the app's Card value shortcut opens it (#card).
// From 2.0.8 to December 2026, holding a card to the phone without either opened it too
// (CardPlugin's "tapped", still listened for from those versions). It opened for Touch 'n Go and
// bank cards as well, over their own apps, so the app now reads a card only while this is open.
//
// The value is read straight off the card. Cards on SimplyGo's account-based ticketing keep
// their value in the SimplyGo account instead, so the card's own figure can be out of date or
// meaningless for them; SimplyGo's button is next to this one for those. A value outside what
// a card can hold isn't shown at all, and the card's data can be copied (without its numbers)
// to work out why.
//
// From 2.2.0 the app says the moment it finds a card, so the page can say to keep holding it,
// and once it's read the page says it's done, with a short double buzz.
// Plain script: this project does not use ES modules, so exports go on window.
(function () {
  const $ = (sel) => document.querySelector(sel);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ico = (name) => `<span class="ico" aria-hidden="true">${window.icon(name)}</span>`;

  const dollars = (cents) => `${cents < 0 ? '−' : ''}$${(Math.abs(cents) / 100).toFixed(2)}`;
  const date = (ms) => new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Asia/Singapore', day: 'numeric', month: 'short', year: 'numeric' });
  // The card number as printed: four groups of four.
  const can = (s) => String(s).replace(/(.{4})(?=.)/g, '$1 ');

  // A card holds up to $500, and can go a little below nothing on a ride it couldn't cover.
  const MAX_CENTS = 50000;
  const MIN_CENTS = -1000;

  let reading = false;
  let lastRaw = null;

  const available = () => Boolean(window.AppBridge?.native && AppBridge.has('card'));

  function show(html, { again = false, nfc = false } = {}) {
    $('#cardBody').innerHTML = html;
    $('#cardAgain').hidden = !again;
    $('#cardNfc').hidden = !nfc;
  }

  async function open() {
    if (!window.AppBridge?.native) return;
    await AppBridge.ready(5000);
    if (!available()) return;
    openModal('cardModal');
    read();
  }

  async function read() {
    if (reading) return;
    const { nfc } = await AppBridge.call('Card', 'status').catch(() => ({ nfc: 'none' }));
    if (nfc === 'none') return show(`<p>${esc(I18n.t("card.noNfc", "This phone can't read cards: it has no NFC."))}</p>`);
    if (nfc === 'off') return show(`<p>${esc(I18n.t('offline.nfcOff', 'NFC is off. Turn it on, then come back here.'))}</p>`, { nfc: true });

    reading = true;
    show(`<div class="cardWait">${ico('card')}<p><strong>${esc(I18n.t('card.hold', 'Hold your card to the back of the phone'))}</strong></p>` +
      `<p class="sub">${esc(I18n.t("card.nearCamera", "Near the camera on most phones. Keep it still until it's read."))}</p></div>`);
    try {
      showCard(await AppBridge.call('Card', 'read'));
    } catch (err) {
      showError(err?.code, err?.data?.raw);
    } finally {
      reading = false;
    }
  }

  // The app's found a card and is reading it (2.2.0): it isn't done until the value shows.
  function readingNow() {
    if ($('#cardModal').classList.contains('hidden')) openModal('cardModal');
    show(`<div class="cardWait cardReading">${ico('card')}<p><strong>${esc(I18n.t('card.reading', 'Reading your card…'))}</strong></p>` +
      `<p class="sub">${esc(I18n.t('card.keepHolding', 'Keep holding it still. It takes about a second.'))}</p></div>`);
  }

  // Read: a short double buzz, and a line saying the card can come away now.
  const DONE_BUZZ = [40, 60, 40];
  const doneLine = () => `<p class="cardDone">${ico('check')} ${esc(I18n.t('card.done', 'Done: you can take your card away.'))}</p>`;

  function showCard(c) {
    lastRaw = c.raw || null;
    navigator.vibrate?.(DONE_BUZZ);
    const expired = c.expiry < Date.now();
    if (!(c.balance >= MIN_CENTS && c.balance <= MAX_CENTS)) {
      show(
        doneLine() +
        `<p><strong>${esc(I18n.t("card.unreadable", "This card's value couldn't be read."))}</strong></p>` +
        `<p class="sub">${esc(I18n.t("card.unreadableHelp", "Check it in the SimplyGo app for now. To help fix this, open Card data below, copy it and send it to us: it doesn't include your card's number."))}</p>` +
        rawBlock(),
        { again: true },
      );
      return;
    }
    show(
      doneLine() +
      `<p class="cardValue">${dollars(c.balance)}</p>` +
      `<p class="sub">${esc(I18n.t('card.onCard', 'on card {can}', { can: can(c.can) }))}</p>` +
      `<dl class="cardFacts">` +
      `<dt>${esc(I18n.t('card.expires', 'Expires'))}</dt><dd>${expired ? `<strong>${esc(I18n.t('card.expired', 'Expired'))}</strong> ` : ''}${date(c.expiry)}</dd>` +
      (c.autoloadOn && c.autoload > 0 && c.autoload <= MAX_CENTS ? `<dt>${esc(I18n.t('card.autoTopUp', 'Auto top-up'))}</dt><dd>${esc(I18n.t('card.whenLow', '{amount} when it runs low', { amount: dollars(c.autoload) }))}</dd>` : '') +
      `</dl>` +
      (c.balance < 300 ? `<p class="cardLow">${ico('alert')} ${esc(I18n.t('card.low', 'Under $3: top up before your next ride.'))}</p>` : '') +
      historyBlock(c.history) +
      `<p class="mode-note">${esc(I18n.t('card.simplygo', 'A card on SimplyGo keeps its value in your SimplyGo account, so this can be out of date for it: check the SimplyGo app.'))}</p>` +
      rawBlock(),
      { again: true },
    );
  }

  function showError(code, raw) {
    const why = {
      'not-cepas': I18n.t("card.notCepas", "That card couldn't be read as an EZ-Link or NETS FlashPay card. Bank cards and phones can't be read for a value."),
      lost: I18n.t('card.lost', 'The card moved away too soon. Hold it still against the phone, and try again.'),
      off: I18n.t('offline.nfcOff', 'NFC is off. Turn it on, then come back here.'),
      cancelled: null,
    }[code];
    lastRaw = raw || null;
    if (why !== null) show(`<p>${esc(why || I18n.t("card.failed", "Couldn't read the card. Try again."))}</p>` + rawBlock(), { again: true, nfc: code === 'off' });
  }

  // A card held to the phone while the card value wasn't waiting for one, already read by the
  // app: shown wherever you are, over whatever's open.
  function tapped(c) {
    if (reading) return;
    if ($('#cardModal').classList.contains('hidden')) openModal('cardModal');
    if (c?.error) showError(c.error, c.raw);
    else if (c) showCard(c);
  }

  // The card's last rides and top-ups, newest first, as the card keeps them.
  const KINDS = { bus: ['bus', I18n.t('history.bus', 'Bus')], train: ['train', I18n.t('card.train', 'Train')], topup: ['card', I18n.t('card.topUp', 'Top-up')], refund: ['bus', I18n.t('card.refund', 'Bus refund')], other: ['card', I18n.t('card.other', 'Other')] };
  const when = (ms) => new Date(ms).toLocaleString(I18n.lang() === 'en' ? 'en-GB' : I18n.lang(), { timeZone: 'Asia/Singapore', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  function historyBlock(history) {
    if (!Array.isArray(history) || !history.length) return '';
    const rows = history.slice(0, 15).map((h) => {
      const [icon, label] = KINDS[h.type] || KINDS.other;
      // A bus's "BUS228" or "BUS  21" says its number; a train's "HBC-BDK" its stations.
      const what = h.type === 'bus' || h.type === 'refund' ? I18n.t('favs.bus', 'Bus {no}', { no: h.what.replace(/^BUS\s*/i, '') }) : h.what;
      return `<li>${ico(icon)}<span class="cardRide"><span>${esc(what || label)}</span><span class="sub">${esc(when(h.time))}</span></span>` +
        `<span class="cardAmt${h.amount > 0 ? ' plus' : ''}">${h.amount > 0 ? '+' : ''}${dollars(h.amount)}</span></li>`;
    }).join('');
    return `<p class="modal-section-label cardHistLabel">${esc(I18n.t('card.history', 'Recent rides and top-ups'))}</p><ul class="cardHistory">${rows}</ul>`;
  }

  // The card's data as read, without its numbers, to copy and send if a card reads wrongly.
  function rawBlock() {
    if (!lastRaw) return '';
    return `<details class="cardRaw"><summary>${esc(I18n.t('card.data', 'Card data'))}</summary><code>${esc(lastRaw)}</code>` +
      `<button type="button" class="iconBtn" data-card-copy>${ico('copy')} ${esc(I18n.t('card.copy', 'Copy'))}</button></details>`;
  }

  function init() {
    // The button shows once the app's said it can, and its switch in Settings' Edge Tray buttons.
    const showButton = () => {
      $('#cardBtn').hidden = !available();
      $('#trayExtrasPick [data-tray-show="card"]').hidden = !available();
    };
    window.addEventListener('app:ready', showButton);
    showButton();
    $('#cardBtn').addEventListener('click', open);
    AppBridge.on('Card', 'tapped', tapped);
    AppBridge.on('Card', 'reading', readingNow);
    $('#cardAgain').addEventListener('click', read);
    $('#cardBody').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-card-copy]');
      if (!btn || !lastRaw) return;
      navigator.clipboard?.writeText(lastRaw).then(() => { btn.lastChild.textContent = ` ${I18n.t('share.copied', 'Copied')}`; }).catch(() => {});
    });
    $('#cardNfc').addEventListener('click', () => AppBridge.call('SgBus', 'openSettings', { what: 'nfc' }));
    $('#cardModal').addEventListener('modalclose', () => {
      if (reading) AppBridge.call('Card', 'cancel').catch(() => {});
    });
    // Back from NFC's settings: try again.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && !$('#cardModal').classList.contains('hidden') && !reading && !$('#cardNfc').hidden) read();
    });
  }

  window.Card = { open };
  init();
})();
