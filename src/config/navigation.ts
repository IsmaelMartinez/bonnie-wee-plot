import { BookOpen, Grid3X3, PenLine, Sun, type LucideIcon } from 'lucide-react'

export interface NavPage {
  href: string
  label: string
}

export interface NavSection extends NavPage {
  icon: LucideIcon
  /** Pages in the section, shown as tabs. The first is the section's landing page. */
  pages: NavPage[]
}

/** The app's four sections. Settings sits apart, behind the gear icon. */
export const NAV_SECTIONS: NavSection[] = [
  {
    href: '/',
    label: 'Today',
    icon: Sun,
    pages: [
      { href: '/', label: 'Today' },
      { href: '/this-month', label: 'This Month' },
    ],
  },
  {
    href: '/allotment',
    label: 'Plot',
    icon: Grid3X3,
    pages: [
      { href: '/allotment', label: 'Beds' },
      { href: '/seeds', label: 'Seeds' },
      { href: '/compost', label: 'Compost' },
    ],
  },
  {
    href: '/log',
    label: 'Log',
    icon: PenLine,
    pages: [
      { href: '/log', label: 'Quick Log' },
      { href: '/season-review', label: 'Season Review' },
    ],
  },
  {
    href: '/plants',
    label: 'Guide',
    icon: BookOpen,
    pages: [
      { href: '/plants', label: 'Plants' },
      { href: '/preserving', label: 'Preserving' },
    ],
  },
]

/** True when `pathname` is the page or sits beneath it (/plants/kale is in /plants). */
export function isPageActive(href: string, pathname: string): boolean {
  return pathname === href || (href !== '/' && pathname.startsWith(`${href}/`))
}

export function findSection(pathname: string): NavSection | undefined {
  return NAV_SECTIONS.find(s => s.pages.some(p => isPageActive(p.href, pathname)))
}
