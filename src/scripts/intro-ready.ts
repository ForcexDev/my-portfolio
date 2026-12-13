// The aperture reveals the page before it finishes. Wait for actual removal
// (including Escape and the inline timeout) before starting competing effects.
export const introDone = new Promise<void>((resolve) => {
  const loader = document.getElementById("orbital-loader");
  if (!loader) return resolve();
  const observer = new MutationObserver(() => {
    if (loader.isConnected) return;
    observer.disconnect();
    resolve();
  });
  observer.observe(document.body, { childList: true });
});
