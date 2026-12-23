/** Name, logo and colours live here and nowhere else. */
export const brand = {
  name: { en: 'QA Platform', ar: 'منصة الجودة' },
  tagline: {
    en: 'A QA teammate that shows its evidence.',
    ar: 'زميل اختبار يوريك الدليل.',
  },
  repoUrl: 'https://github.com/heyamalnowaiser/qa-platform',
  logoSvg:
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" focusable="false"><rect width="32" height="32" rx="8" fill="var(--accent)"/><path d="M8 17l5 5 11-12" fill="none" stroke="var(--accent-ink)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="23" r="2.4" fill="var(--saffron-mark)"/></svg>',
  colors: {
    light: {
      bg: '#F5F1E8', surface: '#FFFCF5', sunken: '#ECE6D8', ink: '#14282B', muted: '#4F6164', line: '#D6CDB9',
      accent: '#0E5A5E', 'accent-ink': '#FFFFFF', saffron: '#8F4E0F', 'saffron-mark': '#E0A04A',
      passed: '#17603D', failed: '#A12A1A', inconclusive: '#6E5200', blocked: '#42467A', focus: '#1456C8',
    },
    dark: {
      bg: '#0E191B', surface: '#152427', sunken: '#0A1315', ink: '#EFE9DC', muted: '#A9B8B8', line: '#2C4145',
      accent: '#74D3CB', 'accent-ink': '#05272A', saffron: '#F0B866', 'saffron-mark': '#E0A04A',
      passed: '#74DBA4', failed: '#FFA08C', inconclusive: '#F2C961', blocked: '#B9BDF5', focus: '#9CC2FF',
    },
  },
} as const;

export type Theme = keyof typeof brand.colors;

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  for (const [key, value] of Object.entries(brand.colors[theme])) root.style.setProperty(`--${key}`, value);
}
