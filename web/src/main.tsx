import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { MiniDex } from "./MiniDex";
import { Pet } from "./Pet";
import "@fontsource/unbounded/500.css";
import "@fontsource/unbounded/700.css";
import "@fontsource/unbounded/800.css";
import "@fontsource/outfit/400.css";
import "@fontsource/outfit/600.css";
import "@fontsource/outfit/800.css";
import "./styles.css";

// Sem o menu do navegador; o app tem o próprio nas boxes.
window.addEventListener("contextmenu", (event) => {
  if (!(event.target as Element).closest("input")) event.preventDefault();
});

// A mesma interface serve a janela principal e a Mini Pokédex.
const query = new URLSearchParams(location.search);
const mini = query.has("mini");
const pet = query.has("pet");
document.documentElement.classList.toggle("pet", pet);
document.documentElement.classList.toggle("mini", mini);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {pet ? <Pet /> : mini ? <MiniDex /> : <App />}
  </StrictMode>,
);
