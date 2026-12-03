// Bijtje voice bridge (Google Apps Script web app).
// Turns a sentence into Flemish speech with Azure (nl-BE Dena or Arnaud) and sends it back as MP3.
// The Azure key never reaches the app: it lives only in this script's Script Properties.
//
// Script Properties (Project Settings > Script Properties):
//   AZURE_KEY     the key of your Azure Speech resource (Free F0 tier)
//   AZURE_REGION  the region of that resource, e.g. westeurope
//   SECRET        any long random word; the same word goes into Bijtje > Instellingen > Stem
//
// Deploy > New deployment > Web app: Execute as "Me", Who has access "Anyone".

const VOICES = { dena: 'nl-BE-DenaNeural', arnaud: 'nl-BE-ArnaudNeural' };

function doPost(e) {
  try {
    const p = PropertiesService.getScriptProperties();
    const req = JSON.parse(e.postData.contents || '{}');
    if (!p.getProperty('SECRET') || req.key !== p.getProperty('SECRET')) return out({ ok: false, error: 'key' });
    const text = String(req.text || '').slice(0, 600).trim();
    if (!text) return out({ ok: false, error: 'empty' });
    // Google Chirp 3 HD (nl-BE): voice names like "chirp-Aoede"; needs the cloud-platform scope in appsscript.json
    if (String(req.voice || '').startsWith('chirp-')) return out(chirp(p, req, text));
    const voice = VOICES[req.voice] || VOICES.dena;
    const speed = Math.max(0.6, Math.min(1.3, Number(req.speed) || 0.9));
    const rate = Math.round((speed - 1) * 100) + '%';

    const id = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, voice + rate + text));
    const cache = CacheService.getScriptCache();
    const hit = cache.get(id);
    if (hit) return out({ ok: true, audio: hit, cached: true });

    const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    // a little lower, so it sounds softer
    const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="nl-BE"><voice name="${voice}">` +
      `<prosody rate="${rate}" pitch="-2%">${esc(text)}</prosody></voice></speak>`;
    const r = UrlFetchApp.fetch(`https://${p.getProperty('AZURE_REGION')}.tts.speech.microsoft.com/cognitiveservices/v1`, {
      method: 'post', contentType: 'application/ssml+xml', payload: ssml, muteHttpExceptions: true,
      headers: {
        'Ocp-Apim-Subscription-Key': p.getProperty('AZURE_KEY'),
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'bijtje'
      }
    });
    if (r.getResponseCode() !== 200) return out({ ok: false, error: 'azure ' + r.getResponseCode() });
    const audio = Utilities.base64Encode(r.getContent());
    if (audio.length < 95000) cache.put(id, audio, 21600);
    return out({ ok: true, audio });
  } catch (err) {
    return out({ ok: false, error: String(err).slice(0, 200) });
  }
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// Run this once from the editor to check the setup: it should log "ok true".
function test() {
  const r = doPost({ postData: { contents: JSON.stringify({ key: PropertiesService.getScriptProperties().getProperty('SECRET'), text: 'Hallo Deborah, dit is je nieuwe stem.' }) } });
  const o = JSON.parse(r.getContent());
  Logger.log('ok ' + o.ok + (o.error ? ' ' + o.error : ''));
}

// Chirp 3 HD: Google's newest, most natural voices. Same cache as Azure.
function chirp(p, req, text) {
  const name = 'nl-BE-Chirp3-HD-' + String(req.voice).slice(6).replace(/[^A-Za-z]/g, '');
  const speed = Math.max(0.7, Math.min(1.2, Number(req.speed) || 0.95));
  const id = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, name + speed + text));
  const cache = CacheService.getScriptCache(), hit = cache.get(id);
  if (hit) return { ok: true, audio: hit, cached: true };
  // runs as Jeffrey (owner of the Google Cloud project), so no API key is needed
  const r = UrlFetchApp.fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': 'agenda-deborah' },
    payload: JSON.stringify({ input: { text }, voice: { languageCode: 'nl-BE', name }, audioConfig: { audioEncoding: 'MP3', speakingRate: speed } })
  });
  if (r.getResponseCode() !== 200) return { ok: false, error: 'google ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 150) };
  const audio = JSON.parse(r.getContentText()).audioContent;
  if (audio.length < 95000) cache.put(id, audio, 21600);
  return { ok: true, audio };
}

// Run once from the editor: logs the first bytes of a Chirp test, or the error.
function testChirp() {
  const o = chirp(PropertiesService.getScriptProperties(), { voice: 'chirp-Aoede', speed: 0.95 }, 'Dag Deborah, dit is je nieuwe stem.');
  Logger.log('ok ' + o.ok + (o.error ? ' ' + o.error : ' ' + o.audio.length));
}
