import { vanillaCopy } from "./copy.js";
import "./styles.css";

const mountedRecords = globalThis.__enhanceMfVanillaMountedRecords ?? new Set();
globalThis.__enhanceMfVanillaMountedRecords = mountedRecords;
const customElementName = "mf-vanilla-card";

function defineVanillaCard() {
  if (customElements.get(customElementName)) return;

  class VanillaCard extends HTMLElement {
    static observedAttributes = ["action", "backend-origin"];

    constructor() {
      super();
      this.attachShadow({ mode: "open" });
    }

    connectedCallback() {
      this.render();
      void this.loadBackend();
    }

    attributeChangedCallback() {
      this.render();
      void this.loadBackend();
    }

    render() {
      const action = this.getAttribute("action") || "";
      this.shadowRoot.replaceChildren();

      const style = document.createElement("style");
      style.textContent = `
        :host {
          display: block;
        }
        .shadow-card {
          border: 1px solid #8ba0b4;
          border-radius: 6px;
          display: grid;
          gap: 8px;
          padding: 10px;
        }
        button {
          background: #2f6f6d;
          border: 0;
          border-radius: 6px;
          color: white;
          cursor: pointer;
          font: inherit;
          min-height: 36px;
          padding: 0 12px;
        }
        p {
          background: #edf4f5;
          border-radius: 6px;
          margin: 0;
          padding: 8px 10px;
        }
      `;

      const card = document.createElement("div");
      card.className = "shadow-card";

      const button = document.createElement("button");
      button.id = "mf-vanilla-shadow-action";
      button.dataset.testid = "mf-vanilla-shadow-action";
      button.textContent = action;

      const backend = document.createElement("p");
      backend.id = "mf-vanilla-shadow-backend";
      backend.textContent = this.backendLabel || "loading vanilla shadow";

      card.append(button, backend);
      this.shadowRoot.append(style, card);
    }

    async loadBackend() {
      const backendOrigin = this.getAttribute("backend-origin");
      if (!backendOrigin) return;
      const response = await fetch(`${backendOrigin}/api/vanilla-shadow`);
      const payload = await response.json();
      this.backendLabel = payload.label;
      this.render();
    }
  }

  customElements.define(customElementName, VanillaCard);
}

async function loadBackend(record) {
  const profile = record.section.querySelector("#mf-vanilla-backend-profile");
  const response = await fetch(`${record.backendOrigin}/api/vanilla-profile`);
  const payload = await response.json();
  profile.textContent = payload.label;
}

function renderRecord(record) {
  record.target.replaceChildren();

  const section = document.createElement("section");
  section.className = "vanilla-remote-panel";
  section.id = "mf-vanilla-panel";

  const heading = document.createElement("h2");
  heading.id = "mf-vanilla-heading";
  heading.textContent = vanillaCopy.heading;

  const action = document.createElement("button");
  action.className = "action";
  action.id = "mf-vanilla-action";
  action.dataset.testid = "mf-vanilla-action";
  action.textContent = vanillaCopy.action;

  const profile = document.createElement("p");
  profile.className = "data-row";
  profile.id = "mf-vanilla-backend-profile";
  profile.textContent = record.profileText || "loading vanilla backend";

  const card = document.createElement(customElementName);
  card.id = "mf-vanilla-shadow-host";
  card.setAttribute("action", vanillaCopy.shadowAction);
  card.setAttribute("backend-origin", record.backendOrigin);

  section.append(heading, action, profile, card);
  record.section = section;
  record.target.append(section);
  void loadBackend(record);
}

export function mountVanillaIsland(target, { backendOrigin }) {
  if (!target) throw new Error("vanilla federation mount target missing");
  defineVanillaCard();

  const record = { backendOrigin, section: null, target };
  mountedRecords.add(record);
  renderRecord(record);

  return () => {
    mountedRecords.delete(record);
    target.replaceChildren();
  };
}

const hot = import.meta.webpackHot;

if (hot) {
  const rerenderMountedRecords = () => {
    for (const record of mountedRecords) renderRecord(record);
  };

  hot.accept();
  hot.accept("./copy.js", rerenderMountedRecords);
  hot.accept("./styles.css", rerenderMountedRecords);
  rerenderMountedRecords();
}
