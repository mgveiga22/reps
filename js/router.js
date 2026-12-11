// Tiny hash router. Hash routing also works on GitHub Pages project sites.
export const TAB_IDS = ['home', 'workouts', 'progress', 'settings'];
export const ROUTES = [...TAB_IDS, 'session'];

export function currentRoute() {
  const match = location.hash.match(/^#\/([a-z]+)/);
  return ROUTES.includes(match?.[1]) ? match[1] : 'home';
}

export function navigate(route) {
  if (!ROUTES.includes(route)) return;
  if (location.hash === `#/${route}`) {
    window.dispatchEvent(new Event('reps:render'));
    return;
  }
  location.hash = `#/${route}`;
}
