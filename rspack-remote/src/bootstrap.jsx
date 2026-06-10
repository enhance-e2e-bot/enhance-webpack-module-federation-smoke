import React from "react";
import { createRoot } from "react-dom/client";
import RemotePanel from "./RemotePanel.jsx";

const root = createRoot(document.querySelector("#root"));

function render() {
  root.render(<RemotePanel />);
}

render();

if (module.hot) {
  module.hot.accept("./RemotePanel.jsx", render);
}
