import { createApp, h, onBeforeUnmount, onMounted, ref } from "vue";
import { vueCopy } from "./copy.js";
import stylesText from "./styles.css?raw";

const customElementName = "mf-vue-card";
const mountedRecords = globalThis.__enhanceMfVueMountedRecords ?? new Set();
globalThis.__enhanceMfVueMountedRecords = mountedRecords;

function createVueApp(record) {
  return createApp({
    setup() {
      const profile = ref("loading vue backend");
      const shadowBackend = ref("loading vue shadow");
      let active = true;

      async function loadBackend() {
        const [profileResponse, shadowResponse] = await Promise.all([
          fetch(`${record.backendOrigin}/api/vue-profile`),
          fetch(`${record.backendOrigin}/api/vue-shadow`),
        ]);
        const [profilePayload, shadowPayload] = await Promise.all([profileResponse.json(), shadowResponse.json()]);
        if (!active) return;
        profile.value = profilePayload.label;
        shadowBackend.value = shadowPayload.label;
      }

      onMounted(() => {
        void loadBackend();
      });
      onBeforeUnmount(() => {
        active = false;
      });

      return () =>
        h("section", { class: "vue-remote-panel", id: "mf-vue-panel" }, [
          h("h2", { id: "mf-vue-heading" }, vueCopy.heading),
          h("button", { class: "action", "data-testid": "mf-vue-action", id: "mf-vue-action" }, vueCopy.action),
          h("p", { class: "data-row", id: "mf-vue-backend-profile" }, profile.value),
          h("button", { class: "action", "data-testid": "mf-vue-shadow-action", id: "mf-vue-shadow-action" }, vueCopy.shadowAction),
          h("p", { class: "data-row", id: "mf-vue-shadow-backend" }, shadowBackend.value),
        ]);
    },
  });
}

function renderVueRecord(record) {
  record.app?.unmount();
  record.element.shadowRoot.replaceChildren();

  const style = document.createElement("style");
  style.textContent = stylesText;
  const mount = document.createElement("div");

  record.element.shadowRoot.append(style, mount);
  record.app = createVueApp(record);
  record.app.mount(mount);
}

function defineVueCard() {
  if (customElements.get(customElementName)) return;

  class VueCard extends HTMLElement {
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
      renderVueRecord(this.record);
    }

    disconnectedCallback() {
      if (!this.record) return;
      this.record.app?.unmount();
      mountedRecords.delete(this.record);
      this.record = null;
    }
  }

  customElements.define(customElementName, VueCard);
}

export function mountVueIsland(target, { backendOrigin }) {
  if (!target) throw new Error("vue federation mount target missing");
  defineVueCard();

  target.replaceChildren();
  const element = document.createElement(customElementName);
  element.id = "mf-vue-shadow-host";
  element.setAttribute("backend-origin", backendOrigin);
  target.append(element);

  return () => {
    target.replaceChildren();
  };
}

const hot = import.meta.webpackHot;

if (hot) {
  const rerenderMountedRecords = () => {
    for (const record of mountedRecords) renderVueRecord(record);
  };

  hot.accept();
  hot.accept(["./copy.js", "./styles.css?raw"], rerenderMountedRecords);
  rerenderMountedRecords();
}
