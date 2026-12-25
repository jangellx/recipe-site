// The first visit gets this page. It installs the demo, which then answers for every page.
(async () => {
  const say = (text) => { document.getElementById("status").textContent = text; };
  if (!navigator.serviceWorker) return say("This browser can’t run the demo. Private windows in some browsers don’t allow it, so try an ordinary one.");
  try {
    await navigator.serviceWorker.register("sw.js", { scope: document.baseURI, updateViaCache: "none" });
    await navigator.serviceWorker.ready;
  } catch (e) {
    return say(`The demo couldn’t be set up: ${e.message}`);
  }
  // Reloading should bring up the demo. If it doesn't, don't go around in circles.
  const tries = Number(sessionStorage.getItem("tries") ?? 0);
  if (tries >= 3) {
    sessionStorage.removeItem("tries");
    return say("The demo is set up, but this browser isn’t using it. Close this tab and open the page again.");
  }
  sessionStorage.setItem("tries", tries + 1);
  location.reload();
})();
