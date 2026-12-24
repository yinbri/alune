/** Shared motion values. Springs never bounce, exits are quicker than entrances. */
export const EASE = [0.23, 1, 0.32, 1] as const
export const SPRING = { type: 'spring', duration: 0.3, bounce: 0 } as const
export const MOVE = { type: 'spring', duration: 0.45, bounce: 0 } as const
export const swap = { initial: { opacity: 0, y: 4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -4 }, transition: { duration: 0.15, ease: EASE } }
