/** A full page load, not a router push: it drops all state from the other side of the lock. */
export function loadPage(path: "/" | "/login"): void {
  window.location.assign(path);
}
