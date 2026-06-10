import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";

const root = createRoot(document.querySelector("#root"));

function render() {
  root.render(<App />);
}

render();

if (module.hot) {
  module.hot.accept("./App.jsx", render);
}
