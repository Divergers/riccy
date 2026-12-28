import type { Recipe } from './types'

/*
 * Quello che si cancella davvero, e quando. Le ricette nel cestino dopo TRASH_DAYS giorni (o prima, se lo
 * decide la persona); le foto che non servono più a niente e le voci tolte dalla spesa dopo UNUSED_DAYS.
 */

export const TRASH_DAYS = 30
export const UNUSED_DAYS = 7

export const DAY = 86_400_000

/**
 * L'ultimo giorno, per intero, di una ricetta nel cestino: si cancella dopo. I giorni ripartono se la
 * ricetta si modifica mentre è lì. `since`: da quando questo telefono conta i giorni; chi aggiorna Riccy
 * con ricette già nel cestino ha comunque i giorni interi.
 * Null se la ricetta non è nel cestino o una data non si capisce: allora non si cancella.
 */
export function trashDeadline(recipe: Recipe, since: string): Date | null {
  if (!recipe.deletedAt) return null
  const from = Math.max(Date.parse(recipe.deletedAt), Date.parse(recipe.updatedAt), Date.parse(since))
  if (Number.isNaN(from)) return null
  const last = new Date(from + TRASH_DAYS * DAY)
  last.setHours(23, 59, 59, 999)
  return last
}
