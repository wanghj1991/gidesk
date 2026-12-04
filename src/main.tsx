import React from "react";
import ReactDOM from "react-dom/client";
import "./lib/monaco";
import "./styles.css";
import { applyTheme, loadSettings } from "./lib/theme";
import App from "./App";

applyTheme(loadSettings().theme);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
