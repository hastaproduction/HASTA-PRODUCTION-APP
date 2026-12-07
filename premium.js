/* HASTA PRODUCTION — lancement rapide et léger */
(() => {
  const splash = document.getElementById("hpSplash");
  if (!splash) return;

  let hidden = false;
  const hide = () => {
    if (hidden) return;
    hidden = true;
    splash.classList.add("is-hidden");
  };

  // Ne pas attendre le chargement de toutes les images ou de la vidéo.
  window.setTimeout(hide, 1100);
  window.addEventListener("load", () => window.setTimeout(hide, 350), { once: true });
})();
