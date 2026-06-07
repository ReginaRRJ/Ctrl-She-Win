import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import * as React from "react";
import * as ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App.jsx";

// Exponer React y ReactDOM en window para que DynamicVisualizer
// pueda montar componentes generados dinámicamente con Babel Standalone
window.React = React;
window.ReactDOM = ReactDOM;

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
