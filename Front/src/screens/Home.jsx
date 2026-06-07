import React, { useState, useEffect, useRef } from "react";
import {
  entrenar,
  ejecutar,
  getModelos,
  startRecording,
  stopRecording,
  startReplay,
  stopReplay,
  getReplayStatus,
} from "../api/api";
import logoArca from "../assets/arca-logo.png";

// ── Estados del flujo de grabación ────────────────────────────────────────────
// idle → recording → recorded → submitting → done

// ── FormNewModel ───────────────────────────────────────────────────────────────
const FormNewModel = ({ onClose, onSuccess }) => {
  const [name, setName]               = useState("");
  const [description, setDescription] = useState("");
  const [formato, setFormato]         = useState("");
  const [url, setUrl]                 = useState("");

  const [recordState, setRecordState] = useState("idle"); // idle | recording | recorded | submitting
  const [playwrightSession, setPlaywrightSession] = useState(null);
  const [recorderError, setRecorderError] = useState(null);
  const [formError, setFormError]     = useState(null);

  // Dot parpadeante mientras graba
  const dotRef = useRef(null);

  const isRecording  = recordState === "recording";
  const isRecorded   = recordState === "recorded";
  const isSubmitting = recordState === "submitting";

  // ── Iniciar grabación ────────────────────────────────────────────────────────
  const handleStartRecording = async () => {
    if (!name.trim()) {
      setFormError("Escribe un nombre antes de grabar.");
      return;
    }
    if (!url.trim()) {
      setFormError("Escribe una URL antes de grabar.");
      return;
    }

    setFormError(null);
    setRecorderError(null);

    try {
      await startRecording(name.trim(), url.trim());
      setRecordState("recording");
    } catch (err) {
      setRecorderError(
        "No se pudo conectar con el servidor de grabación. " +
        "¿Está corriendo node recorder-server.js?"
      );
    }
  };

  // ── Detener grabación ────────────────────────────────────────────────────────
  const handleStopRecording = async () => {
    setRecorderError(null);

    try {
      const res = await stopRecording();
      const session = res.data?.session;

      if (!session) {
        throw new Error("El servidor no devolvió una sesión válida.");
      }

      setPlaywrightSession(session);
      setRecordState("recorded");
    } catch (err) {
      setRecorderError(
        err?.response?.data?.error ||
        err?.message ||
        "Error al detener la grabación."
      );
      setRecordState("idle");
    }
  };

  // ── Enviar al backend ────────────────────────────────────────────────────────
  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError(null);

    if (!playwrightSession) {
      setFormError("Primero graba una sesión.");
      return;
    }

    setRecordState("submitting");

    try {
      await entrenar(name, description, formato, playwrightSession);
      onSuccess();
      onClose();
    } catch (err) {
      setFormError(
        err?.response?.data?.detail ||
        "Error al crear el modelo. Intenta de nuevo."
      );
      setRecordState("recorded");
    }
  };

  const handleReset = () => {
    setName("");
    setDescription("");
    setFormato("");
    setUrl("");
    setRecordState("idle");
    setPlaywrightSession(null);
    setRecorderError(null);
    setFormError(null);
  };

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <>
      <h2 style={s.title}>Nuevo modelo</h2>

      <form style={s.form} onSubmit={handleSubmit}>

        {/* Errores */}
        {formError    && <div style={s.error}>{formError}</div>}
        {recorderError && <div style={s.errorOrange}>{recorderError}</div>}

        {/* Nombre */}
        <label style={s.label}>
          Nombre:
          <input
            style={s.input}
            type="text"
            placeholder="Nombre del modelo"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={isRecording || isSubmitting}
            required
          />
        </label>

        {/* Descripción */}
        <label style={s.label}>
          Descripción:
          <input
            style={s.input}
            type="text"
            placeholder="Descripción breve"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isRecording || isSubmitting}
            required
          />
        </label>

        {/* Formato de visualización */}
        <label style={s.label}>
          Formato de visualización:
          <input
            style={s.input}
            type="text"
            placeholder="Ej: tabla con columnas de producto y precio"
            value={formato}
            onChange={(e) => setFormato(e.target.value)}
            disabled={isRecording || isSubmitting}
            required
          />
        </label>

        {/* URL — solo necesaria antes de grabar */}
        {!isRecorded && (
          <label style={s.label}>
            URL inicial:
            <input
              style={s.input}
              type="text"
              placeholder="https://ejemplo.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={isRecording || isSubmitting}
            />
          </label>
        )}

        {/* ── Indicador de grabación ── */}
        {isRecording && (
          <div style={s.recordingBadge}>
            <RecordingDot />
            Grabando sesión… navega en el browser y regresa aquí cuando termines.
          </div>
        )}

        {/* ── Sesión lista ── */}
        {isRecorded && playwrightSession && (
          <div style={s.successBadge}>
            ✓ Sesión grabada —{" "}
            {playwrightSession.totalEvents ?? 0} eventos,{" "}
            {playwrightSession.totalSnapshots ?? 0} snapshots
          </div>
        )}

        {/* ── Botones ── */}
        <div style={s.btnRow}>

          {/* GRABAR / DETENER */}
          {!isRecorded && !isSubmitting && (
            <button
              type="button"
              style={isRecording ? s.btnStop : s.btnRecord}
              onClick={isRecording ? handleStopRecording : handleStartRecording}
            >
              {isRecording ? "⏹ Detener grabación" : "⏺ Iniciar grabación"}
            </button>
          )}

          {/* CREAR MODELO — solo disponible cuando hay sesión */}
          {isRecorded && (
            <button
              type="submit"
              style={s.btnPrimary}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Guardando…" : "Crear modelo"}
            </button>
          )}

          {/* LIMPIAR */}
          <button
            type="button"
            style={s.btnSecondary}
            onClick={handleReset}
            disabled={isRecording || isSubmitting}
          >
            Limpiar
          </button>

        </div>
      </form>
    </>
  );
};

// ── FormExecute ────────────────────────────────────────────────────────────────
// Flujo: idle → replaying → replayed → executing → done
const FormExecute = ({ modelo, onClose, onSuccess }) => {
  const [replayState, setReplayState]     = useState("idle"); // idle | replaying | replayed | executing | done
  const [replaySession, setReplaySession] = useState(null);
  const [resultado, setResultado]         = useState(null);
  const [replayError, setReplayError]     = useState(null);
  const [execError, setExecError]         = useState(null);

  const isReplaying = replayState === "replaying";
  const isReplayed  = replayState === "replayed";
  const isExecuting = replayState === "executing";
  const isDone      = replayState === "done";

  // ── Iniciar replay ───────────────────────────────────────────────────────────
  const handleStartReplay = async () => {
    const urlOrigen = modelo.url_origen;
    if (!urlOrigen) {
      setReplayError("El modelo no tiene una URL de origen guardada.");
      return;
    }

    setReplayError(null);
    setExecError(null);

    const session = modelo.playwright_session;
    if (!session) {
      setReplayError("El modelo no tiene una sesión de Playwright guardada.");
      return;
    }

    try {
      await startReplay(session, urlOrigen);
      setReplayState("replaying");
    } catch (err) {
      setReplayError(
        err?.response?.data?.error ||
        "No se pudo conectar con el servidor de replay. " +
        "¿Está corriendo node recorder-server.js?"
      );
    }
  };

  // ── Ejecutar en /ejecuta — recibe la sesión directamente (sin depender del estado) ──
  const ejecutarConSesion = async (session) => {
    setExecError(null);
    setReplayState("executing");

    try {
      const res = await ejecutar({
        nombre_modelo: modelo.nombre,
        playwright_actions: [session],
      });

      setResultado(res.data);
      setReplayState("done");
      if (onSuccess) onSuccess();
    } catch (err) {
      setExecError(
        err?.response?.data?.detail ||
        "Error al ejecutar el modelo. Intenta de nuevo."
      );
      // Guardamos la sesión para que el usuario pueda reintentar manualmente
      setReplaySession(session);
      setReplayState("replayed");
    }
  };

  // ── Detener replay y encadenar automáticamente a /ejecuta ────────────────────
  const handleStopReplay = async () => {
    setReplayError(null);

    try {
      const res = await stopReplay();
      const session = res.data?.session;

      if (!session) {
        throw new Error("El servidor no devolvió una sesión de replay válida.");
      }

      // Guardamos en estado por si el usuario necesita reintentar
      setReplaySession(session);
      // Encadenamos directamente a /ejecuta sin pasar por el botón manual
      await ejecutarConSesion(session);
    } catch (err) {
      setReplayError(
        err?.response?.data?.error ||
        err?.message ||
        "Error al detener el replay."
      );
      setReplayState("idle");
    }
  };

  // ── Polling automático mientras el replay está en curso ──────────────────────
  useEffect(() => {
    if (!isReplaying) return;

    const interval = setInterval(async () => {
      try {
        const res = await getReplayStatus();
        const { replaying } = res.data ?? {};

        if (replaying === false) {
          clearInterval(interval);
          // handleStopReplay llama a /replay/stop y luego encadena /ejecuta
          handleStopReplay();
        }
      } catch {
        // Si falla el status, el usuario puede detener manualmente
      }
    }, 2000);

    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReplaying]);

  // ── Reintentar /ejecuta manualmente (si falló el auto) ───────────────────────
  const handleEjecutar = async () => {
    if (!replaySession) {
      setExecError("Primero completa el replay.");
      return;
    }
    await ejecutarConSesion(replaySession);
  };

  const handleReset = () => {
    setReplayState("idle");
    setReplaySession(null);
    setResultado(null);
    setReplayError(null);
    setExecError(null);
  };

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <>
      <h2 style={s.title}>Ejecutar modelo</h2>

      <div style={{ marginBottom: 18 }}>
        <span style={s.modelBadge}>{modelo.nombre}</span>
        {modelo.descripcion && (
          <p style={{ margin: "8px 0 0", fontSize: "0.88rem", color: "#667085" }}>
            {modelo.descripcion}
          </p>
        )}
      </div>

      <div style={s.form}>

        {/* Errores */}
        {replayError && <div style={s.errorOrange}>{replayError}</div>}
        {execError   && <div style={s.error}>{execError}</div>}

        {/* URL de origen — solo informativa */}
        {modelo.url_origen && !isExecuting && !isDone && (
          <div style={s.urlOrigenBox}>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#667085", textTransform: "uppercase", letterSpacing: "0.05em" }}>URL de origen</span>
            <span style={{ fontSize: "0.85rem", color: "#344054", wordBreak: "break-all" }}>{modelo.url_origen}</span>
          </div>
        )}

        {/* ── Indicador de replay en curso ── */}
        {isReplaying && (
          <div style={s.replayingBadge}>
            <ReplayingDot />
            Ejecutando replay en{" "}
            <strong style={{ marginLeft: 4 }}>{modelo.url_origen}</strong>
            … se detendrá automáticamente al terminar.
          </div>
        )}

        {/* ── Replay terminó, encadenando a /ejecuta automáticamente ── */}
        {isExecuting && (
          <div style={s.executingBadge}>
            <ExecutingDot />
            Replay completado — analizando con el modelo de IA…
          </div>
        )}

        {/* ── Replay listo pero /ejecuta falló → botón de reintento ── */}
        {isReplayed && replaySession && (
          <div style={{ display: "grid", gap: 10 }}>
            <div style={s.successBadge}>
              ✓ Replay completado —{" "}
              {replaySession.totalEvents ?? 0} eventos,{" "}
              {replaySession.totalSnapshots ?? 0} snapshots
            </div>
            <button
              type="button"
              style={s.btnPrimary}
              onClick={handleEjecutar}
            >
              🔁 Reintentar análisis con el modelo
            </button>
          </div>
        )}

        {/* ── Resultado de ejecución ── */}
        {isDone && resultado && (
          <div style={s.resultBox}>
            <p style={{ margin: "0 0 6px", fontWeight: 700, color: "#027A48" }}>
              ✓ {resultado.mensaje}
            </p>
            <p style={{ margin: "0 0 12px", fontSize: "0.82rem", color: "#667085" }}>
              {resultado.datos_extraidos?.length ?? 0} registro(s) extraído(s)
            </p>
            <DynamicVisualizer componentCode={resultado.componente_react} data={resultado.datos_extraidos} />
          </div>
        )}

        {/* ── Botones ── */}
        <div style={s.btnRow}>

          {/* INICIAR / DETENER REPLAY — solo visible en idle o replaying */}
          {!isReplayed && !isExecuting && !isDone && (
            <button
              type="button"
              style={isReplaying ? s.btnStop : s.btnRecord}
              onClick={isReplaying ? handleStopReplay : handleStartReplay}
            >
              {isReplaying ? "⏹ Detener replay" : "▶ Iniciar replay"}
            </button>
          )}

          {/* LIMPIAR — oculto mientras ejecuta */}
          {!isExecuting && (
            <button
              type="button"
              style={s.btnSecondary}
              onClick={handleReset}
              disabled={isReplaying || isExecuting}
            >
              {isDone ? "Nueva ejecución" : "Limpiar"}
            </button>
          )}

          {/* CERRAR cuando ya terminó */}
          {isDone && (
            <button
              type="button"
              style={s.btnPrimary}
              onClick={onClose}
            >
              Cerrar
            </button>
          )}

        </div>
      </div>
    </>
  );
};

// ── DynamicVisualizer: transpila y monta el componente_react del backend ────────
const BABEL_CDN = "https://unpkg.com/@babel/standalone/babel.min.js";

let babelLoaded = false;
let babelLoadPromise = null;

function loadBabel() {
  if (babelLoaded) return Promise.resolve();
  if (babelLoadPromise) return babelLoadPromise;
  babelLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = BABEL_CDN;
    script.onload = () => { babelLoaded = true; resolve(); };
    script.onerror = () => reject(new Error("No se pudo cargar Babel Standalone"));
    document.head.appendChild(script);
  });
  return babelLoadPromise;
}

const DynamicVisualizer = ({ componentCode, data }) => {
  const containerRef = useRef(null);
  const rootRef      = useRef(null);
  const [error, setError]     = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!componentCode || !data) return;
    setLoading(true);
    setError(null);

    loadBabel()
      .then(() => {
        // Transpilar JSX → JS con Babel Standalone
        const transpiled = window.Babel.transform(componentCode, {
          presets: ["react"],
        }).code;

        // Ejecutar el código transpilado — asigna window.DataVisualizer
        // eslint-disable-next-line no-new-func
        new Function("React", transpiled)(window.React);

        const DataVisualizer = window.DataVisualizer;
        if (typeof DataVisualizer !== "function") {
          throw new Error("El componente no asignó window.DataVisualizer");
        }

        // Montar con createRoot (React 18)
        if (!containerRef.current) return;
        if (!rootRef.current) {
          rootRef.current = window.ReactDOM.createRoot(containerRef.current);
        }
        rootRef.current.render(
          window.React.createElement(DataVisualizer, { data })
        );
        setLoading(false);
      })
      .catch((err) => {
        console.error("DynamicVisualizer error:", err);
        setError(err.message || "Error al renderizar el componente");
        setLoading(false);
      });

    return () => {
      // Desmontar al limpiar
      if (rootRef.current) {
        rootRef.current.unmount();
        rootRef.current = null;
      }
    };
  }, [componentCode, data]);

  if (error) {
    return (
      <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 10, padding: "12px 16px", color: "#991B1B", fontSize: 13 }}>
        ⚠ Error al renderizar el componente: {error}
      </div>
    );
  }

  return (
    <div style={{ position: "relative", minHeight: 60 }}>
      {loading && (
        <div style={{ padding: "20px", textAlign: "center", color: "#667085", fontSize: 13 }}>
          Cargando visualización…
        </div>
      )}
      <div ref={containerRef} style={{ display: loading ? "none" : "block" }} />
    </div>
  );
};

// ── Dot animado azul (ejecutando con IA) ─────────────────────────────────────
const ExecutingDot = () => {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const t = setInterval(() => setVisible(v => !v), 400);
    return () => clearInterval(t);
  }, []);

  return (
    <span style={{
      display: "inline-block",
      width: 10,
      height: 10,
      borderRadius: "50%",
      background: visible ? "#1D4ED8" : "transparent",
      marginRight: 8,
      transition: "background 0.15s",
      flexShrink: 0,
    }} />
  );
};

// ── Dot animado rojo (grabación) ──────────────────────────────────────────────
const RecordingDot = () => {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const t = setInterval(() => setVisible(v => !v), 600);
    return () => clearInterval(t);
  }, []);

  return (
    <span style={{
      display: "inline-block",
      width: 10,
      height: 10,
      borderRadius: "50%",
      background: visible ? "#C8102E" : "transparent",
      marginRight: 8,
      transition: "background 0.15s",
      flexShrink: 0,
    }} />
  );
};

// ── Dot animado verde (replay) ────────────────────────────────────────────────
const ReplayingDot = () => {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const t = setInterval(() => setVisible(v => !v), 500);
    return () => clearInterval(t);
  }, []);

  return (
    <span style={{
      display: "inline-block",
      width: 10,
      height: 10,
      borderRadius: "50%",
      background: visible ? "#027A48" : "transparent",
      marginRight: 8,
      transition: "background 0.15s",
      flexShrink: 0,
    }} />
  );
};

// ── Estilos compartidos (FormNewModel + FormExecute) ──────────────────────────
const s = {
  title: {
    fontSize: "1.45rem",
    color: "#C8102E",
    margin: "0 0 22px 0",
    fontWeight: 700,
  },
  modelBadge: {
    display: "inline-block",
    background: "#FFF1F3",
    border: "1px solid #FECDD3",
    borderRadius: 8,
    padding: "4px 12px",
    fontSize: "0.9rem",
    fontWeight: 700,
    color: "#9F1239",
  },
  form: {
    display: "grid",
    gap: "18px",
  },
  label: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    fontSize: "0.95rem",
    color: "#344054",
    fontWeight: 600,
  },
  input: {
    padding: "12px 14px",
    borderRadius: "10px",
    border: "1px solid #D0D5DD",
    outline: "none",
    background: "#F9FAFB",
    fontSize: "1rem",
    color: "#1F2933",
  },
  btnRow: {
    display: "flex",
    gap: "10px",
    marginTop: "6px",
  },
  btnRecord: {
    flex: 1,
    padding: "12px 16px",
    borderRadius: "10px",
    border: "none",
    background: "#C8102E",
    color: "#fff",
    fontSize: "1rem",
    fontWeight: 700,
    cursor: "pointer",
    boxShadow: "0 8px 18px rgba(200,16,46,0.25)",
  },
  btnStop: {
    flex: 1,
    padding: "12px 16px",
    borderRadius: "10px",
    border: "none",
    background: "#EA580C",
    color: "#fff",
    fontSize: "1rem",
    fontWeight: 700,
    cursor: "pointer",
    boxShadow: "0 8px 18px rgba(234,88,12,0.25)",
  },
  btnPrimary: {
    flex: 1,
    padding: "12px 16px",
    borderRadius: "10px",
    border: "none",
    background: "#027A48",
    color: "#fff",
    fontSize: "1rem",
    fontWeight: 700,
    cursor: "pointer",
    boxShadow: "0 8px 18px rgba(2,122,72,0.22)",
  },
  btnSecondary: {
    flex: 1,
    padding: "12px 16px",
    borderRadius: "10px",
    border: "1px solid #D0D5DD",
    background: "#fff",
    color: "#344054",
    fontSize: "1rem",
    fontWeight: 600,
    cursor: "pointer",
  },
  error: {
    color: "#991B1B",
    background: "#FEE2E2",
    border: "1px solid #FECACA",
    borderRadius: "10px",
    padding: "10px 14px",
    fontSize: "0.88rem",
  },
  errorOrange: {
    color: "#7C2D12",
    background: "#FFF7ED",
    border: "1px solid #FED7AA",
    borderRadius: "10px",
    padding: "10px 14px",
    fontSize: "0.88rem",
  },
  recordingBadge: {
    display: "flex",
    alignItems: "center",
    background: "#FFF1F3",
    border: "1px solid #FECDD3",
    borderRadius: "10px",
    padding: "12px 14px",
    fontSize: "0.88rem",
    color: "#9F1239",
    fontWeight: 600,
  },
  replayingBadge: {
    display: "flex",
    alignItems: "center",
    background: "#F0FDF4",
    border: "1px solid #BBF7D0",
    borderRadius: "10px",
    padding: "12px 14px",
    fontSize: "0.88rem",
    color: "#14532D",
    fontWeight: 600,
  },
  successBadge: {
    background: "#ECFDF3",
    border: "1px solid #ABEFC6",
    borderRadius: "10px",
    padding: "12px 14px",
    fontSize: "0.88rem",
    color: "#027A48",
    fontWeight: 700,
  },
  resultBox: {
    background: "#ECFDF3",
    border: "1px solid #ABEFC6",
    borderRadius: "10px",
    padding: "14px 16px",
  },
  urlOrigenBox: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
    background: "#F9FAFB",
    border: "1px solid #EAECF0",
    borderRadius: "10px",
    padding: "10px 14px",
  },
  executingBadge: {
    display: "flex",
    alignItems: "center",
    background: "#EFF6FF",
    border: "1px solid #BFDBFE",
    borderRadius: "10px",
    padding: "12px 14px",
    fontSize: "0.88rem",
    color: "#1E40AF",
    fontWeight: 600,
  },
};

// ── Modal genérico ─────────────────────────────────────────────────────────────
const Modal = ({ isOpen, onClose, wide = false, children }) => {
  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(17, 24, 39, 0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "#ffffff",
          borderRadius: "18px",
          boxShadow: "0 24px 60px rgba(0,0,0,0.28)",
          padding: "30px",
          width: "100%",
          maxWidth: wide ? "780px" : "480px",
          position: "relative",
          fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif",
          color: "#1F2933",
          borderTop: "6px solid #C8102E",
          maxHeight: "90vh",
          overflowY: "auto",
        }}
      >
        <button
          onClick={onClose}
          style={{
            position: "absolute",
            top: "14px",
            right: "16px",
            background: "none",
            border: "none",
            fontSize: "24px",
            cursor: "pointer",
            color: "#98A2B3",
            lineHeight: 1,
          }}
          aria-label="Cerrar"
        >
          ×
        </button>

        {children}
      </div>
    </div>
  );
};

const formatDate = (d) => {
  if (!d) return "—";
  const date = new Date(d);
  if (isNaN(date)) return d;
  return date.toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

// ── Home ───────────────────────────────────────────────────────────────────────
const Home = ({ user, onLogout = () => {} }) => {
  const [modelos, setModelos]           = useState([]);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState(null);
  const [selected, setSelected]         = useState({});
  const [modalOpen, setModalOpen]       = useState(false);
  const [executeModalOpen, setExecuteModalOpen] = useState(false);
  const [executeTarget, setExecuteTarget]       = useState(null);

  const cargarModelos = () => {
    setLoading(true);
    setError(null);

    getModelos()
      .then((res) => setModelos(res.data.modelos || []))
      .catch((err) => {
        console.error("Error cargando modelos:", err);
        setError("No se pudieron cargar los modelos. ¿Está corriendo el backend?");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { cargarModelos(); }, []);

  const allSelected = modelos.length > 0 && modelos.every((r) => selected[r.nombre]);
  const anySelected = Object.values(selected).some(Boolean);

  const toggleAll = (checked) => {
    setSelected(
      checked
        ? Object.fromEntries(modelos.map((r) => [r.nombre, true]))
        : {}
    );
  };

  const toggleRow = (nombre, checked) => {
    setSelected((prev) => ({ ...prev, [nombre]: checked }));
  };

  const handleDelete = () => {
    const nombres = Object.entries(selected)
      .filter(([, v]) => v)
      .map(([k]) => k);
    alert(`Eliminar modelos: ${nombres.join(", ")}`);
  };

  const handleExecute = (row) => {
    setExecuteTarget(row);
    setExecuteModalOpen(true);
  };

  const tdBase = { padding: "15px 18px", verticalAlign: "middle" };

  return (
    <div style={styles.page}>
      <aside style={styles.sidebar}>
        <div>
          <div style={styles.logoBox}>
            <img src={logoArca} alt="Arca Continental" style={styles.logo} />
          </div>

          <div style={styles.sidebarMenu}>
            <div style={styles.menuItemActive}>Modelos</div>
            <div style={styles.menuItem}>Reportes</div>
            <div style={styles.menuItem}>
              <button
                type="button"
                onClick={() => typeof onLogout === "function" && onLogout()}
                style={styles.logoutButton}
              >
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main style={styles.main}>
        <header style={styles.header}>
          <div>
            <p style={styles.eyebrow}>Panel de administración</p>
            <h1 style={styles.title}>Modelos inteligentes</h1>
            <p style={styles.subtitle}>
              Crea, administra y ejecuta modelos para automatización comercial.
            </p>
          </div>

          <div style={styles.userCard}>
            <span style={styles.userAvatar}>
              {user?.email?.charAt(0)?.toUpperCase() || "A"}
            </span>
            <div>
              <p style={styles.userName}>Usuario</p>
              <p style={styles.userEmail}>{user?.email || "arca@continental.com"}</p>
            </div>
          </div>
        </header>

        <section style={styles.statsGrid}>
          <div style={styles.statCard}>
            <p style={styles.statLabel}>Modelos activos</p>
            <h3 style={styles.statValue}>{modelos.length}</h3>
          </div>
          <div style={styles.statCard}>
            <p style={styles.statLabel}>Seleccionados</p>
            <h3 style={styles.statValue}>
              {Object.values(selected).filter(Boolean).length}
            </h3>
          </div>
          <div style={styles.statCard}>
            <p style={styles.statLabel}>Estado</p>
            <h3 style={styles.statValueSmall}>
              {loading ? "Cargando" : "Operativo"}
            </h3>
          </div>
        </section>

        <section style={styles.contentCard}>
          <div style={styles.toolbar}>
            <div>
              <h2 style={styles.sectionTitle}>Listado de modelos</h2>
              <p style={styles.sectionSubtitle}>
                Administra los flujos de extracción y entrenamiento.
              </p>
            </div>

            <div style={styles.actions}>
              <button
                onClick={() => setModalOpen(true)}
                style={styles.primaryButton}
              >
                + Crear modelo
              </button>

              <button
                onClick={handleDelete}
                disabled={!anySelected}
                style={{
                  ...styles.deleteButton,
                  background: anySelected ? "#FEE2E2" : "#F9FAFB",
                  color: anySelected ? "#B42318" : "#98A2B3",
                  cursor: anySelected ? "pointer" : "not-allowed",
                }}
              >
                🗑 Eliminar modelo
              </button>
            </div>
          </div>

          {error && <div style={styles.error}>{error}</div>}

          <div style={styles.tableWrapper}>
            <table style={styles.table}>
              <colgroup>
                <col style={{ width: 48 }} />
                <col style={{ width: "25%" }} />
                <col />
                <col style={{ width: 170 }} />
                <col style={{ width: 130 }} />
              </colgroup>

              <thead style={styles.thead}>
                <tr>
                  <th style={styles.thCenter}>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(e) => toggleAll(e.target.checked)}
                      style={styles.checkbox}
                    />
                  </th>
                  {[
                    ["Nombre", "left"],
                    ["Descripción", "left"],
                    ["Fecha de creación", "left"],
                    ["", "center"],
                  ].map(([label, align], i) => (
                    <th key={i} style={{ ...styles.th, textAlign: align }}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} style={styles.emptyCell}>
                      Cargando modelos...
                    </td>
                  </tr>
                ) : modelos.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={styles.emptyCell}>
                      No hay modelos aún. Crea el primero.
                    </td>
                  </tr>
                ) : (
                  modelos.map((row) => (
                    <tr
                      key={row.nombre}
                      style={{
                        ...styles.tr,
                        background: selected[row.nombre] ? "#FFF1F3" : "#ffffff",
                      }}
                      onMouseEnter={(e) => {
                        if (!selected[row.nombre])
                          e.currentTarget.style.background = "#F9FAFB";
                      }}
                      onMouseLeave={(e) => {
                        if (!selected[row.nombre])
                          e.currentTarget.style.background = "#ffffff";
                      }}
                    >
                      <td style={{ ...tdBase, textAlign: "center" }}>
                        <input
                          type="checkbox"
                          checked={!!selected[row.nombre]}
                          onChange={(e) => toggleRow(row.nombre, e.target.checked)}
                          style={styles.checkbox}
                        />
                      </td>
                      <td style={tdBase}>
                        <span style={styles.modelName}>{row.nombre}</span>
                      </td>
                      <td style={{ ...tdBase, color: "#667085" }}>
                        {row.descripcion}
                      </td>
                      <td style={styles.dateCell}>{formatDate(row.creado_en)}</td>
                      <td style={{ ...tdBase, textAlign: "center" }}>
                        <button
                          onClick={() => handleExecute(row)}
                          style={styles.executeButton}
                        >
                          ▶ Ejecutar
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Modal: Crear modelo */}
        <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
          <FormNewModel
            onClose={() => setModalOpen(false)}
            onSuccess={cargarModelos}
          />
        </Modal>

        {/* Modal: Ejecutar modelo */}
        <Modal
          isOpen={executeModalOpen}
          wide={true}
          onClose={() => {
            setExecuteModalOpen(false);
            setExecuteTarget(null);
          }}
        >
          {executeTarget && (
            <FormExecute
              modelo={executeTarget}
              onClose={() => {
                setExecuteModalOpen(false);
                setExecuteTarget(null);
              }}
              onSuccess={cargarModelos}
            />
          )}
        </Modal>
      </main>
    </div>
  );
};

// ── Estilos globales de Home ───────────────────────────────────────────────────
const styles = {
  page: {
    display: "flex",
    minHeight: "100vh",
    background: "#F3F4F6",
    fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif",
    color: "#1F2933",
  },
  sidebar: {
    width: 250,
    background: "linear-gradient(180deg, #8B0000 0%, #C8102E 55%, #A0001C 100%)",
    color: "#ffffff",
    padding: "26px 20px",
    boxSizing: "border-box",
    boxShadow: "8px 0 28px rgba(0,0,0,0.12)",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
  },
  logoBox: {
    background: "#ffffff",
    borderRadius: 16,
    padding: 16,
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 32,
  },
  logo: { width: 165, maxWidth: "100%", objectFit: "contain" },
  sidebarMenu: { display: "grid", gap: 10 },
  menuItemActive: {
    padding: "13px 14px",
    borderRadius: 12,
    background: "rgba(255,255,255,0.18)",
    fontWeight: 700,
    border: "1px solid rgba(255,255,255,0.22)",
  },
  menuItem: {
    padding: "13px 14px",
    borderRadius: 12,
    color: "rgba(255,255,255,0.78)",
    fontWeight: 500,
  },
  main: { flex: 1, padding: "32px", boxSizing: "border-box" },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 20,
    marginBottom: 24,
  },
  eyebrow: {
    margin: 0,
    color: "#C8102E",
    fontSize: 13,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.08em",
  },
  title: { margin: "6px 0 6px", fontSize: 30, fontWeight: 800, color: "#111827" },
  subtitle: { margin: 0, color: "#667085", fontSize: 15 },
  userCard: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    background: "#ffffff",
    padding: "12px 16px",
    borderRadius: 16,
    boxShadow: "0 8px 22px rgba(16, 24, 40, 0.08)",
    border: "1px solid #EAECF0",
  },
  userAvatar: {
    width: 38,
    height: 38,
    borderRadius: "50%",
    background: "#C8102E",
    color: "#ffffff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 800,
  },
  userName: { margin: 0, fontSize: 13, fontWeight: 700, color: "#344054" },
  userEmail: { margin: 0, fontSize: 12, color: "#98A2B3" },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 16,
    marginBottom: 24,
  },
  statCard: {
    background: "#ffffff",
    borderRadius: 18,
    padding: "20px 22px",
    border: "1px solid #EAECF0",
    boxShadow: "0 8px 22px rgba(16, 24, 40, 0.06)",
  },
  statLabel: { margin: 0, color: "#667085", fontSize: 13, fontWeight: 600 },
  statValue: { margin: "8px 0 0", color: "#C8102E", fontSize: 30, fontWeight: 800 },
  statValueSmall: { margin: "12px 0 0", color: "#027A48", fontSize: 22, fontWeight: 800 },
  contentCard: {
    background: "#ffffff",
    borderRadius: 20,
    padding: 22,
    border: "1px solid #EAECF0",
    boxShadow: "0 10px 28px rgba(16, 24, 40, 0.08)",
  },
  toolbar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 16,
    marginBottom: 18,
  },
  sectionTitle: { margin: 0, color: "#111827", fontSize: 20, fontWeight: 800 },
  sectionSubtitle: { margin: "4px 0 0", color: "#667085", fontSize: 14 },
  actions: { display: "flex", gap: 10 },
  primaryButton: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    background: "#C8102E",
    color: "#ffffff",
    border: "none",
    borderRadius: 10,
    padding: "10px 18px",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
    boxShadow: "0 8px 18px rgba(200, 16, 46, 0.28)",
  },
  deleteButton: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    border: "1px solid #FECACA",
    borderRadius: 10,
    padding: "10px 18px",
    fontSize: 14,
    fontWeight: 700,
    transition: "all 0.15s",
  },
  error: {
    background: "#FEE2E2",
    border: "1px solid #FECACA",
    borderRadius: 10,
    padding: "12px 16px",
    marginBottom: "1rem",
    color: "#991B1B",
    fontSize: 14,
  },
  tableWrapper: {
    border: "1px solid #EAECF0",
    borderRadius: 14,
    overflow: "hidden",
    background: "#ffffff",
  },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 14 },
  thead: { background: "#F9FAFB" },
  thCenter: {
    padding: "12px 18px",
    borderBottom: "1px solid #EAECF0",
    textAlign: "center",
  },
  th: {
    padding: "12px 18px",
    fontWeight: 700,
    fontSize: 13,
    color: "#667085",
    borderBottom: "1px solid #EAECF0",
  },
  checkbox: { accentColor: "#C8102E", cursor: "pointer" },
  tr: { borderBottom: "1px solid #F2F4F7", transition: "background 0.15s" },
  modelName: { fontWeight: 700, color: "#111827" },
  dateCell: {
    padding: "15px 18px",
    color: "#98A2B3",
    fontSize: 13,
    whiteSpace: "nowrap",
  },
  executeButton: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    background: "#ECFDF3",
    color: "#027A48",
    border: "1px solid #ABEFC6",
    borderRadius: 8,
    padding: "7px 13px",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
  },
  emptyCell: {
    padding: "3.5rem",
    textAlign: "center",
    color: "#98A2B3",
    fontSize: 14,
  },
  logoutButton: {
    width: "100%",
    padding: "13px 14px",
    borderRadius: 12,
    border: "1px solid rgba(255,255,255,0.28)",
    background: "rgba(255,255,255,0.12)",
    color: "#ffffff",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
    textAlign: "center",
    transition: "all 0.15s",
  },
};

export default Home;
