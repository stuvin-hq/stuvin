/**
 * packages/db/prisma/seed-blog.ts
 *
 * Idempotent Blog CMS CLI seed entrypoint for STUVIN public blog (50 bilingual articles).
 *
 * Usage:
 *   pnpm --filter @stuvin/db db:seed:blog
 */

import { prisma } from '../src/index.js'
import { seedBlog, ALL_BLOG_ARTICLES } from '../src/blog-seed-data/seed-blog-runner.js'

export { seedBlog, ALL_BLOG_ARTICLES }

if (process.argv[1]?.endsWith('seed-blog.ts')) {
  seedBlog()
    .catch((e) => {
      console.error('❌ Blog seed failed:', e)
      process.exit(1)
    })
    .finally(async () => {
      await prisma.$disconnect()
    })
}
