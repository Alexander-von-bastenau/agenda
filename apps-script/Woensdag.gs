/**
 * Bijtje · woensdag-herinnering
 *
 * Elke woensdag kijkt dit script in de agenda van Deborah welke dagdelen van het komende weekend
 * (vrijdag tot en met maandag) nog leeg staan: 's morgens, 's middags, 's avonds en 's nachts.
 * Het stuurt één vriendelijke mail naar de mensen die de agenda invullen, met wat er nog ontbreekt.
 *
 * Installeren (één keer):
 *  1. Zet dit bestand in hetzelfde Apps Script-project als de stembrug (of een nieuw project).
 *  2. Projectinstellingen › "appsscript.json tonen" aanvinken, en voeg bij "oauthScopes" toe:
 *       "https://www.googleapis.com/auth/datastore",
 *       "https://www.googleapis.com/auth/script.external_request",
 *       "https://www.googleapis.com/auth/script.send_mail",
 *       "https://www.googleapis.com/auth/script.scriptapp"
 *  3. Vul hieronder AAN in (wie de mail krijgt).
 *  4. Voer één keer `installeer` uit en geef toestemming. Daarna loopt het elke woensdag vanzelf.
 *  5. `testNu` stuurt meteen een proefmail naar jezelf alleen.
 *
 * Het script leest met jouw eigen Google-account (eigenaar van het Firebase-project "agenda-deborah").
 * Het schrijft niets in de agenda.
 */
const PROJECT = 'agenda-deborah';
const AAN = ['jeffadriaens@gmail.com', 'miekeadriaens@hotmail.com'];
const APP = 'https://alexander-von-bastenau.github.io/agenda/';
const UUR = 10; // rond 10 uur 's morgens

function installeer() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'woensdag').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('woensdag').timeBased().onWeekDay(ScriptApp.WeekDay.WEDNESDAY).atHour(UUR).inTimezone('Europe/Brussels').create();
}

function testNu() { woensdag(Session.getEffectiveUser().getEmail()); }

function woensdag(alleen) {
  const items = lees('items'), places = kaart(lees('places')), people = kaart(lees('people'));
  const cfgDoc = haal('config/main'), cfg = cfgDoc ? velden(cfgDoc.fields) : {};
  const naam = cfg.name || 'Deborah';
  const vandaag = middernacht(new Date());
  // van de eerstvolgende vrijdag tot en met maandag
  let vr = new Date(vandaag); while (vr.getDay() !== 5) vr.setDate(vr.getDate() + 1);
  const dagen = [0, 1, 2, 3].map(n => { const d = new Date(vr); d.setDate(d.getDate() + n); return d; });
  const ctx = { items, places, people, wake: min(cfg.wake) ?? 420, sleep: min(cfg.sleep) ?? 1260 };
  const lijnen = [], open = [];
  for (const d of dagen) {
    const o = openDelen(d, ctx), dn = DAGEN[d.getDay()] + ' ' + d.getDate() + ' ' + MAANDEN[d.getMonth()];
    if (o.length) { open.push(d); lijnen.push('• ' + hoofd(dn) + ':\n' + o.map(x => '   – ' + DEEL[x.p] + ': ' + WAAROM[x.why]).join('\n')); }
    else lijnen.push('• ' + hoofd(dn) + ': alles ingevuld ✓ (' + kort(d, ctx) + ')');
  }
  const onderwerp = open.length ? `Bijtje: wil je het weekend van ${naam} aanvullen?` : `Bijtje: het weekend van ${naam} staat klaar`;
  const tekst = `Dag allemaal,\n\nHet is woensdag, dus we kijken samen naar het weekend van ${naam}. ` +
    `Elke dag heeft vier delen: 's morgens, 's middags, 's avonds en 's nachts. ${naam} moet van elk deel weten waar ze is en bij wie.\n\n` +
    lijnen.join('\n') + '\n\n' +
    (open.length ? `Kun je de open stukjes invullen vóór donderdagavond? Open Bijtje, tik bij "Nog in te vullen" op "Invullen". Weet je het niet zeker, zet het dan gewoon in de chat van Bijtje.\n\n` : `Kijk gerust even na of alles klopt.\n\n`) +
    `Bijtje: ${APP}\n\nDank je wel en een fijne woensdag nog!\nJeffrey`;
  const naar = alleen ? [alleen] : AAN;
  MailApp.sendEmail({ to: naar.join(','), subject: onderwerp, body: tekst, name: 'Bijtje' });
}

// ---------- dezelfde regels als in de app (openParts) ----------
const DEEL = { mo: "'s morgens", mi: "'s middags", av: "'s avonds", ni: "'s nachts", dag: 'de hele dag' };
const WAAROM = { leeg: 'nog niets ingevuld', waar: 'waar is ze, en bij wie?', rit: 'wie brengt haar daarheen?' };
const DAGEN = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const RIT = ['🚗', '🚌'];
const hoofd = s => s[0].toUpperCase() + s.slice(1);
function min(s) { if (!s) return null; const [h, m] = String(s).split(':').map(Number); return h * 60 + m; }
function sleutel(d) { return Utilities.formatDate(d, 'Europe/Brussels', 'yyyy-MM-dd'); }
function middernacht(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function opDag(d, ctx) {
  const k = sleutel(d), wd = d.getDay();
  return ctx.items.filter(i => i.start && !(i.off || []).includes(k) && (i.date === k || (i.repeat && i.weekday === wd && k >= i.date && !(i.skip || []).includes(k))))
    .sort((a, b) => min(a.start) - min(b.start));
}
const isRit = i => !i.place && RIT.includes(i.act);
function slaapt(d, ctx) { const p = opDag(d, ctx).filter(i => i.place); return p.length ? p[p.length - 1].place : ''; }
function openDelen(d, ctx) {
  const its = opDag(d, ctx); if (!its.length) return [{ p: 'dag', why: 'leeg' }];
  const gisteren = new Date(d); gisteren.setDate(d.getDate() - 1);
  const stays = its.filter(i => i.place), w = ctx.wake, s = ctx.sleep, bad = new Set();
  const delen = { mo: [w, 720], mi: [720, 1080], av: [1080, s] }, deelVan = m => m < 720 ? 'mo' : m < 1080 ? 'mi' : 'av';
  let t0 = w, laatst = slaapt(gisteren, ctx) || (stays[0] || {}).place, rit = false;
  for (const i of its) {
    const a = min(i.start), b = min(i.end);
    if (a > t0) { const nxt = i.place || (stays.find(j => min(j.start) >= a) || {}).place || laatst;
      if (a - t0 >= 30 && !(laatst && laatst === nxt)) for (const p in delen) { const [x, y] = delen[p]; if (Math.min(a, y) - Math.max(t0, x) >= 30) bad.add(p + ':waar'); } }
    if (i.place && laatst && i.place !== laatst && !rit) bad.add(deelVan(a) + ':rit');
    if (isRit(i)) rit = true; else if (i.place) { laatst = i.place; rit = false; }
    t0 = Math.max(t0, b);
  }
  if (isRit(its[its.length - 1]) || !slaapt(d, ctx)) bad.add('ni:waar');
  const morgen = new Date(d); morgen.setDate(d.getDate() + 1);
  if (its.every(i => i.repeat) && !opDag(morgen, ctx).length) { bad.add('av:waar'); bad.add('ni:waar'); }
  const res = []; for (const k of bad) { const [p, why] = k.split(':'); if (!res.some(r => r.p === p)) res.push({ p, why }); }
  return res.sort((a, b) => 'mo mi av ni'.indexOf(a.p) - 'mo mi av ni'.indexOf(b.p));
}
function kort(d, ctx) { const p = ctx.places[slaapt(d, ctx)]; return p ? "slaapt: " + p.name : ''; }

// ---------- Firestore lezen met het eigen Google-account ----------
function url(pad) { return `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${pad}`; }
function vraag(u) {
  const r = UrlFetchApp.fetch(u, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (r.getResponseCode() === 404) return null;
  if (r.getResponseCode() !== 200) throw new Error('Firestore ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}
function haal(pad) { return vraag(url(pad)); }
function lees(col) {
  const out = []; let tok = '';
  do { const j = vraag(url(col) + '?pageSize=300' + (tok ? '&pageToken=' + tok : '')) || {};
    (j.documents || []).forEach(d => out.push(Object.assign({ id: d.name.split('/').pop() }, velden(d.fields || {}))));
    tok = j.nextPageToken || ''; } while (tok);
  return out;
}
function kaart(a) { const o = {}; a.forEach(x => o[x.id] = x); return o; }
function velden(f) { const o = {}; for (const k in f) o[k] = waarde(f[k]); return o; }
function waarde(v) {
  if ('stringValue' in v) return v.stringValue; if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue; if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(waarde); if ('mapValue' in v) return velden(v.mapValue.fields || {});
  if ('nullValue' in v) return null; if ('timestampValue' in v) return v.timestampValue; return null;
}
