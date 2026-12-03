import { z } from 'zod'

const emailField = z
  .string()
  .trim()
  .min(1, 'Bạn nhập email giúp mình nhé.')
  .refine((value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value), {
    message: 'Email chưa đúng định dạng.',
  })

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Bạn nhập mật khẩu giúp mình nhé.'),
})

export type LoginFormValues = z.infer<typeof loginSchema>

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Tên hiển thị cần ít nhất 2 ký tự.')
      .max(80, 'Tên hiển thị ngắn hơn 80 ký tự nhé.'),
    email: emailField,
    password: z.string().min(8, 'Mật khẩu cần ít nhất 8 ký tự.'),
    confirmPassword: z.string().min(1, 'Bạn nhập lại mật khẩu giúp mình nhé.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Hai lần nhập mật khẩu chưa khớp.',
    path: ['confirmPassword'],
  })

export type RegisterFormValues = z.infer<typeof registerSchema>

export const forgotPasswordSchema = z.object({
  email: emailField,
})

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>

export const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'Mật khẩu cần ít nhất 8 ký tự.'),
    confirmPassword: z.string().min(1, 'Bạn nhập lại mật khẩu giúp mình nhé.'),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Hai lần nhập mật khẩu chưa khớp.',
    path: ['confirmPassword'],
  })

export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>

export const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Tên hiển thị cần ít nhất 2 ký tự.')
    .max(80, 'Tên hiển thị ngắn hơn 80 ký tự nhé.'),
})

export type ProfileFormValues = z.infer<typeof profileSchema>

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Bạn nhập mật khẩu hiện tại giúp mình nhé.'),
    newPassword: z.string().min(8, 'Mật khẩu mới cần ít nhất 8 ký tự.'),
    confirmPassword: z.string().min(1, 'Bạn nhập lại mật khẩu mới giúp mình nhé.'),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: 'Hai lần nhập mật khẩu mới chưa khớp.',
    path: ['confirmPassword'],
  })

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>
