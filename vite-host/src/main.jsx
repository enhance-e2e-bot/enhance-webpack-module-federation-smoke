import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

const rootElement = document.getElementById("root");
const root = globalThis.__viteModuleFederationHostRoot ?? createRoot(rootElement);
globalThis.__viteModuleFederationHostRoot = root;
root.render(<App />);
