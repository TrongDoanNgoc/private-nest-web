import { z } from 'zod'

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .or(z.literal(''))

export const memoryFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Bạn nhập tiêu đề giúp mình nhé.')
    .max(120, 'Tiêu đề ngắn hơn 120 ký tự nhé.'),
  caption: z.string().max(500, 'Nội dung ngắn hơn 500 ký tự nhé.'),
  memoryDate: isoDate,
})

export type MemoryFormValues = z.infer<typeof memoryFormSchema>

export const emptyMemoryForm: MemoryFormValues = {
  title: '',
  caption: '',
  memoryDate: '',
}
