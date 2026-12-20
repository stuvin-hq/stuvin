/**
 * Native Sharing Service for STUVIN Mobile App
 *
 * Implements native platform share dialogs for referral codes,
 * class invitations, and pass sharing.
 */

import { Share, Platform } from 'react-native'

export class ShareService {
  private static instance: ShareService

  static getInstance(): ShareService {
    if (!this.instance) {
      this.instance = new ShareService()
    }
    return this.instance
  }

  /**
   * Shares a customer referral code and invitation link.
   */
  async shareReferral(params: {
    referralCode: string
    referralLink: string
    studioName?: string | undefined
    rewardSummary?: string | undefined
    language?: 'vi' | 'en' | undefined
  }): Promise<boolean> {
    const isEn = params.language === 'en'
    const studio = params.studioName?.trim() || 'STUVIN'
    const rewardSuffix = params.rewardSummary
      ? isEn
        ? ` and get ${params.rewardSummary}`
        : ` để nhận ngay ${params.rewardSummary}`
      : ''
    const message = isEn
      ? `Join me at ${studio} on STUVIN! Use referral code [${params.referralCode}] or sign up with my link${rewardSuffix}: ${params.referralLink}`
      : `Cùng tập luyện tại ${studio} với mình trên STUVIN nhé! Nhập mã giới thiệu [${params.referralCode}] hoặc đăng ký qua link${rewardSuffix}: ${params.referralLink}`

    try {
      const result = await Share.share({
        title: isEn ? `Train with me at ${studio}` : `Mời bạn bè cùng tập tại ${studio}`,
        message: Platform.OS === 'android' ? `${message}\n${params.referralLink}` : message,
        url: params.referralLink,
      })

      return result.action === Share.sharedAction
    } catch {
      return false
    }
  }

  /**
   * Shares a class session link with friends.
   */
  async shareClass(params: {
    className: string
    instructorName: string
    startsAt: string
    studioName?: string
  }): Promise<boolean> {
    const studio = params.studioName || 'STUVIN'
    const message = `Cùng mình tham gia lớp ${params.className} với giáo viên ${params.instructorName} vào lúc ${params.startsAt} tại ${studio} nhé!`

    try {
      const result = await Share.share({
        title: `Lớp ${params.className} - ${studio}`,
        message,
      })

      return result.action === Share.sharedAction
    } catch {
      return false
    }
  }
}

export const shareService = ShareService.getInstance()
