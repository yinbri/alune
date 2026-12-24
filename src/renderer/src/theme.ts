const root = document.documentElement
const dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches)

const matchWindow = (theme: 'system' | 'light' | 'dark') => void window.companion.windowTheme(theme).then((glass) => root.classList.toggle('glass', glass))

/** Follows Windows until you pick light or dark yourself. */
export function startTheme(): void {
  const saved = localStorage.getItem('theme')
  if (saved === 'light' || saved === 'dark') root.dataset.theme = saved
  matchWindow(saved === 'light' || saved === 'dark' ? saved : 'system')
}
export function toggleTheme(): void {
  const next = dark() ? 'light' : 'dark'
  // Without this every color fades at its own speed and the switch smears.
  root.classList.add('switching')
  root.dataset.theme = next
  localStorage.setItem('theme', next)
  matchWindow(next)
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('switching')))
}
