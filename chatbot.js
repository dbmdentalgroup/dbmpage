/* DBM Assistant: the chat button at the lower right of the website.
   It answers from the clinic's own website text (branches, hours, services, dentists), so changes saved on the
   Admin page show up here too. It runs on the visitor's device: nothing typed in the chat is sent or saved.

   To add it to a page, put this line just before the closing body tag:
     <script src="chatbot.js" defer></script>

   Colours can be changed from the page's own CSS, for example:
     dbm-chat{--dc-bg:#fff;--dc-ink:#111;--dc-accent:#0a5}   (all names are in the CSS below)
   A page with its own chat button can hide the round one with dbm-chat{--dc-fab:none} and call
   document.querySelector('dbm-chat').open()                                                                    */
(() => {
  'use strict';
  if (customElements.get('dbm-chat')) return;

  /* ---------- Answers from the clinic ----------
     These are not on the website, so they are kept here. Change the text between the quotes when something changes.
     If an answer is left empty (''), the chat says it is not sure and gives the branch numbers instead. */
  const CLINIC = {
    hmo: 'We do not accept HMOs at the moment. You can pay by cash, card, bank transfer or QR Ph.',
    payment: 'You can pay by cash, card, bank transfer or QR Ph. QR Ph works with GCash, Maya and most bank apps.',
    deposit: 'You do not need to pay to book online. A payment is only asked for if you missed an earlier appointment.',
    philhealth: 'We do not accept PhilHealth yet. Our application is still being processed.',
    parking: 'Our Bacolod and Murcia branches have parking. San Carlos has only a few parking spaces.'
  };

  /* ---------- The clinic's website text ---------- */
  function site() {
    try { const s = JSON.parse(localStorage.getItem('dbm_site_content') || 'null'); if (s && s.content && s.content.branches) return s.content; } catch (e) {}
    try { return JSON.parse(document.getElementById('default-content').textContent) || {}; } catch (e) { return {}; }
  }
  const shown = a => (a || []).filter(x => x && x.show !== false);
  const plain = s => String(s || '').replace(/\*\*(.+?)\*\*/g, '$1').trim();
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  /* ---------- Days and hours (Philippine time) ---------- */
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DAY_WORDS = [/\b(sundays?|linggo|domingo)\b/, /\b(mondays?|lunes)\b/, /\b(tuesdays?|martes)\b/, /\b(wednesdays?|miyerkules|myerkules|miercoles)\b/, /\b(thursdays?|huwebes|webes|hwebes)\b/, /\b(fridays?|biyernes|byernes)\b/, /\b(saturdays?|sabado)\b/];
  const manila = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Manila' }));
  // "Sunday to Friday", "Sunday, Monday and Friday" -> [0,1,...]; null when the text cannot be read
  function openDays(text) {
    const t = norm(text), set = new Set();
    if (/\b(daily|every ?day)\b/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
    const words = t.split(' ').map(w => DAYS.findIndex(d => w.length >= 3 && d.toLowerCase().startsWith(w.replace(/s$/, ''))));
    const raw = t.split(' ');
    words.forEach((d, i) => {
      if (d < 0) return;
      set.add(d);
      if (/^(to|through|thru|until)$/.test(raw[i + 1] || '') && words[i + 2] >= 0) for (let k = d; k !== words[i + 2]; k = (k + 1) % 7) set.add(k);
    });
    if (/[a-z]\s*[-–]\s*[a-z]/i.test(text) && set.size === 2) { const [a, b] = [...set]; for (let k = a; k !== b; k = (k + 1) % 7) set.add(k); }
    return set.size ? [...set] : null;
  }
  // "10:00 AM to 5:00 PM" -> [600, 1020]
  function openHours(text) {
    const m = [...String(text || '').matchAll(/(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m/gi)];
    if (m.length !== 2) return null;
    return m.map(x => (Number(x[1]) % 12 + (/p/i.test(x[3]) ? 12 : 0)) * 60 + Number(x[2] || 0));
  }

  /* ---------- Reading the question ----------
     Patients write in English, Tagalog, Hiligaynon and Cebuano, often mixed. */
  const RX = {
    grave: /\b(cant|cannot|hard to|difficulty|trouble|hirap\w*|nahihirapan\w*|budlay|lisod)\b.*\b(breath\w*|swallow\w*|huminga|lumunok|ginhawa|tulon|open my mouth)\b|\b(wont|not|doesnt|cant|ayaw|di|hindi|indi)\b.*\b(stop\w*|tumigil|huminto|untat)\b.*\b(bleed\w*|dugo)\b|\b(bleed\w*|dugo\w*|nagdudugo)\b.*\b(wont|not|doesnt|cant|ayaw|di|hindi|indi)\b.*\b(stop\w*|tumigil|huminto|untat)\b|\b(jaw|panga)\b.*\b(broken|broke|fracture\w*|bali)\b|\b(unconscious|passed out|accident|aksidente|disgrasya)\b/,
    pain: /\b(pain\w*|hurts?|hurting|ache\w*|aching|toothache|sore|masakit|sakit|sumasakit|masakitan|nagasakit|gasakit|kirot|makirot|makulba|swell\w*|swollen|namamaga|maga|pamamaga|naghubag|gahubag|hubag|nana|pus|abscess|infect\w*|impeksyon|bleed\w*|nagdudugo|dumudugo|nagadugo|gadugo|dugo|broken|broke|chipped|cracked|knocked|nabasag|basag|nabali|natanggal|natangtang|fever|lagnat|numb|emergency|urgent)\b/,
    will: /\b(does|do|will|is it|is|are|would|can)\b.*\b(hurt|painful|pain|sore)\b|\b(masakit|sakit|makirot)\s+(ba|bala|man|po ba)\b/,
    medicine: /\b(medicines?|meds?|medication\w*|drugs?|antibiotics?|amoxicillin|amox\w*|mefenamic|paracetamol|ibuprofen|painkillers?|pain ?relievers?|dose|dosage|gamot|iinumin|inumin|bulong|tambal|imnon|pregnan\w*|buntis|busong|mabdos|breast ?feed\w*|diabet\w*|allerg\w*|high ?blood|heart condition|after ?care|diagnos\w*|do i need(?! (to (pay|book|call|bring|reserve)|an? (appointment|deposit|booking)))|should i(?! (pay|book|call|bring))|normal ba|is it normal|kailangan ko ba)\b/,
    hours: /\b(hours?|open\w*|opening|close[sd]?|closing|schedules?|sched|oras|what time|anong oras|ano oras|unsang oras|abre|abri|nagaabre|bukas|sarado|sirado|holidays?|christmas|pasko|new year)\b/,
    where: /\b(where|location\w*|located|address|directions?|map|landmark|near|find you|saan|nasaan|asan|diin|asa|lugar|branch|branches|sangay)\b/,
    price: /\b(price\w*|cost\w*|how much|rates?|fees?|quote|quotation|estimate|expensive|cheap\w*|magkano|mag kano|hm|tagpila|pila|presyo|bayad|installments?|hulugan|downpayment|down payment|dp|discounts?|promos?)\b/,
    book: /\b(book\w*|appointments?|appt|reserve|reservation|slots?|available|schedule (a|an|my|me)|set (a|an) (visit|schedule)|magpa ?(book|sched\w*|schedule|appoint\w*)|pa ?(book|sched\w*|schedule|appoint\w*)|magpaschedule|walk ?ins?)\b/,
    change: /\b(cancel\w*|resched\w*|re schedule|move my|change my|my booking|my appointment|check my|ipalipat|ilipat|i ?cancel)\b/,
    walkin: /\bwalk ?ins?\b/,
    hmo: /\b(hmos?|maxicare|medicard|intellicare|insurance|philcare|cocolife|valucare|avega|health card)\b/,
    payment: /\b(gcash|maya|paymaya|credit cards?|debit|cards?|cash|qr ph|payment methods?|mode of payment|how (do|can) i pay|paano (mag|ma)?bayad|bank( transfer)?|bpi|bdo)\b/,
    deposit: /\b(deposits?|booking fee|reservation fee|no ?shows?|(pay|payment|bayad|magbayad)\b.*\b(book|booking|online|reserve|advance)|(book|booking|reserve)\b.*\b(pay|payment|free|bayad|fee)|(free|libre)\b.*\b(book|booking))\b/,
    parking: /\b(park\w*|wheelchair|elevator|pwd)\b/,
    human: /\b(human|real person|person|staff|agent|receptionist|someone|talk to|speak to|speak with|contact\w*|phone|number|numero|call|tawag\w*|text|email|e mail|messenger|facebook|fb|message|tao|kausap\w*|complain\w*|complaint|reklamo|refunds?|feedback)\b/,
    team: /\b(dentists?|doctors?|doctora?|doktor\w*|dra?|team|specialists?|orthodontists?|staff members|who will|sino|sin o|kinsa)\b/,
    services: /\b(services?|treatments?|procedures?|offer\w*|what do you do|serbisyo|ano ang ginagawa)\b/,
    news: /\b(news|announcements?|events?|updates?|balita)\b/,
    privacy: /\b(privacy|personal data|my data|data privacy)\b/,
    bot: /\b(are you (a )?(bot|robot|ai|human|real)|robot|chatbot|who are you|sino ka)\b/,
    thanks: /\b(thanks?|thank you|thank u|ty|tnx|salamat|daghang salamat|madamo gid nga salamat)\b/,
    hello: /^(hi+|hello+|hey+|good (morning|afternoon|evening|day)|magandang \w+|maayong \w+|kumusta|kamusta|musta)\b/,
    now: /\b(now|right now|today|tonight|ngayon|subong|karon|karun)\b/,
    // "bukas" is both "open" and "tomorrow": it means tomorrow only beside another word for open
    tomorrow: /\b(tomorrow|tmrw|tom|buwas|ugma)\b|\b(open|abre|bukas)\b.*\bbukas\b/
  };
  // Everyday words for each treatment, matched to the names on the Services page
  const TREAT = [
    [/\b(wisdom|bagang na nakabaon|impacted)\b/, /wisdom/i],
    [/\b(clean\w*|prophylaxis|linis|palinis|magpalinis|limpyo|palimpyo|tartar|scaling|plaque)\b/, /prophylaxis|clean/i],
    [/\b(fill|filling\w*|pasta|papasta|magpapasta|cavity|cavities|decay|sira|restoration|butas|buslot)\b/, /restoration|filling/i],
    [/\b(extract\w*|bunot|pabunot|magpabunot|ibot|paibot|gabot|pagabot|remove (a|my) tooth|tooth removal|pull\w*)\b/, /extraction/i],
    [/\b(root canal|rct|endodontic\w*)\b/, /root canal/i],
    [/\b(braces?|brace|orthodontic\w*|ortho|retainers?|invisalign|aligners?|crooked|sungki|align)\b/, /orthodontic|braces/i],
    [/\b(dentures?|pustiso|postiso|false teeth)\b/, /denture/i],
    [/\b(crowns?|bridges?|jacket|fixed denture|zirconia|emax|porcelain)\b/, /crown|bridge/i],
    [/\b(whiten\w*|bleach\w*|papaputi|pampaputi|pagpaputi)\b/, /whiten/i],
    [/\b(kids?|child\w*|children\w*|pediatric|pedia|baby|anak|bata|toddler)\b/, /pediatric|child/i],
    [/\b(fluoride|sealants?)\b/, /fluoride|sealant/i],
    [/\b(consult\w*|check ?ups?|checkup|pacheck\w*|magpacheck\w*|exam\w*|x ?rays?)\b/, /consult|check/i]
  ];

  const go = (text, href) => ({ text, href });
  const say = (text, ask) => ({ text, ask: ask || text });
  const tel = b => go('Call ' + b.name, 'tel:' + String(b.phone).replace(/[^\d+]/g, ''));
  const BOOK = go('Book an appointment', '#booking'), QUOTE = go('Request a quote', '#quote'), WRITE = go('Send us a message', '#message');
  const START = [say('Clinic hours', 'What are your clinic hours?'), say('Branches', 'Where are your branches?'), say('Services', 'What services do you offer?'), say('Prices', 'How much are your treatments?'), say('Book a visit', 'How do I book a visit?'), say('Talk to staff', 'How can I contact the clinic?')];

  let lastBranch = '';   // so "what about Murcia?" and "is it open on Sunday?" follow on from each other
  let lastTopic = '';

  function reply(question) {
    const C = site(), q = norm(question), has = k => RX[k].test(q);
    const branches = shown(C.branches), named = branches.filter(b => (' ' + q + ' ').includes(' ' + norm(b.name) + ' '));
    const calls = (named.length ? named : branches).filter(b => b.phone).map(tel);
    // For a question the website cannot answer: call (the website's own list of branches, when it has one) or write
    const staff = (named.length || !document.getElementById('calls') ? calls : [{ text: 'Call a branch', call: true }]).concat(WRITE).map(x => ({ ...x, main: true }));
    const topic = t => { lastTopic = t; };
    const service = (() => {
      const items = shown((C.services || {}).items);
      const direct = items.find(s => q.includes(norm(s.name)));
      if (direct) return direct;
      for (const [ask, name] of TREAT) if (ask.test(q)) { const s = items.find(x => name.test(x.name)); if (s) return s; }
      return null;
    })();
    if (named.length === 1) lastBranch = named[0].name;

    // 1. Anything urgent or about a patient's health goes to a person, before any other answer
    if (has('grave')) {
      topic('');
      return { lines: ['This may be an emergency. Please go to the nearest hospital emergency room now.', 'Pumunta po agad sa pinakamalapit na ospital.', 'You can also call our branches during clinic hours.'], urgent: true, links: calls };
    }
    if (has('will') && service) {
      topic('service');
      return { lines: [service.name + ': ' + plain(service.details || service.summary), 'What you may feel depends on your tooth, so please ask the dentist about comfort before the treatment starts.'], links: [BOOK].concat(calls) };
    }
    if (has('pain')) {
      topic('');
      return { lines: ['I’m sorry you’re dealing with that. Please call the branch nearest you so a dentist can look at it soon.', 'Tumawag po agad sa pinakamalapit na branch.', 'If you have trouble breathing or swallowing, bleeding that does not stop, or swelling that is spreading or comes with fever, go to the nearest hospital now.', 'If the branch is closed and it can’t wait, please go to a hospital. I can’t give medical advice or suggest medicine in this chat.'], urgent: true, links: calls.concat(BOOK) };
    }
    if (has('medicine')) {
      topic('');
      return { lines: ['That is a question for a dentist, who can check your mouth and your medical history. I can’t give medical advice or suggest medicine in this chat.', 'Please call the clinic, or book a consultation.'], links: calls.concat(BOOK) };
    }

    // 2. A person, or something the website has no answer for
    const unknown = (key, what) => { topic(''); return CLINIC[key] ? { lines: [CLINIC[key]], links: calls } : { lines: ['I don’t have the details on ' + what + ' yet. Please call a branch or send us a message so you get the right answer.'], links: staff }; };
    if (/\bphilhealth\b/.test(q)) return unknown('philhealth', 'PhilHealth');
    if (has('hmo')) return unknown('hmo', 'HMOs and insurance');
    if (has('bot')) return { lines: ['I’m the automated assistant of DBM Dental. I answer from the information on this website. For anything else, our staff will be glad to help.'], links: calls.concat(WRITE) };
    if (has('change')) {
      topic('');
      return { lines: ['Open the Booking page and tap My booking to check or cancel your booking.', 'If you can’t find it there, or you want a different time, please call your branch.'], links: [go('Open Booking', '#booking')].concat(calls) };
    }
    if (has('parking') && !has('where')) return unknown('parking', 'parking and access');

    // 3. Payments and prices
    if (has('deposit')) { const a = unknown('deposit', 'booking payments'); a.links = [BOOK].concat(a.links); return a; }
    if (has('price')) {
      topic('price');
      const quote = C.quote || {}, on = quote.on !== false && (quote.groups || []).length;
      const group = (quote.groups || []).find(g => g.terms && service && TREAT.some(([ask, n]) => ask.test(q) && n.test(service.name) && ask.test(norm(g.name))));
      return on
        ? { lines: ['The cost depends on the treatment and your teeth. Choose what you need under Request a Quote and we’ll send you a quotation by email, or you can download it as a PDF.'].concat(group ? [group.name + ': ' + plain(group.terms)] : [], plain(quote.note) || [], has('payment') && CLINIC.payment || []), links: [QUOTE].concat(calls) }
        : { lines: ['The cost depends on the treatment and your teeth. Please ask the branch nearest you for an estimate.'], links: calls.concat(WRITE) };
    }
    if (has('payment')) return unknown('payment', 'payment methods');

    // 4. Booking
    if (has('walkin')) { topic(''); return { lines: ['You may visit any branch during clinic hours. Booking ahead is the surest way to get the time you want.'], links: [BOOK].concat(calls) }; }
    if (has('book')) {
      topic('');
      return { lines: ['You can book online at any of our branches. Choose your branch, the treatment and a free time, then follow the steps on the page.'], links: [BOOK].concat(calls) };
    }

    // 5. Hours and places
    const dayAsked = DAY_WORDS.findIndex(r => r.test(q)), now = manila();
    const day = has('tomorrow') ? (now.getDay() + 1) % 7 : dayAsked >= 0 ? dayAsked : has('now') ? now.getDay() : -1;
    const followsHours = lastTopic === 'hours' && named.length && !has('where') && !has('human');
    if ((has('hours') || day >= 0 || followsHours) && branches.length) {
      topic('hours');
      const isNow = has('now') && day === now.getDay(), mins = now.getHours() * 60 + now.getMinutes();
      const which = named.length ? named : day >= 0 && lastBranch && /\b(it|there|doon|didto|that branch)\b/.test(q) ? branches.filter(b => b.name === lastBranch) : branches;
      const lines = which.map(b => {
        const extra = (window.DBM_PRIOR || {})[b.name] || [];   // days only for patients who booked ahead
        const usual = ([b.days, b.hours].filter(Boolean).join(', ') || 'please call for the hours') + (extra.length ? '. Also ' + extra.join(' and ') + ' with a prior booking' : ''), d = openDays(b.days), h = openHours(b.hours);
        if (day < 0 || !d) return { b: b.name, t: usual };
        if (!d.includes(day) && extra.includes(DAYS[day])) return { b: b.name, t: 'Open on ' + DAYS[day] + ' only with a prior booking' + (b.hours ? ', ' + b.hours : '') };
        if (!d.includes(day)) return { b: b.name, t: 'Closed on ' + DAYS[day] + '. Open ' + usual };
        if (isNow && h) return { b: b.name, t: mins < h[0] ? 'Opens later today. Hours: ' + b.hours : mins < h[1] ? 'Open now. Hours: ' + b.hours : 'Closed for today. Open ' + usual };
        return { b: b.name, t: 'Open on ' + DAYS[day] + (b.hours ? ', ' + b.hours : '') };
      });
      const holiday = /\b(holidays?|christmas|pasko|new year)\b/.test(q);
      return { lines: [holiday ? 'I don’t have our holiday hours, so please call the branch to check. These are our usual hours:' : day >= 0 ? (isNow ? 'Here are our usual hours for today:' : 'Here are our usual hours for ' + DAYS[day] + ':') : 'Here are our usual clinic hours:'], list: lines, after: holiday ? '' : 'Hours can change on holidays, so please call before you travel.', links: (named.length ? named : which).filter(b => b.phone).map(tel).concat(BOOK) };
    }
    if (has('human')) {
      topic('');
      const fb = (named.length === 1 ? named : []).filter(b => /^https:\/\//.test(b.facebook || '')).map(b => go(b.name + ' on Facebook', b.facebook));
      return { lines: ['You can call or text the branch nearest you, or send us a message and we’ll reply by email.'], list: (named.length ? named : branches).filter(b => b.phone).map(b => ({ b: b.name, t: b.phone })), links: calls.concat(fb, WRITE) };
    }
    if (has('team')) {
      topic('');
      const people = shown((C.team || {}).people).filter(p => /dentist|specialist/i.test((p.group || '') + ' ' + (p.role || '')));
      return { lines: [people.length ? 'Meet our dentists:' : 'You can meet our dentists on the Team page.'], list: people.map(p => ({ b: p.name, t: p.role })), after: 'Schedules differ by branch. Please call to ask who is in on the day you want.', links: [go('See the team', '#team')].concat(calls) };
    }
    const person = shown((C.team || {}).people).find(p => { const w = norm(p.name).split(' ').filter(x => x.length > 3); return w.some(x => q.split(' ').includes(x)); });
    if (person) return { lines: [person.name + ', ' + person.role + '.', 'Please call the branch to ask about schedules.'], links: [go('See the team', '#team')].concat(calls) };
    if ((has('where') || (named.length && !service)) && branches.length) {
      topic('where');
      const which = named.length ? named : branches;
      return { lines: [which.length === 1 ? 'Here is our ' + which[0].name + ' branch:' : 'We have ' + which.length + ' branches:'], after: has('parking') ? CLINIC.parking || 'For parking, please call the branch.' : '', list: which.map(b => ({ b: b.name, t: [b.address, which.length === 1 ? [b.days, b.hours].filter(Boolean).join(', ') : ''].filter(Boolean).join('. ') })), links: which.filter(b => /^https:\/\//.test(b.map || '')).map(b => go('Map: ' + b.name, b.map)).concat(which.length === 1 ? which.filter(b => b.phone).map(tel) : []) };
    }

    // 6. Treatments
    if (service) {
      topic('service');
      return { lines: [service.name + ': ' + plain(service.summary), plain(service.details)].filter(Boolean), links: [BOOK, QUOTE, go('All services', '#services')] };
    }
    // Treatments that appear only in the price list, such as veneers and implants
    const listed = (() => {
      const skip = /^(ordinary|complete|one|both|side|front|back|tooth|teeth|light|heavy|moderate|direct|indirect|upper|lower|dental|with|treatment)$/;
      for (const g of ((C.quote || {}).on !== false && (C.quote || {}).groups) || []) for (const it of g.items || []) if (norm(it.name).split(' ').some(w => w.length > 4 && !skip.test(w) && q.split(' ').some(x => x === w || x === w + 's'))) return { g, it };
      return null;
    })();
    if (listed) { topic('service'); return { lines: ['Yes, ' + listed.it.name + ' is on our treatment list, under ' + listed.g.name + '.', 'A dentist needs to examine you first to see if it is right for you.'], links: [QUOTE, BOOK].concat(calls) }; }
    if (has('services')) {
      topic('service');
      const items = shown((C.services || {}).items);
      return { lines: ['We offer these services. Tap one to learn more:'], links: [go('All services', '#services')], chips: items.map(s => say(s.name, s.name)) };
    }

    // 7. Small talk and the rest
    if (has('news')) { const p = shown((C.news || {}).posts).filter(x => x.title).slice(0, 3); return { lines: [p.length ? 'You can read our latest news on this page.' : 'News from the DBM Family will appear on this page.'], links: [go('News and Developments', '#news')] }; }
    if (has('privacy')) return { lines: ['This chat runs on your device. What you type here is not sent to the clinic or saved.', 'Our Privacy Notice explains how we handle bookings, quotations and messages.'], links: [go('Privacy Notice', 'privacy.html')] };
    if (has('thanks')) return { lines: ['You’re welcome! Is there anything else you’d like to know?'], chips: START };
    if (has('hello')) return { lines: ['Hello! How can I help you today?'], chips: START };
    topic('');
    return { lines: ['I’m not sure about that one. You can call a branch or send us a message, and our staff will help you.', 'Pwede po kayong tumawag o mag-message sa clinic.'], links: staff, chips: START.slice(0, 5) };
  }

  /* ---------- The chat window ---------- */
  const CSS = `
:host{all:initial;
  --_bg:var(--dc-bg,#0e0e10);--_top:var(--dc-top,#161618);--_ink:var(--dc-ink,#f4f4f5);--_soft:var(--dc-soft,#b9b9be);--_line:var(--dc-line,rgba(255,255,255,.12));
  --_accent:var(--dc-accent,#ffffff);--_on:var(--dc-on-accent,#0a0a0a);--_bubble:var(--dc-bubble,#1c1c1f);--_alert:var(--dc-alert,#f0b35a);
  --_font:var(--dc-font,Poppins,system-ui,-apple-system,"Segoe UI",sans-serif);--_z:var(--dc-z,70)}
*{box-sizing:border-box;min-width:0}[hidden]{display:none!important}
button,input,a{font:inherit;color:inherit}
:is(button,a,input):focus-visible{outline:2px solid var(--_ink);outline-offset:2px}
.fab{position:fixed;right:calc(20px + env(safe-area-inset-right));bottom:calc(20px + var(--lift,0px) + env(safe-area-inset-bottom));z-index:var(--_z);display:var(--dc-fab,flex);align-items:center;justify-content:center;gap:var(--dc-fab-gap,10px);width:var(--dc-fab-w,auto);height:54px;padding:var(--dc-fab-pad,0 22px 0 18px);border:1px solid var(--dc-fab-line,var(--_accent));border-radius:999px;background:var(--dc-fab-bg,var(--_accent));color:var(--dc-fab-ink,var(--_on));font:500 15px/1 var(--_font);cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.45);transition:transform .2s,bottom .25s}
.fab span{max-width:var(--dc-fab-label,none);overflow:hidden;white-space:nowrap}
.fab:hover{transform:translateY(-2px)}
.box{position:fixed;right:calc(20px + env(safe-area-inset-right));bottom:calc(20px + env(safe-area-inset-bottom));z-index:var(--_z);width:384px;height:min(620px,calc(100dvh - 116px));display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--_line);border-radius:18px;background:var(--_bg);color:var(--_ink);font:400 15px/1.55 var(--_font);box-shadow:0 24px 70px rgba(0,0,0,.6);animation:up .22s ease-out}
@keyframes up{from{opacity:0;transform:translateY(12px)}}
header{display:flex;align-items:center;gap:12px;padding:14px 10px 14px 18px;background:var(--_top);border-bottom:1px solid var(--_line)}
header div{flex:1}h2{margin:0;font:600 16px/1.3 var(--_font)}header p{margin:1px 0 0;font-size:13px;line-height:1.4;color:var(--_soft)}
.x{width:44px;height:44px;display:grid;place-items:center;border:0;border-radius:10px;background:none;cursor:pointer}.x:hover{background:var(--_line)}
.log{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:18px 16px;display:flex;flex-direction:column;gap:14px;scrollbar-width:thin;scrollbar-color:var(--_line) transparent}
.m{max-width:92%;align-self:flex-start;overflow-wrap:anywhere}
.m .t{padding:11px 14px;border-radius:14px 14px 14px 4px;background:var(--_bubble)}
.m.me{max-width:82%;align-self:flex-end}.m.me .t{background:var(--_accent);color:var(--_on);border-radius:14px 14px 4px 14px}
.m.urgent .t{box-shadow:inset 0 0 0 1px var(--_alert)}
.t p{margin:0}.t p+p,.t dl,.t dl+p{margin:8px 0 0}
dl>div+div{margin-top:8px}dt{font-weight:600}dd{margin:0;color:var(--_soft);font-size:14px;line-height:1.5}
.acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.acts :is(a,button){display:inline-flex;align-items:center;min-height:44px;padding:8px 14px;border:1px solid var(--_line);border-radius:999px;background:none;font-size:14px;line-height:1.3;text-align:left;text-decoration:none;cursor:pointer;transition:background .15s}
.acts a{border-color:var(--_soft)}.acts :is(a,button):hover{background:var(--_line)}
.acts .main{border-color:var(--_accent);background:var(--_accent);color:var(--_on);font-weight:500}.acts .main:hover{background:var(--_accent);opacity:.9}
form{display:flex;gap:8px;padding:12px 12px 6px;border-top:1px solid var(--_line)}
input{flex:1;height:46px;padding:0 14px;border:1px solid var(--_line);border-radius:12px;background:var(--_bubble);font-size:16px}
input::placeholder{color:var(--_soft);opacity:1}
.send{width:46px;height:46px;flex:none;display:grid;place-items:center;border:0;border-radius:12px;background:var(--_accent);color:var(--_on);cursor:pointer}
.note{margin:0;padding:0 14px 12px;font-size:12px;line-height:1.45;color:var(--_soft)}
@media(max-width:560px){
  .fab{width:54px;padding:0;justify-content:center;right:calc(16px + env(safe-area-inset-right));bottom:calc(16px + var(--lift,0px) + env(safe-area-inset-bottom))}.fab span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .box{left:0;right:0;top:var(--vt,0px);bottom:auto;width:auto;height:var(--vh,100dvh);border:0;border-radius:0;padding-bottom:env(safe-area-inset-bottom)}}
@media(prefers-reduced-motion:reduce){.box{animation:none}.fab{transition:none}}
@media print{.fab,.box{display:none}}`;
  const icon = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const HTML = `<style>${CSS}</style>
<button class="fab" type="button" title="Ask DBM Dental" aria-haspopup="dialog" aria-expanded="false">${icon('M20 11.5a7.5 7.5 0 0 1-11 6.6L4 19.5l1.4-4.6A7.5 7.5 0 1 1 20 11.5z')}<span>Ask DBM Dental</span></button>
<section class="box" role="dialog" aria-labelledby="h" hidden>
  <header><div><h2 id="h">DBM Assistant</h2><p>Automated answers from our clinic</p></div><button class="x" type="button" aria-label="Close chat">${icon('M6 6l12 12M18 6L6 18')}</button></header>
  <div class="log" role="log" aria-live="polite" tabindex="-1"></div>
  <form><input type="text" maxlength="300" autocomplete="off" enterkeyhint="send" aria-label="Your question" placeholder="Type your question"><button class="send" type="submit" aria-label="Send">${icon('M5 12h14M13 6l6 6-6 6')}</button></form>
  <p class="note">Not for emergencies or medical advice. What you type here is not saved or sent.</p>
</section>`;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  customElements.define('dbm-chat', class extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      const r = this.attachShadow({ mode: 'open' }); r.innerHTML = HTML;
      const $ = s => r.querySelector(s);
      this.fab = $('.fab'); this.box = $('.box'); this.log = $('.log'); this.input = $('input');
      this.fab.addEventListener('click', () => this.open(this.fab));
      $('.x').addEventListener('click', () => this.close());
      this.box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); } });
      $('form').addEventListener('submit', e => { e.preventDefault(); const t = this.input.value.trim(); if (!t) return; this.input.value = ''; this.ask(t); });
      this.log.addEventListener('click', e => {
        const b = e.target.closest('button[data-ask]'); if (b) return this.ask(b.dataset.ask, b.textContent);
        if (e.target.closest('button[data-call]')) return document.getElementById('calls').showModal();
        const a = e.target.closest('a[href^="#"]'); if (a && (this.small() || a.hash === '#message')) this.close();   // the chat would cover the page or the form it opens
      });
      const place = () => this.place();
      addEventListener('hashchange', () => setTimeout(place, 0)); addEventListener('resize', place);
      const pill = document.getElementById('qPill'); if (pill) new MutationObserver(place).observe(pill, { attributes: true, attributeFilter: ['hidden'] });
      if (window.visualViewport) ['resize', 'scroll'].forEach(k => visualViewport.addEventListener(k, () => this.fit()));
      place();
    }
    small() { return matchMedia('(max-width:560px)').matches; }
    // The booking steps and the quotation bar have their own buttons at the bottom of the screen: sit above them
    place() {
      const pill = document.getElementById('qPill'), busy = location.hash === '#booking' || (this.small() && pill && !pill.hidden);
      this.style.setProperty('--lift', busy ? '76px' : '0px');
    }
    // Keep the typing box above the phone's keyboard
    fit() {
      if (this.box.hidden || !this.small()) return;
      this.box.style.setProperty('--vh', visualViewport.height + 'px'); this.box.style.setProperty('--vt', visualViewport.offsetTop + 'px');
      this.log.scrollTop = this.log.scrollHeight;
    }
    // from: the button that opened the chat, which gets the focus back when it closes (the website's phone bar has its own Chat button)
    open(from) {
      this.from = from || this.fab;
      this.box.hidden = false; this.fab.hidden = true; this.fab.setAttribute('aria-expanded', 'true');
      if (!this.log.childElementCount) this.add({ lines: ['Hello! Welcome to DBM Dental. Ask me about our branches, hours, services, prices or booking.', 'You can type in English, Tagalog or Hiligaynon. I reply mostly in English.'], chips: START });
      this.style.setProperty('--lift', '0px');
      if (this.small()) { document.documentElement.style.overflow = 'hidden'; this.log.focus({ preventScroll: true }); } else this.input.focus({ preventScroll: true });
      if (window.visualViewport) this.fit();
    }
    close() {
      this.box.hidden = true; this.fab.hidden = false; this.fab.setAttribute('aria-expanded', 'false');
      document.documentElement.style.overflow = ''; this.place(); (this.from || this.fab).focus({ preventScroll: true });
    }
    ask(text, label) {
      this.add({ lines: [label || text], me: true });
      let a; try { a = reply(text); } catch (e) { a = { lines: ['Sorry, I could not answer that. Please send us a message and we’ll reply by email.'], links: [WRITE] }; }
      this.add(a);
    }
    add(a) {
      const m = el('div', 'm' + (a.me ? ' me' : '') + (a.urgent ? ' urgent' : '')), t = m.appendChild(el('div', 't'));
      a.lines.forEach(x => t.append(el('p', '', x)));
      if ((a.list || []).length) { const dl = t.appendChild(el('dl')); a.list.forEach(x => { const d = dl.appendChild(el('div')); d.append(el('dt', '', x.b), el('dd', '', x.t)); }); }
      if (a.after) t.append(el('p', '', a.after));
      if ((a.links || []).length || (a.chips || []).length) {
        const box = m.appendChild(el('div', 'acts'));
        (a.links || []).forEach(x => {
          if (x.call) { const b = box.appendChild(el('button', 'main', x.text)); b.type = 'button'; b.dataset.call = ''; return; }
          const l = box.appendChild(el('a', x.main ? 'main' : '', x.text)); l.href = x.href; if (/^https:/.test(x.href)) { l.target = '_blank'; l.rel = 'noopener'; } });
        (a.chips || []).forEach(x => { const b = box.appendChild(el('button', '', x.text)); b.type = 'button'; b.dataset.ask = x.ask; });
      }
      this.log.append(m);
      // Show a long answer from its first line, with the question above it
      if (a.me) this.log.scrollTop = this.log.scrollHeight;
      else { const q = m.previousElementSibling; this.log.scrollTop = q ? q.offsetTop - this.log.offsetTop - 12 : 0; }
    }
    reply(q) { return reply(q); }   // used by the tests
  });
  document.body.append(document.createElement('dbm-chat'));
})();
