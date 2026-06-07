/**
 * recorder-server.js
 * Servidor puente HTTP local (puerto 3099) entre el frontend React
 * y los procesos smart-recorder.js / smart-replay.js de Playwright.
 *
 * Endpoints — Grabación:
 *   POST /start              { name, url }  → lanza el recorder
 *   POST /stop                              → detiene el recorder y devuelve el JSON
 *   GET  /status                            → estado del recorder
 *   GET  /last-recording                    → último JSON de grabación
 *
 * Endpoints — Replay:
 *   POST /replay/start       { session, url } → escribe sesión a tmp y lanza el replay
 *   POST /replay/stop                         → detiene el replay y devuelve el JSON
 *   GET  /replay/status                       → estado del replay
 *
 * Uso:
 *   node recorder-server.js
 */

const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = 3099;
const RECORDER_SCRIPT = path.join(__dirname, 'smart-recorder.js');
const REPLAY_SCRIPT   = path.join(__dirname, 'smart-replay.js');
const RECORDINGS_DIR  = path.join(__dirname, 'recordings');
const REPLAY_DIR      = path.join(RECORDINGS_DIR, 'replay_results');

// ── Estado global — Grabación ─────────────────────────────────────────────────

let recorderProcess   = null;
let isRecording       = false;
let recordingName     = null;
let recordingStarted  = null;
let lastRecordingPath = null;

// ── Estado global — Replay ────────────────────────────────────────────────────

let replayProcess     = null;
let isReplaying       = false;
let replayStarted     = null;
let lastReplayPath    = null;
let replayTmpFile     = null; // archivo temporal que escribimos con la sesión
let lastReplaySession = null; // sesión leída del JSON cuando el replay termina solo

// ── Helpers ───────────────────────────────────────────────────────────────────

function json(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => (data += chunk));
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error('JSON inválido en el body'));
      }
    });
    req.on('error', reject);
  });
}

function findLatestFile(dir, prefix = '') {
  if (!fs.existsSync(dir)) return null;

  const files = fs.readdirSync(dir)
    .filter(f => f.endsWith('.json') && f.startsWith(prefix))
    .map(f => ({
      name: f,
      mtime: fs.statSync(path.join(dir, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime);

  return files.length > 0 ? path.join(dir, files[0].name) : null;
}

function waitForPath(getPath, timeoutMs = 12000) {
  return new Promise(resolve => {
    let waited = 0;
    const poll = setInterval(() => {
      waited += 200;
      const p = getPath();
      if (p) { clearInterval(poll); resolve(p); }
      else if (waited >= timeoutMs) { clearInterval(poll); resolve(null); }
    }, 200);
  });
}

function cleanTmp() {
  if (replayTmpFile && fs.existsSync(replayTmpFile)) {
    try { fs.unlinkSync(replayTmpFile); } catch {}
    replayTmpFile = null;
  }
}

// ── Handlers — Grabación ──────────────────────────────────────────────────────

async function handleStart(req, res) {
  if (isRecording) {
    return json(res, 409, { error: 'Ya hay una grabación en curso. Detén la actual primero.' });
  }

  let body;
  try { body = await readBody(req); }
  catch (e) { return json(res, 400, { error: e.message }); }

  const { name, url } = body;
  if (!name || !url) {
    return json(res, 400, { error: 'Se requieren "name" y "url".' });
  }

  lastRecordingPath = null;

  recorderProcess = spawn('node', [RECORDER_SCRIPT, '--name', name, '--url', url], {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false,
  });

  isRecording     = true;
  recordingName   = name;
  recordingStarted = new Date().toISOString();

  recorderProcess.stdout.on('data', data => {
    const text = data.toString();
    process.stdout.write(`[RECORDER] ${text}`);
    const match = text.match(/RECORDING_SAVED:(.+)/);
    if (match) {
      lastRecordingPath = match[1].trim();
      console.log(`[SERVER] Grabación lista: ${lastRecordingPath}`);
    }
  });

  recorderProcess.stderr.on('data', data => {
    process.stderr.write(`[RECORDER ERR] ${data}`);
  });

  recorderProcess.on('exit', code => {
    console.log(`[SERVER] Recorder terminó (código ${code})`);
    isRecording     = false;
    recorderProcess = null;
  });

  return json(res, 200, { status: 'started', name, url, startedAt: recordingStarted });
}

async function handleStop(req, res) {
  if (!isRecording || !recorderProcess) {
    return json(res, 400, { error: 'No hay ninguna grabación en curso.' });
  }

  recorderProcess.kill('SIGINT');

  const recordingPath = await waitForPath(
    () => lastRecordingPath,
    10000
  ) || findLatestFile(RECORDINGS_DIR, 'smart_session_');

  if (!recordingPath || !fs.existsSync(recordingPath)) {
    return json(res, 500, { error: 'No se encontró el archivo de grabación.' });
  }

  let session;
  try {
    session = JSON.parse(fs.readFileSync(recordingPath, 'utf-8'));
  } catch (e) {
    return json(res, 500, { error: `No se pudo leer el JSON: ${e.message}` });
  }

  return json(res, 200, { status: 'stopped', recordingPath, session });
}

function handleStatus(req, res) {
  return json(res, 200, {
    recording: isRecording,
    name: recordingName,
    startedAt: recordingStarted,
    lastRecordingPath,
  });
}

function handleLastRecording(req, res) {
  const filePath = lastRecordingPath || findLatestFile(RECORDINGS_DIR, 'smart_session_');

  if (!filePath || !fs.existsSync(filePath)) {
    return json(res, 404, { error: 'No hay grabaciones disponibles.' });
  }

  let session;
  try {
    session = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (e) {
    return json(res, 500, { error: `No se pudo leer el JSON: ${e.message}` });
  }

  return json(res, 200, { recordingPath: filePath, session });
}

// ── Handlers — Replay ─────────────────────────────────────────────────────────

async function handleReplayStart(req, res) {
  if (isReplaying) {
    return json(res, 409, { error: 'Ya hay un replay en curso. Detén el actual primero.' });
  }

  let body;
  try { body = await readBody(req); }
  catch (e) { return json(res, 400, { error: e.message }); }

  const { session, url } = body;

  if (!session || typeof session !== 'object') {
    return json(res, 400, { error: 'Se requiere "session" (objeto JSON de la grabación original).' });
  }
  if (!url) {
    return json(res, 400, { error: 'Se requiere "url" (URL donde ejecutar el replay).' });
  }

  // Escribir la sesión a un archivo temporal para pasársela al replay
  replayTmpFile = path.join(os.tmpdir(), `maponce_replay_tmp_${Date.now()}.json`);
  fs.writeFileSync(replayTmpFile, JSON.stringify(session, null, 2), 'utf-8');

  lastReplayPath    = null;
  lastReplaySession = null;

  replayProcess = spawn(
    'node',
    [REPLAY_SCRIPT, '--session', replayTmpFile, '--url', url],
    { stdio: ['ignore', 'pipe', 'pipe'], detached: false }
  );

  isReplaying    = true;
  replayStarted  = new Date().toISOString();

  replayProcess.stdout.on('data', data => {
    const text = data.toString();
    process.stdout.write(`[REPLAY] ${text}`);
    const match = text.match(/REPLAY_SAVED:(.+)/);
    if (match) {
      lastReplayPath = match[1].trim();
      console.log(`[SERVER] Replay listo: ${lastReplayPath}`);
    }
  });

  replayProcess.stderr.on('data', data => {
    process.stderr.write(`[REPLAY ERR] ${data}`);
  });

  replayProcess.on('exit', code => {
    console.log(`[SERVER] Replay terminó (código ${code})`);
    isReplaying   = false;
    replayProcess = null;
    cleanTmp();

    // Leer el JSON del replay automáticamente al terminar,
    // para que /replay/stop lo pueda devolver aunque ya no haya proceso activo
    const autoPath = lastReplayPath || findLatestFile(REPLAY_DIR, 'smart_replay_');
    if (autoPath && fs.existsSync(autoPath) && !lastReplaySession) {
      try {
        lastReplaySession = JSON.parse(fs.readFileSync(autoPath, 'utf-8'));
        console.log(`[SERVER] Sesión de replay cargada automáticamente: ${autoPath}`);
      } catch (e) {
        console.error(`[SERVER] Error leyendo replay JSON: ${e.message}`);
      }
    }
  });

  return json(res, 200, { status: 'started', url, startedAt: replayStarted });
}

async function handleReplayStop(req, res) {
  // Caso A: el replay ya terminó solo (polling detectó replaying=false y llamó aquí)
  // lastReplaySession fue cargado automáticamente en el handler 'exit'
  if (!isReplaying && !replayProcess) {
    if (lastReplaySession) {
      const session = lastReplaySession;
      const replayPath = lastReplayPath || 'auto';
      lastReplaySession = null; // limpiar para la próxima ejecución
      return json(res, 200, { status: 'stopped', replayPath, session });
    }
    // Fallback: intentar leer el último archivo disponible
    const fallbackPath = findLatestFile(REPLAY_DIR, 'smart_replay_');
    if (fallbackPath && fs.existsSync(fallbackPath)) {
      try {
        const session = JSON.parse(fs.readFileSync(fallbackPath, 'utf-8'));
        return json(res, 200, { status: 'stopped', replayPath: fallbackPath, session });
      } catch (e) {
        return json(res, 500, { error: `No se pudo leer el JSON: ${e.message}` });
      }
    }
    return json(res, 400, { error: 'No hay ningún replay en curso ni sesión guardada.' });
  }

  // Caso B: el replay sigue corriendo — detenerlo manualmente
  replayProcess.kill('SIGINT');

  const replayPath = await waitForPath(
    () => lastReplayPath,
    12000
  ) || findLatestFile(REPLAY_DIR, 'smart_replay_');

  cleanTmp();

  if (!replayPath || !fs.existsSync(replayPath)) {
    return json(res, 500, { error: 'No se encontró el archivo de replay.' });
  }

  let session;
  try {
    session = JSON.parse(fs.readFileSync(replayPath, 'utf-8'));
  } catch (e) {
    return json(res, 500, { error: `No se pudo leer el JSON: ${e.message}` });
  }

  lastReplaySession = null;
  return json(res, 200, { status: 'stopped', replayPath, session });
}

function handleReplayStatus(req, res) {
  return json(res, 200, {
    replaying: isReplaying,
    startedAt: replayStarted,
    lastReplayPath,
  });
}

// ── Servidor ──────────────────────────────────────────────────────────────────

const server = http.createServer(async (req, res) => {
  const { method, url } = req;

  // CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  console.log(`[SERVER] ${method} ${url}`);

  // Grabación
  if (method === 'POST' && url === '/start')          return handleStart(req, res);
  if (method === 'POST' && url === '/stop')           return handleStop(req, res);
  if (method === 'GET'  && url === '/status')         return handleStatus(req, res);
  if (method === 'GET'  && url === '/last-recording') return handleLastRecording(req, res);

  // Replay
  if (method === 'POST' && url === '/replay/start')   return handleReplayStart(req, res);
  if (method === 'POST' && url === '/replay/stop')    return handleReplayStop(req, res);
  if (method === 'GET'  && url === '/replay/status')  return handleReplayStatus(req, res);

  return json(res, 404, { error: `Ruta no encontrada: ${method} ${url}` });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('======================================');
  console.log(`Recorder Server corriendo en http://localhost:${PORT}`);
  console.log('');
  console.log('Grabación:');
  console.log(`  POST /start           { name, url }`);
  console.log(`  POST /stop`);
  console.log(`  GET  /status`);
  console.log(`  GET  /last-recording`);
  console.log('');
  console.log('Replay:');
  console.log(`  POST /replay/start    { session, url }`);
  console.log(`  POST /replay/stop`);
  console.log(`  GET  /replay/status`);
  console.log('======================================');
});
