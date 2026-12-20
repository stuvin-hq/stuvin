export interface ArticleSection {
  heading: string
  paragraphs: string[]
  bullets?: string[]
  quote?: string
}

export interface LocalizedArticleContent {
  title: string
  excerpt: string
  seoTitle: string
  seoDescription: string
  sections: ArticleSection[]
}

export interface BlogArticleSeed {
  slug: string
  categorySlug: 'quan-tri-studio' | 'tang-truong-giu-chan' | 'huong-dan-stuvin'
  featuredImage: string
  featuredImageAltVi: string
  isFeatured?: boolean
  daysAgo: number
  tags: string[]
  vi: LocalizedArticleContent
  en: LocalizedArticleContent
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function buildTipTapDoc(sections: ArticleSection[]) {
  const content: Array<Record<string, unknown>> = []

  for (const section of sections) {
    content.push({
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: section.heading }],
    })

    for (const p of section.paragraphs) {
      content.push({
        type: 'paragraph',
        content: [{ type: 'text', text: p }],
      })
    }

    if (section.bullets && section.bullets.length > 0) {
      content.push({
        type: 'bulletList',
        content: section.bullets.map((item) => ({
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: item }],
            },
          ],
        })),
      })
    }

    if (section.quote) {
      content.push({
        type: 'blockquote',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: section.quote }],
          },
        ],
      })
    }
  }

  return { type: 'doc', content }
}

export function buildContentHtml(sections: ArticleSection[]): string {
  const parts: string[] = []

  for (const section of sections) {
    parts.push(`<h2>${escapeHtml(section.heading)}</h2>`)
    for (const p of section.paragraphs) {
      parts.push(`<p>${escapeHtml(p)}</p>`)
    }
    if (section.bullets && section.bullets.length > 0) {
      const items = section.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')
      parts.push(`<ul>${items}</ul>`)
    }
    if (section.quote) {
      parts.push(`<blockquote><p>${escapeHtml(section.quote)}</p></blockquote>`)
    }
  }

  return parts.join('\n')
}

export function estimateReadingTimeMinutes(sections: ArticleSection[]): number {
  const words = sections
    .flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? []), s.quote ?? ''])
    .join(' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length

  return Math.max(4, Math.min(9, Math.ceil(words / 180) + 2))
}
