import axios from "axios";

const api = axios.create({
  baseURL: "http://localhost:8000/api/v1",
});

const recorderApi = axios.create({
  baseURL: "http://localhost:3099",
});

// ── Backend: modelos ───────────────────────────────────────────────────────────

// Listar modelos
export const getModelos = () => api.get("/modelos");

// Obtener un modelo por nombre
export const getModelo = (nombre) => api.get(`/modelos/${nombre}`);

// Entrenar un agente — recibe la sesión completa del recorder
export const entrenar = (nombre, descripcion, formato_visualizacion, playwrightSession) =>
  api.post("/entrena", {
    nombre,
    descripcion,
    formato_visualizacion,
    playwright_actions: [playwrightSession],
  });

// Ejecutar un agente
export const ejecutar = (data) => api.post("/ejecuta", data);

// ── Recorder server (localhost:3099) ───────────────────────────────────────────

// Iniciar grabación: abre el browser de Playwright
export const startRecording = (name, url) =>
  recorderApi.post("/start", { name, url });

// Detener grabación: manda SIGINT y devuelve { session } con el JSON completo
export const stopRecording = () =>
  recorderApi.post("/stop");

// Estado actual del recorder
export const getRecorderStatus = () =>
  recorderApi.get("/status");

// Última grabación disponible (fallback)
export const getLastRecording = () =>
  recorderApi.get("/last-recording");

// Iniciar replay: ejecuta la sesión grabada sobre una URL nueva
export const startReplay = (session, url) =>
  recorderApi.post("/replay/start", { session, url });

// Detener replay: cierra el proceso y devuelve { session } con el JSON del replay
export const stopReplay = () =>
  recorderApi.post("/replay/stop");

// Estado del replay (para polling automático)
export const getReplayStatus = () =>
  recorderApi.get("/replay/status");
