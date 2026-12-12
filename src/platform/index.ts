import { Capacitor } from '@capacitor/core'
import { androidPlatform } from './android'
import type { Platform } from './types'
import { webPlatform } from './web'

export function createPlatform(): Platform {
  return Capacitor.getPlatform() === 'android' ? androidPlatform() : webPlatform()
}
