'use client'

import { useState } from 'react'
import { useLocale } from 'next-intl'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'

interface AddAllowanceModalProps {
  periodId: string
  onClose: () => void
}

interface TeacherOption {
  id: string
  fullName: string
}

export function AddAllowanceModal({ periodId, onClose }: AddAllowanceModalProps) {
  const locale = useLocale()
  const isEn = locale === 'en'

  const [teacherId, setTeacherId] = useState('')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const queryClient = useQueryClient()

  const { data: teachers = [] } = useQuery<TeacherOption[]>({
    queryKey: ['payroll-allowance-teachers'],
    queryFn: async () => {
      const res = await fetch('/api/teachers', { cache: 'no-store' })
      if (!res.ok) return []
      const json = (await res.json()) as { data?: TeacherOption[]; teachers?: TeacherOption[] }
      return json.data ?? json.teachers ?? []
    },
    staleTime: 60_000,
  })

  const addMutation = useMutation({
    mutationFn: async (input: { teacherId: string; amount: number; description: string }) => {
      const res = await fetch(`/api/payroll/periods/${encodeURIComponent(periodId)}/allowances`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teacherId: input.teacherId,
          instructorProfileId: input.teacherId,
          amount: input.amount,
          description: input.description,
        }),
      })
      const json = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) {
        throw new Error(json.error || (isEn ? 'Failed to add allowance' : 'Không thể thêm phụ cấp'))
      }
      return json
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payroll', 'period', periodId] })
      queryClient.invalidateQueries({ queryKey: ['payroll-periods'] })
      onClose()
    },
    onError: (err: Error) => {
      setErrorMsg(err.message)
    },
  })

  const numericAmount = Number(amount)
  const canSubmit = Boolean(teacherId && Number.isFinite(numericAmount) && numericAmount > 0 && description.trim())

  return (
    <>
      <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.3)', zIndex: 101 }} onClick={onClose} />
      <div style={{
        position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
        backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-modal)',
        padding: '24px', width: '420px', maxWidth: '94vw', boxShadow: 'var(--shadow-modal)', zIndex: 102
      }}>
        <h2 style={{ fontFamily: 'var(--font-manrope)', fontSize: '18px', fontWeight: 700, marginBottom: '16px', color: 'var(--color-text-primary)' }}>
          {isEn ? 'Add Allowance / Bonus' : 'Thêm phụ cấp / Thưởng'}
        </h2>

        {errorMsg && (
          <p style={{ marginBottom: '12px', fontSize: '12.5px', color: '#DC2626', fontWeight: 600 }}>{errorMsg}</p>
        )}

        <div style={{ marginBottom: '16px' }}>
          <label style={{ display: 'block', fontFamily: 'var(--font-inter)', fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
            {isEn ? 'Instructor / Staff' : 'Giáo viên / Nhân sự'}
          </label>
          <select
            value={teacherId}
            onChange={(e) => setTeacherId(e.target.value)}
            style={{
              width: '100%', height: '38px', padding: '0 12px',
              border: '1px solid var(--color-border)', borderRadius: 'var(--radius-input)',
              fontFamily: 'var(--font-inter)', fontSize: '14px', color: 'var(--color-text-primary)', backgroundColor: 'var(--color-surface)'
            }}
          >
            <option value="">{isEn ? '-- Select instructor --' : '-- Chọn giáo viên --'}</option>
            {teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName}
              </option>
            ))}
          </select>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <label style={{ display: 'block', fontFamily: 'var(--font-inter)', fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
            {isEn ? 'Amount (VND)' : 'Số tiền (VNĐ)'}
          </label>
          <input
            type="number"
            min={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="500000"
            style={{
              width: '100%', height: '38px', padding: '0 12px',
              border: '1px solid var(--color-border)', borderRadius: 'var(--radius-input)',
              fontFamily: 'var(--font-inter)', fontSize: '14px', color: 'var(--color-text-primary)', backgroundColor: 'var(--color-surface)'
            }}
          />
        </div>

        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', fontFamily: 'var(--font-inter)', fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
            {isEn ? 'Description' : 'Mô tả / Lý do'}
          </label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={isEn ? 'e.g. Travel allowance / PT bonus' : 'VD: Phụ cấp đi lại / Thưởng chuyên cần'}
            style={{
              width: '100%', height: '38px', padding: '0 12px',
              border: '1px solid var(--color-border)', borderRadius: 'var(--radius-input)',
              fontFamily: 'var(--font-inter)', fontSize: '14px', color: 'var(--color-text-primary)', backgroundColor: 'var(--color-surface)'
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onClose}>{isEn ? 'Cancel' : 'Hủy'}</Button>
          <Button
            variant="primary"
            onClick={() => addMutation.mutate({ teacherId, amount: Math.round(numericAmount), description: description.trim() })}
            disabled={!canSubmit || addMutation.isPending}
          >
            {addMutation.isPending ? (isEn ? 'Adding...' : 'Đang thêm...') : (isEn ? 'Add' : 'Thêm')}
          </Button>
        </div>
      </div>
    </>
  )
}
