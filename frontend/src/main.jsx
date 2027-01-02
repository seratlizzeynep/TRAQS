import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./auth.jsx";
import { I18nProvider } from "./i18n.jsx";
import "@fontsource/dejavu-serif/700.css"; // the module numbers
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/fraunces/400.css";
import "@fontsource/fraunces/500.css";
import "@fontsource/fraunces/600.css";
import "@fontsource/cormorant-garamond/500.css"; // the home page
import "@fontsource/cormorant-garamond/500-italic.css";
import "@fontsource/cormorant-garamond/600.css";
import "@fontsource/cormorant-garamond/700.css";
import "./tokens.css";
import "./styles.css";
import "./shell.css";
import "./home.css";
import "./workspace.css";
import "./fixes.css";
import { pickRow } from "./rowPick.js";
import { applyTheme, rememberedTheme } from "./theme.js";

applyTheme(rememberedTheme());
document.addEventListener("click", pickRow);

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <I18nProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </I18nProvider>
    </BrowserRouter>
  </React.StrictMode>
);
