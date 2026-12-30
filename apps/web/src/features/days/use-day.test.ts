import type { Day, DayIssue, DayStage, SaveDay, StageMark } from '@plastic/contracts'
import { expect, it, vi } from 'vitest'
import { day, entry, item, size, stages, TODAY, usual } from '../../../test/days.ts'
import { ApiError } from '../../shared/api-client.ts'
import { useDay } from './use-day.ts'

const markStage = async (_date: string, _stage: DayStage, _mark: StageMark | null): Promise<Day> => day([])
const setup = async (first: Day, stage: DayStage | null = null) => {
  const api = { getDay: vi.fn(async (_: string) => first), saveDay: vi.fn(async (_date: string, _body: SaveDay): Promise<Day> => first), markStage }
  const form = useDay(api, first.date, (value) => value.replace('.', ','), stage)
  await form.load()
  const row = (id: string) => form.rows.value.find((found) => found.product.id === id)!
  return { api, form, row, sent: () => api.saveDay.mock.calls.at(-1)![1] }
}
const reject = (code: ConstructorParameters<typeof ApiError>[0], items: DayIssue[]) => new ApiError(code, 409, [], items)

it('остаток пересчитывается во время ввода', async () => {
  const biji = item('BIJI', { opening: '10', entry: entry({ in: '5', out: '2' }) })
  const { form, row } = await setup(day([biji]))
  expect(row(biji.id)).toMatchObject({ draft: { in: '5', out: '2' }, closing: '13', changed: false })
  form.edit(biji.id, { out: '1,5' })
  expect(row(biji.id)).toMatchObject({ closing: '13.5', changed: true })
  expect(form.dirty.value).toBe(true)
  form.edit(biji.id, { out: '2' })
  expect(form.dirty.value).toBe(false)
})

it('пересчёт склада за этот день важнее расчёта', async () => {
  const biji = item('BIJI', { opening: '10', count: '7' })
  const { form, row } = await setup(day([biji]))
  form.edit(biji.id, { in: '100' })
  expect(row(biji.id).closing).toBe('7')
})

it('отправлены только изменённые позиции, числа без разделителей, пустое поле — ноль', async () => {
  const [a, b, c] = [item('A'), item('B', { entry: entry({ in: '3', version: 4 }) }), item('C')]
  const { form, sent, api } = await setup(day([a, b, c]))
  form.edit(a.id, { in: '1.500' })
  form.edit(b.id, { in: '' })
  expect(await form.save()).toBe('saved')
  expect(api.saveDay.mock.calls[0]![0]).toBe(TODAY)
  const zero = { returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false }
  expect(sent()).toEqual({ entries: [{ product_id: a.id, version: 0, in: '1500', ...zero }, { product_id: b.id, version: 4, in: '0', ...zero }], confirmed: [] })
})

it('дата берётся из адреса, даже если наступил следующий день', async () => {
  const a = item('A', { opening: '5' })
  const { form, api } = await setup(day([a], { date: '2026-03-09', today: TODAY }))
  form.edit(a.id, { out: '1' })
  await form.save()
  expect(api.saveDay.mock.calls[0]![0]).toBe('2026-03-09')
})

it('с непонятным числом или частями день не отправляется', async () => {
  const [a, b] = [item('A'), item('B')]
  const { form, row, api } = await setup(day([a, b]))
  form.edit(a.id, { in: '0,125' })
  form.edit(b.id, { in: '1', returned: '2' })
  expect(row(a.id)).toMatchObject({ wrong: { in: true }, closing: null })
  expect(row(b.id)).toMatchObject({ wrong: { parts: true } })
  expect(await form.save()).toBe('invalid')
  expect(api.saveDay).not.toHaveBeenCalled()
})

it('приход PP PACK следует за размерами L, пока его не изменили', async () => {
  const [first, second, plain, pack] = [size('10X20 L', { entry: entry({ in: '10' }) }), size('12X25 L'), size('8X15'), item('PP PACK', { is_pp_pack: true })]
  const { form, row, sent } = await setup(day([first, second, plain, pack]))
  form.edit(second.id, { in: '5,5' })
  form.edit(plain.id, { in: '100' })
  expect(form.sizesL.value).toBe('15.5')
  expect(row(pack.id)).toMatchObject({ draft: { in: '15,5', inIsAuto: true }, closing: '15.5' })
  form.edit(pack.id, { in: '15' })
  form.edit(second.id, { in: '6' })
  expect(row(pack.id)).toMatchObject({ draft: { in: '15', inIsAuto: false }, closing: '15' })
  form.edit(pack.id, { inIsAuto: true })
  expect(row(pack.id)).toMatchObject({ draft: { in: '16' }, closing: '16' })
  await form.save()
  expect(sent().entries.map((item) => item.product_id)).not.toContain(pack.id)
})

it('у PP PACK меняется только расход: приход остаётся автоматическим', async () => {
  const [first, pack] = [size('10X20 L', { entry: entry({ in: '10' }) }), item('PP PACK', { is_pp_pack: true, entry: entry({ in: '10', in_is_auto: true, version: 0 }) })]
  const { form, sent } = await setup(day([first, pack]))
  form.edit(pack.id, { out: '4' })
  await form.save()
  expect(sent().entries).toEqual([expect.objectContaining({ product_id: pack.id, version: 0, out: '4', in_is_auto: true })])
})

it('предупреждения и нехватка видны сразу; нехватка — только если стало хуже', async () => {
  const [a, b] = [item('A', { opening: '3', usual: { ...usual, in_max: '100', in_count: 5 } }), item('B', { opening: '-2' })]
  const { form, row } = await setup(day([a, b]))
  form.edit(a.id, { in: '201' })
  expect(row(a.id).warnings).toEqual([{ code: 'UNUSUALLY_LARGE', column: 'in' }])
  form.edit(a.id, { in: '', out: '4,5' })
  expect(row(a.id).shortage).toBe('1.5')
  expect(row(b.id).shortage).toBeNull()
})

it('подтверждение: повтор отправляет подтверждённое, правка числа его снимает', async () => {
  const a = item('A')
  const { form, api, sent } = await setup(day([a]))
  const large: DayIssue = { product_id: a.id, code: 'UNUSUALLY_LARGE', column: 'in' }
  api.saveDay.mockRejectedValue(reject('CONFIRMATION_REQUIRED', [large]))
  form.edit(a.id, { in: '9000' })
  expect(await form.save()).toBe('confirm')
  expect(form.issues.value).toEqual([large])
  await form.confirm()
  expect(sent().confirmed).toEqual([large])
  form.edit(a.id, { in: '9001' })
  await form.save()
  expect(sent().confirmed).toEqual([])
})

it('дата нехватки в подтверждение не отправляется', async () => {
  const a = item('A')
  const { form, api, sent } = await setup(day([a]))
  api.saveDay.mockRejectedValueOnce(reject('CONFIRMATION_REQUIRED', [{ product_id: a.id, code: 'NOT_ENOUGH_STOCK', date: '2026-03-12' }]))
  form.edit(a.id, { out: '1' })
  await form.save()
  expect(await form.confirm()).toBe('saved')
  expect(sent().confirmed).toEqual([{ product_id: a.id, code: 'NOT_ENOUGH_STOCK' }])
})

it('нехватка у работника: день не сохранён, числа на месте', async () => {
  const a = item('A')
  const { form, api, row } = await setup(day([a]))
  api.saveDay.mockRejectedValue(reject('NOT_ENOUGH_STOCK', [{ product_id: a.id, code: 'NOT_ENOUGH_STOCK', date: '2026-03-12' }]))
  form.edit(a.id, { out: '1' })
  expect(await form.save()).toBe('shortage')
  expect(form.issues.value[0]!.date).toBe('2026-03-12')
  expect(row(a.id).draft.out).toBe('1')
})

it('ошибка сети: введённое остаётся, повтор возможен', async () => {
  const a = item('A')
  const { form, api, row } = await setup(day([a]))
  api.saveDay.mockRejectedValueOnce(new ApiError('NETWORK', 0))
  form.edit(a.id, { in: '7' })
  await expect(form.save()).rejects.toMatchObject({ code: 'NETWORK' })
  expect(row(a.id).draft.in).toBe('7')
  expect(form.busy.value).toBe(false)
  expect(await form.save()).toBe('saved')
})

it('чужая правка другой колонки объединяется с моей без вопросов', async () => {
  const a = item('A', { opening: '9', entry: entry({ in: '1' }) })
  const { form, api, sent } = await setup(day([a]))
  form.edit(a.id, { out: '3' })
  api.saveDay.mockRejectedValueOnce(reject('VERSION_CONFLICT', [{ product_id: a.id, code: 'VERSION_CONFLICT' }]))
  api.getDay.mockResolvedValueOnce(day([{ ...a, entry: entry({ in: '20', version: 2 }) }]))
  expect(await form.save()).toBe('saved')
  expect(sent().entries).toEqual([expect.objectContaining({ in: '20', out: '3', version: 2 })])
})

it('одно и то же число изменили оба: человек выбирает, остальные числа не теряются', async () => {
  const [a, b] = [item('A', { entry: entry({ in: '1' }) }), item('B')]
  const { form, api, row, sent } = await setup(day([a, b]))
  form.edit(a.id, { in: '5' })
  form.edit(b.id, { in: '8' })
  api.saveDay.mockRejectedValueOnce(reject('VERSION_CONFLICT', [{ product_id: a.id, code: 'VERSION_CONFLICT' }]))
  api.getDay.mockResolvedValueOnce(day([{ ...a, entry: entry({ in: '6', version: 2 }) }, b]))
  expect(await form.save()).toBe('conflict')
  expect(form.conflicts.value).toMatchObject([{ productId: a.id, name: 'A', column: 'in', mine: '5', theirs: '6' }])
  expect(row(b.id).draft.in).toBe('8')
  await form.resolve(['theirs'])
  expect(sent().entries.map((item) => [item.product_id, item.in])).toEqual([[b.id, '8']])
})

it('своё число поверх чужого отправляется с новой версией', async () => {
  const a = item('A', { entry: entry({ in: '1' }) })
  const { form, api, sent } = await setup(day([a]))
  form.edit(a.id, { in: '5' })
  api.saveDay.mockRejectedValueOnce(reject('VERSION_CONFLICT', [{ product_id: a.id, code: 'VERSION_CONFLICT' }]))
  api.getDay.mockResolvedValueOnce(day([{ ...a, entry: entry({ in: '6', version: 2 }) }]))
  await form.save()
  expect(await form.resolve(['mine'])).toBe('saved')
  expect(sent().entries).toEqual([expect.objectContaining({ in: '5', version: 2 })])
})

it('позиции больше нет: она убрана, остальное на месте', async () => {
  const [a, b] = [item('A'), item('B')]
  const { form, api, row } = await setup(day([a, b]))
  form.edit(a.id, { in: '1' })
  form.edit(b.id, { in: '2' })
  api.saveDay.mockRejectedValueOnce(reject('PRODUCT_NOT_FOUND', [{ product_id: a.id, code: 'PRODUCT_NOT_FOUND' }]))
  api.getDay.mockResolvedValueOnce(day([b]))
  await expect(form.save()).rejects.toMatchObject({ code: 'PRODUCT_NOT_FOUND' })
  expect(form.rows.value.map((found) => found.product.name)).toEqual(['B'])
  expect(row(b.id).draft.in).toBe('2')
})

it('автоматический приход PP PACK виден, но не считается заполненным', async () => {
  const [first, pack] = [size('10X20 L', { entry: entry({ in: '10' }) }), item('PP PACK', { is_pp_pack: true })]
  const { form } = await setup(day([first, pack]))
  form.onlyFilled.value = true
  expect(form.sections.value.map((section) => [section.key, section.rows.length, section.filled])).toEqual([['lem', 1, 1], ['raw', 1, 0]])
  form.edit(pack.id, { out: '1' })
  expect(form.sections.value[1]!.filled).toBe(1)
})

it('поиск, «только с данными» и список внесённых размеров', async () => {
  const [a, b, raw] = [size('10X20', { entry: entry({ in: '1' }) }), size('12X25X0.8 L'), item('BIJI')]
  const { form } = await setup(day([a, b, raw]))
  const shown = () => form.sections.value.map((section) => [section.key, section.rows.map((found) => found.product.name)])
  expect(shown()).toEqual([['lem', ['10X20', '12X25X0.8 L']], ['raw', ['BIJI']]])
  form.query.value = '12 х 25'
  expect(shown()).toEqual([['lem', ['12X25X0.8 L']]])
  form.edit(b.id, { out: '2' })
  form.query.value = ''
  form.onlyFilled.value = true
  expect(shown()).toEqual([['lem', ['10X20', '12X25X0.8 L']]])
  form.edit(b.id, { out: '' })
  // Позиция, которую только что трогали, не исчезает из-под руки.
  expect(shown()).toEqual([['lem', ['10X20', '12X25X0.8 L']]])
  expect(form.sections.value[0]!.filled).toBe(1)
})

it('разделы в порядке формы: Pop Ice между готовой продукцией и отходами', async () => {
  const { form } = await setup(day([
    size('10X20'), item('R'), item('S', { kind: 'semi' }), item('F', { kind: 'finished' }), item('P', { kind: 'finished', line: 'pop_ice' }), item('W', { kind: 'waste' }),
  ]))
  expect(form.sections.value.map((section) => section.key)).toEqual(['lem', 'raw', 'semi', 'finished', 'pop_ice', 'waste'])
})

it('после чужой правки прежнее подтверждение не действует', async () => {
  const a = item('A', { entry: entry({ in: '5' }) })
  const { form, api, sent } = await setup(day([a]))
  const shortage: DayIssue = { product_id: a.id, code: 'NOT_ENOUGH_STOCK' }
  form.edit(a.id, { out: '9' })
  api.saveDay.mockRejectedValueOnce(reject('CONFIRMATION_REQUIRED', [shortage]))
  await form.save()
  api.saveDay.mockRejectedValueOnce(reject('VERSION_CONFLICT', [{ product_id: a.id, code: 'VERSION_CONFLICT' }]))
  api.getDay.mockResolvedValueOnce(day([{ ...a, entry: entry({ in: '1', version: 2 }) }]))
  await form.confirm()
  expect(sent()).toMatchObject({ entries: [{ in: '1', out: '9' }], confirmed: [] })
})

it('смена языка во время ввода не выглядит чужой правкой', async () => {
  const a = item('A', { entry: entry({ in: '1.5' }) })
  let comma = true
  const api = { getDay: vi.fn(async () => day([a])), saveDay: vi.fn(async (_date: string, _body: SaveDay): Promise<Day> => day([a])), markStage }
  const form = useDay(api, TODAY, (value) => (comma ? value.replace('.', ',') : value))
  await form.load()
  form.edit(a.id, { out: '1' })
  comma = false
  api.saveDay.mockRejectedValueOnce(reject('VERSION_CONFLICT', [{ product_id: a.id, code: 'VERSION_CONFLICT' }]))
  api.getDay.mockResolvedValueOnce(day([{ ...a, entry: entry({ in: '2', version: 2 }) }]))
  expect(await form.save()).toBe('saved')
  expect(api.saveDay.mock.calls.at(-1)![1].entries).toEqual([expect.objectContaining({ in: '2', out: '1' })])
})

it('ошибки идут в порядке формы: разделы, строки, поля; поиск на порядок не влияет', async () => {
  const [waste, roll, biji] = [item('SISA', { kind: 'waste' }), item('ROLL', { kind: 'semi' }), item('BIJI')]
  const { form } = await setup(day([waste, roll, biji]))
  form.edit(waste.id, { in: 'x' })
  form.edit(roll.id, { returned: 'x', out: 'x' })
  form.edit(biji.id, { out: '5', outOther: '2' })
  form.query.value = 'SISA'
  expect(form.mistakes.value).toEqual([{ id: biji.id, field: 'reason' }, { id: roll.id, field: 'out' }, { id: roll.id, field: 'returned' }, { id: waste.id, field: 'in' }])
  expect(form.sections.value).toMatchObject([{ key: 'waste', wrong: 1 }])
})

it('нет причины и часть больше целого — разные ошибки', async () => {
  const biji = item('BIJI')
  const { form, row } = await setup(day([biji]))
  form.edit(biji.id, { out: '5', outOther: '2' })
  expect(row(biji.id).wrong).toEqual({ reason: true })
  form.edit(biji.id, { outOther: '7' })
  expect(row(biji.id).wrong).toEqual({ reason: true, parts: true })
  form.edit(biji.id, { outReason: 'other' })
  expect(row(biji.id).wrong).toEqual({ parts: true })
})

it('показать позицию: снято только то, что её прячет', async () => {
  const [biji, roll] = [item('BIJI', { entry: entry({ in: '5' }) }), item('ROLL')]
  const { form } = await setup(day([biji, roll]))
  form.query.value = 'BI'
  form.onlyFilled.value = true
  expect(form.reveal(biji.id)).toBe('raw')
  expect([form.query.value, form.onlyFilled.value]).toEqual(['BI', true])
  expect(form.reveal(roll.id)).toBe('raw')
  expect([form.query.value, form.onlyFilled.value]).toEqual(['', false])
  expect(form.reveal('нет такой')).toBeNull()
})

it('этап показывает только свои позиции, а PP PACK всё равно складывается из размеров L', async () => {
  const [sizeL, pack, bsLem, bsBlow, roll] = [
    size('10X20 L', { entry: entry({ in: '7' }) }), item('PP PACK', { is_pp_pack: true }), item('BS PP LEM', { kind: 'waste', line: 'pp' }),
    item('BS PP BLOW', { kind: 'waste', line: 'pp' }), item('10X0.3', { kind: 'roll' }),
  ]
  const products = [sizeL, pack, roll, bsLem, bsBlow]
  const shown = async (stage: DayStage) => {
    const { form } = await setup(day(products), stage)
    return form.sections.value.map((section) => [section.key, section.rows.map((row) => row.product.name)])
  }
  expect(await shown('lem')).toEqual([['lem', ['10X20 L']], ['pp_waste', ['BS PP LEM']]])
  expect(await shown('roll')).toEqual([['roll', ['10X0.3']], ['pp_waste', ['BS PP BLOW']]])
  expect(await shown('sablon')).toEqual([['printing', ['10X0.3']]])
  const { form, row } = await setup(day(products), 'raw')
  expect(form.sections.value.map((section) => section.key)).toEqual(['raw'])
  expect(row(pack.id).draft.in).toBe('7')
})

it('печать: число в Sablon — часть общего расхода рулона', async () => {
  const [roll, printed, bs] = [item('10X0.3', { kind: 'roll', entry: entry({ out: '10' }) }), item('HASIL SABLON', { kind: 'finished', line: 'pp' }), item('BS PP SABLON', { kind: 'waste', line: 'pp' })]
  const { form, row, sent } = await setup(day([roll, printed, bs]), 'sablon')
  expect(form.sections.value.map((section) => section.key)).toEqual(['printing', 'pp_finished', 'pp_waste'])
  form.edit(roll.id, { outOther: '4' })
  expect(row(roll.id).draft).toMatchObject({ out: '10', outOther: '4', outReason: 'sablon' })
  form.edit(roll.id, { outOther: '12' })
  expect(row(roll.id).draft).toMatchObject({ out: '12', outOther: '12' })
  expect(await form.save()).toBe('saved')
  expect(sent().entries).toEqual([expect.objectContaining({ product_id: roll.id, out: '12', out_other: '12', out_reason: 'sablon' })])
})

it('краска: отправляется с прежними числами; вопрос — только если то же число изменил другой человек', async () => {
  const { api, form, sent } = await setup(day([], { inks: { ink_kg: '1', thinner_l: '2' } }), 'sablon')
  form.editInk('ink_kg', 'x')
  expect(form.mistakes.value).toEqual([{ id: 'ink_kg', field: 'out' }])
  form.editInk('ink_kg', '3,5')
  expect(form.changes.value).toBe(1)
  api.saveDay.mockRejectedValueOnce(reject('VERSION_CONFLICT', []))
  api.getDay.mockResolvedValue(day([], { inks: { ink_kg: '1', thinner_l: '9' } }))
  expect(await form.save()).toBe('saved')
  expect(sent().inks).toEqual({ before: { ink_kg: '1', thinner_l: '9' }, after: { ink_kg: '3.5', thinner_l: '9' } })

  form.editInk('ink_kg', '4')
  api.saveDay.mockRejectedValueOnce(reject('VERSION_CONFLICT', []))
  api.getDay.mockResolvedValue(day([], { inks: { ink_kg: '7', thinner_l: '9' } }))
  expect(await form.save()).toBe('conflict')
  expect(form.conflicts.value).toMatchObject([{ productId: 'ink_kg', name: 'CAT', mine: '4', theirs: '7' }])
  expect(await form.resolve(['theirs'])).toBe('saved')
  expect(form.dirty.value).toBe(false)
})

const rollEntry = (out: string, out_other = '0', out_reason: 'sablon' | 'defect' | null = null, version = 1) => entry({ out, out_other, out_reason, version })
/** Два человека вносят один рулон: я начал с before, а в базе уже now. */
const together = async (stage: DayStage, before: ReturnType<typeof entry> | null, now: ReturnType<typeof entry>) => {
  const roll = item('10X0.3', { kind: 'roll', opening: '500', entry: before })
  const found = await setup(day([roll]), stage)
  found.api.saveDay.mockRejectedValueOnce(reject('VERSION_CONFLICT', [{ product_id: roll.id, code: 'VERSION_CONFLICT' }]))
  found.api.getDay.mockResolvedValue(day([{ ...roll, entry: now }]))
  return { ...found, roll }
}

it('Roll PP сохраняет после Sablon: общий расход мой, печать остаётся, вопроса нет', async () => {
  const { form, roll, sent } = await together('roll', null, rollEntry('20', '20', 'sablon'))
  form.edit(roll.id, { out: '80' })
  expect(await form.save()).toBe('saved')
  expect(sent().entries).toMatchObject([{ version: 1, out: '80', out_other: '20', out_reason: 'sablon' }])
})

it('Sablon сохраняет после Roll PP: печать входит в общий расход', async () => {
  const { form, roll, sent } = await together('sablon', null, rollEntry('80'))
  form.edit(roll.id, { outOther: '20' })
  expect(await form.save()).toBe('saved')
  expect(sent().entries).toMatchObject([{ out: '80', out_other: '20', out_reason: 'sablon' }])
})

it('общий расход изменили оба, а печать внесли: вопрос есть, но печать не теряется при любом ответе', async () => {
  const { form, roll, sent } = await together('roll', rollEntry('10'), rollEntry('50', '20', 'sablon', 2))
  form.edit(roll.id, { out: '80' })
  expect(await form.save()).toBe('conflict')
  expect(form.conflicts.value).toMatchObject([{ mine: '80', minePart: '20', theirs: '50', theirsPart: '20' }])
  await form.resolve(['mine'])
  expect(sent().entries).toMatchObject([{ out: '80', out_other: '20', out_reason: 'sablon' }])
})

it.each(['5', '10'])('у рулона появился брак: печать %s его не заменяет', async (qty) => {
  const { api, form, roll } = await together('sablon', rollEntry('30'), rollEntry('30', '5', 'defect', 2))
  form.edit(roll.id, { outOther: qty })
  expect(await form.save()).toBe('taken')
  expect(form.taken.value).toEqual(['10X0.3'])
  expect(form.dirty.value).toBe(false)
  expect(api.saveDay).toHaveBeenCalledTimes(1)
})

it('опечатка в печати исправляется целиком, даже если Roll PP уже закончен', async () => {
  const roll = item('10X0.3', { kind: 'roll', opening: '500', entry: rollEntry('300', '300', 'sablon') })
  const { form, row } = await setup(day([roll], { stages: stages({ roll: 'done' }) }), 'sablon')
  form.edit(roll.id, { outOther: '30' })
  expect(row(roll.id)).toMatchObject({ draft: { out: '30', outOther: '30' }, closing: '470' })
  form.edit(roll.id, { outOther: '' })
  expect(row(roll.id).closing).toBe('500')
})

it('печать набрали и стёрли, а у рулона появился брак: сообщать не о чем', async () => {
  const [x, y] = [item('X', { kind: 'roll', opening: '500' }), item('Y', { kind: 'roll', opening: '500' })]
  const { api, form, sent } = await setup(day([x, y]), 'sablon')
  form.edit(x.id, { outOther: '5' })
  form.edit(x.id, { outOther: '' })
  form.edit(y.id, { outOther: '7' })
  api.saveDay.mockRejectedValueOnce(reject('VERSION_CONFLICT', [{ product_id: y.id, code: 'VERSION_CONFLICT' }]))
  api.getDay.mockResolvedValue(day([{ ...x, entry: rollEntry('5', '5', 'defect') }, { ...y, entry: rollEntry('50') }]))
  expect(await form.save()).toBe('saved')
  expect(sent().entries).toMatchObject([{ product_id: y.id, out: '50', out_other: '7' }])
})
