/*
 * Draws the card Kartei.cs describes. Every click goes back as a word.
 *
 * { title, rows: [{ name, value, share, path, action }], hint, isWrong, text, phone: { on, url, hint }, note, check, back,
 *   buttons }
 */
/* global qrcode */
(() => {
  const host = window.chrome.webview;
  const main = document.querySelector('main');
  const footer = document.querySelector('footer');

  /** Text always stays text: what a release says about itself never becomes markup. */
  const make = (tag, attributes = {}, ...children) => {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) {
      if (value !== undefined && value !== false) element.setAttribute(name, value === true ? '' : value);
    }
    element.append(...children.filter((child) => child !== null && child !== undefined));
    return element;
  };

  /** The beginning and the end say the most about a folder. */
  const short = (path) => (path.length > 62 ? `${path.slice(0, 22)}…${path.slice(-39)}` : path);

  const line = ({ name, value, share, path, action }) => {
    const waits = share === 0;
    const parts = [make('span', {}, name), make('b', { title: path }, path ? short(path) : (value ?? ''))];
    if (share) parts.push(make('span', { class: 'ink', style: `width:${Math.round(share * 1000) / 10}%` }));
    if (action) return make('button', { type: 'button', class: 'line', 'data-action': action }, ...parts);
    return make('div', { class: waits ? 'line waits' : 'line' }, ...parts);
  };

  const code = (url) => {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const size = qr.getModuleCount();
    let path = '';
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    // Four modules of white all around belong to the code.
    svg.setAttribute('viewBox', `0 0 ${size + 8} ${size + 8}`);
    svg.setAttribute('class', 'code');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `QR-Code für ${url}`);
    svg.setAttribute('shape-rendering', 'crispEdges');
    const dark = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    dark.setAttribute('d', path);
    dark.setAttribute('fill', '#000000');
    svg.append(dark);
    return svg;
  };

  const phone = ({ on, url, hint }) => {
    const left = make('div');
    if (!on) {
      left.append(
        make('p', {}, 'Öffne Kartei auf dem Handy, solange es auf diesem PC läuft. Beide müssen im selben WLAN sein.'),
        make('p', {}, 'Fragt Windows danach, ob Kartei Verbindungen annehmen darf, wähle „Zulassen“.'),
      );
      if (hint) left.append(make('p', { class: 'hint' }, hint));
      return make('div', { class: 'phone' }, left);
    }
    if (!url) {
      left.append(
        make('p', {}, 'Dieser PC ist gerade in keinem WLAN oder Heimnetz. Sobald er es ist, steht hier der Code.'),
      );
      return make('div', { class: 'phone' }, left);
    }
    left.append(
      make(
        'ol',
        {},
        make('li', {}, 'Verbinde das Handy mit demselben WLAN wie diesen PC.'),
        make('li', {}, 'Richte die Kamera auf den Code und öffne den Link.'),
        make('li', {}, 'Melde dich mit deinem Konto an.'),
      ),
      make('p', { class: 'address' }, url.replace(/^http:\/\/|\/$/g, '')),
      make('p', {}, 'Die Adresse kann sich ändern. Öffnet das Handy Kartei nicht mehr, scanne den Code hier neu.'),
    );
    return make('div', { class: 'phone' }, left, code(url));
  };

  const draw = (card) => {
    // A new drawing must not take the focus away from who uses the keyboard.
    const focused = document.activeElement?.getAttribute('data-action');
    const isSame = main.querySelector('h1')?.textContent === card.title;
    const lines = main.querySelectorAll('.line');
    // A card with a remark changes as a whole.
    if (isSame && card.rows && card.hint === undefined && lines.length === card.rows.length) {
      // Only what has changed, so the ink runs on instead of starting anew.
      card.rows.forEach((row, index) => {
        const next = line(row);
        const ink = lines[index].querySelector('.ink');
        const nextInk = next.querySelector('.ink');
        if (ink && nextInk) {
          ink.style.width = nextInk.style.width;
          nextInk.replaceWith(ink);
        }
        lines[index].replaceWith(next);
      });
    } else {
      main.replaceChildren(
        make('h1', {}, card.title),
        card.rows ? make('div', { class: 'lines' }, ...card.rows.map(line)) : '',
        card.hint ? make('p', { class: card.isWrong ? 'hint wrong' : 'hint' }, card.hint) : '',
        card.text ? make('p', { class: 'text' }, card.text) : '',
        card.phone ? phone(card.phone) : '',
      );
    }

    const { note, check, back, buttons = [] } = card;
    footer.replaceChildren(
      back ? make('button', { type: 'button', class: 'back', 'data-action': back }, 'Zurück') : '',
      note ? make('p', {}, note) : '',
      check
        ? make(
            'label',
            {},
            make('input', { type: 'checkbox', checked: check.on, 'data-action': check.action }),
            check.text,
          )
        : '',
      make(
        'div',
        { class: 'buttons' },
        ...buttons.map(({ text, action, primary }) =>
          make('button', { type: 'button', class: primary ? 'primary' : undefined, 'data-action': action }, text),
        ),
      ),
    );
    const again = focused && document.querySelector(`[data-action="${focused}"]`);
    if (again) again.focus();
    else footer.querySelector('.primary')?.focus({ focusVisible: false });
  };

  document.addEventListener('click', (event) => {
    const action = event.target.closest('[data-action]')?.getAttribute('data-action');
    if (action) host.postMessage(action);
  });
  host.addEventListener('message', (event) => draw(event.data));
})();
