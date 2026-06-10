import { mount, unmount } from "svelte";
import SvelteCard from "./SvelteCard.svelte";

const customElementName = "mf-svelte-card";
const mountedRecords = globalThis.__enhanceMfSvelteMountedRecords ?? new Set();
globalThis.__enhanceMfSvelteMountedRecords = mountedRecords;

function renderSvelteRecord(record) {
  if (record.app) unmount(record.app);
  record.element.shadowRoot.replaceChildren();
  record.app = mount(SvelteCard, {
    target: record.element.shadowRoot,
    props: { backendOrigin: record.backendOrigin },
  });
}

function defineSvelteCard() {
  if (customElements.get(customElementName)) return;

  class SvelteCardElement extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
    }

    connectedCallback() {
      this.record = {
        app: null,
        backendOrigin: this.getAttribute("backend-origin"),
        element: this,
      };
      mountedRecords.add(this.record);
      renderSvelteRecord(this.record);
    }

    disconnectedCallback() {
      if (!this.record) return;
      if (this.record.app) unmount(this.record.app);
      mountedRecords.delete(this.record);
      this.record = null;
    }
  }

  customElements.define(customElementName, SvelteCardElement);
}

export function mountSvelteIsland(target, { backendOrigin }) {
  if (!target) throw new Error("svelte federation mount target missing");
  defineSvelteCard();

  target.replaceChildren();
  const element = document.createElement(customElementName);
  element.id = "mf-svelte-shadow-host";
  element.setAttribute("backend-origin", backendOrigin);
  target.append(element);

  return () => {
    target.replaceChildren();
  };
}

const hot = import.meta.webpackHot;

if (hot) {
  const rerenderMountedRecords = () => {
    for (const record of mountedRecords) renderSvelteRecord(record);
  };

  hot.accept();
  hot.accept(["./copy.js", "./SvelteCard.svelte"], rerenderMountedRecords);
  rerenderMountedRecords();
}
