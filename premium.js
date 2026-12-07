/* HASTA PRODUCTION — lancement premium */
(() => {
  const splash = document.getElementById("hpSplash");
  if (!splash) return;
  const hide = () => splash.classList.add("is-hidden");
  if (document.readyState === "complete") {
    window.setTimeout(hide, 1100);
  } else {
    window.addEventListener("load", () => window.setTimeout(hide, 650), {once:true});
  }
  window.setTimeout(hide, 2600);
})();
