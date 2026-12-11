// Tiny hash router. Hash routing also works on GitHub Pages project sites.
export const TAB_IDS = ['home', 'workouts', 'habits', 'profile'];

export function currentTab() {
  const match = location.hash.match(/^#\/([a-z]+)/);
  return TAB_IDS.includes(match?.[1]) ? match[1] : 'home';
}

export function navigate(tab) {
  if (!TAB_IDS.includes(tab)) return;
  if (location.hash === `#/${tab}`) {
    window.dispatchEvent(new Event('reps:render'));
    return;
  }
  location.hash = `#/${tab}`;
}
