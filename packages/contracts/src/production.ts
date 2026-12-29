import { z } from 'zod'

export const productKindSchema = z.enum(['lem', 'raw', 'semi', 'finished', 'waste', 'roll'])
export const productLineSchema = z.enum(['flexible', 'warna', 'pop_ice', 'pp'])
/** Таблицы фабрики: Mesin Lem, Jenis Barang, Roll PP. */
export const productPartSchema = z.enum(['lem', 'jenis', 'roll'])
export const productUnitSchema = z.enum(['kg', 'pack'])
export const productStatusSchema = z.enum(['active', 'hidden'])

export const productSchema = z.object({
  id: z.uuid(),
  kind: productKindSchema,
  name: z.string(),
  line: productLineSchema.nullable(),
  unit: productUnitSchema,
  /** Количества передаются строками, чтобы не терять точность. */
  kg_per_pack: z.string().nullable(),
  /** Код размера Mesin Lem или рулона, у остальных позиций пусто. */
  size_code: z.string().nullable(),
  is_pp_pack: z.boolean(),
  status: productStatusSchema,
  /** Есть записи или пересчёты: раздел, линию, единицу и вес менять нельзя. */
  has_entries: z.boolean(),
  version: z.int(),
})
export const productListSchema = z.object({ products: z.array(productSchema) })

// Только формат. Сочетания полей проверяет домен.
const details = {
  kind: productKindSchema,
  name: z.string(),
  line: productLineSchema.nullable(),
  unit: productUnitSchema,
  kg_per_pack: z.string().nullable(),
}
export const addProductSchema = z.strictObject({
  kind: details.kind,
  name: details.name,
  line: details.line.optional(),
  unit: details.unit.optional(),
  kg_per_pack: details.kg_per_pack.optional(),
})
export const updateProductSchema = z
  .strictObject({ version: z.int().positive(), ...z.strictObject({ ...details, status: productStatusSchema }).partial().shape })
  .refine((body) => Object.entries(body).some(([key, value]) => key !== 'version' && value !== undefined), {
    message: 'Нужно хотя бы одно поле, кроме version',
  })

export type ProductKind = z.infer<typeof productKindSchema>
export type ProductLine = z.infer<typeof productLineSchema>
export type ProductPart = z.infer<typeof productPartSchema>
export type ProductUnit = z.infer<typeof productUnitSchema>
export type ProductStatus = z.infer<typeof productStatusSchema>
export type Product = z.infer<typeof productSchema>
export type AddProduct = z.infer<typeof addProductSchema>
export type UpdateProduct = z.infer<typeof updateProductSchema>
