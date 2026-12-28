import { NextResponse } from 'next/server'
import { prisma } from '@stuvin/db'
import { getRedisClient } from '@stuvin/redis'

export const dynamic = 'force-dynamic'

export async function GET() {
  let dbStatus: 'healthy' | 'unhealthy' = 'healthy'
  let redisStatus: 'healthy' | 'degraded' = 'healthy'

  try {
    await prisma.$queryRaw`SELECT 1`
  } catch {
    dbStatus = 'unhealthy'
  }

  try {
    const redis = getRedisClient()
    const pong = await Promise.race([
      redis.ping(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error('timeout')), 1000)),
    ])
    if (pong !== 'PONG') redisStatus = 'degraded'
  } catch {
    redisStatus = 'degraded'
  }

  const isOk = dbStatus === 'healthy'
  const isProd = process.env.NODE_ENV === 'production'

  return NextResponse.json(
    isProd
      ? {
          status: isOk ? 'ok' : 'degraded',
          timestamp: new Date().toISOString(),
          checks: {
            database: dbStatus,
            redis: redisStatus,
          },
        }
      : {
          status: isOk ? 'ok' : 'degraded',
          timestamp: new Date().toISOString(),
          checks: {
            database: { status: dbStatus },
            redis: { status: redisStatus },
          },
        },
    {
      status: isOk ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}
