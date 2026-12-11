(function () {
  var script = document.currentScript;
  if (!script) return;

  var agentId = script.getAttribute("data-agent-id");
  if (!agentId) {
    console.error("[Harness VCard RAG Widget] Falta data-agent-id en el <script>.");
    return;
  }

  var origin = new URL(script.src).origin;
  var color = script.getAttribute("data-color") || "#2563eb";
  var title = script.getAttribute("data-title") || "Asistente";

  var isOpen = false;

  var btn = document.createElement("button");
  btn.type = "button";
  btn.setAttribute("aria-label", title);
  btn.style.cssText = [
    "position:fixed",
    "bottom:20px",
    "right:20px",
    "width:56px",
    "height:56px",
    "border-radius:9999px",
    "border:none",
    "background:" + color,
    "color:#fff",
    "font-size:24px",
    "cursor:pointer",
    "box-shadow:0 10px 25px rgba(0,0,0,0.2)",
    "z-index:2147483647",
    "display:flex",
    "align-items:center",
    "justify-content:center"
  ].join(";");
  btn.innerHTML = "&#128172;";

  var box = document.createElement("div");
  box.style.cssText = [
    "position:fixed",
    "bottom:88px",
    "right:20px",
    "width:370px",
    "max-width:calc(100vw - 32px)",
    "height:540px",
    "max-height:calc(100vh - 110px)",
    "border-radius:16px",
    "overflow:hidden",
    "box-shadow:0 20px 45px rgba(0,0,0,0.25)",
    "background:#fff",
    "z-index:2147483647",
    "display:none"
  ].join(";");

  var iframe = document.createElement("iframe");
  iframe.src = origin + "/embed/" + encodeURIComponent(agentId);
  iframe.style.cssText = "width:100%;height:100%;border:0;";
  iframe.setAttribute("title", title);
  box.appendChild(iframe);

  btn.addEventListener("click", function () {
    isOpen = !isOpen;
    box.style.display = isOpen ? "block" : "none";
    btn.innerHTML = isOpen ? "&#10005;" : "&#128172;";
  });

  document.body.appendChild(box);
  document.body.appendChild(btn);
})();
