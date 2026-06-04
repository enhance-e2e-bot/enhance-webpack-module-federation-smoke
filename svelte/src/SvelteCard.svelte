<script>
  import { onMount } from "svelte";
  import { svelteCopy } from "./copy.js";

  export let backendOrigin;

  let profile = "loading svelte backend";
  let shadowBackend = "loading svelte shadow";
  let active = true;

  onMount(() => {
    async function loadBackend() {
      const [profileResponse, shadowResponse] = await Promise.all([
        fetch(`${backendOrigin}/api/svelte-profile`),
        fetch(`${backendOrigin}/api/svelte-shadow`),
      ]);
      const [profilePayload, shadowPayload] = await Promise.all([profileResponse.json(), shadowResponse.json()]);
      if (!active) return;
      profile = profilePayload.label;
      shadowBackend = shadowPayload.label;
    }

    void loadBackend();

    return () => {
      active = false;
    };
  });
</script>

<section class="svelte-remote-panel" id="mf-svelte-panel">
  <h2 id="mf-svelte-heading">{svelteCopy.heading}</h2>
  <button class="action" data-testid="mf-svelte-action" id="mf-svelte-action">{svelteCopy.action}</button>
  <p class="data-row" id="mf-svelte-backend-profile">{profile}</p>
  <button class="action" data-testid="mf-svelte-shadow-action" id="mf-svelte-shadow-action">{svelteCopy.shadowAction}</button>
  <p class="data-row" id="mf-svelte-shadow-backend">{shadowBackend}</p>
</section>

<style>
  .svelte-remote-panel {
    background: #ffffff;
    border: 2px solid #7d6247;
    border-radius: 8px;
    display: grid;
    gap: 12px;
    padding: 14px;
  }

  .svelte-remote-panel .action {
    background: #73563e;
    border: 0;
    border-radius: 6px;
    color: white;
    cursor: pointer;
    font: inherit;
    min-height: 38px;
    padding: 0 12px;
  }

  .svelte-remote-panel .data-row {
    background: #f3eee7;
    border-radius: 6px;
    margin: 0;
    padding: 10px 12px;
  }
</style>
