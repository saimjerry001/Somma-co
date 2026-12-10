/* ===== Live chat settings — fill ONE of these and the chat bubble appears on every page =====
   GoHighLevel chat widget: Sites > Chat Widget > Get code  -> copy the data-widget-id value
   Tawk.to:                 Administration > Chat Widget     -> copy the part after embed.tawk.to/  (e.g. 65ab12.../1hk...)
*/
const CHAT = {
  ghlWidgetId: "",
  tawkId: ""
};
/* ========================================================================================== */
(function () {
  function load() {
    var s = document.createElement("script");
    s.async = true;
    if (CHAT.ghlWidgetId) {
      s.src = "https://widgets.leadconnectorhq.com/loader.js";
      s.setAttribute("data-resources-url", "https://widgets.leadconnectorhq.com/chat-widget/loader.js");
      s.setAttribute("data-widget-id", CHAT.ghlWidgetId);
    } else if (CHAT.tawkId) {
      s.src = "https://embed.tawk.to/" + CHAT.tawkId;
      s.charset = "UTF-8";
      s.setAttribute("crossorigin", "*");
    } else return;
    document.body.appendChild(s);
  }
  // load after the page is ready so the site itself stays fast
  if (document.readyState === "complete") setTimeout(load, 1500);
  else window.addEventListener("load", function () { setTimeout(load, 1500); });
})();
