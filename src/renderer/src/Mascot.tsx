export type Mood = 'idle' | 'thinking' | 'asleep'

export const Mascot = ({ mood = 'idle', size = 96 }: { mood?: Mood; size?: number }) => (
  <img className="mascot" src={`${import.meta.env.BASE_URL}minion.svg#${mood}`} width={size} height={size} alt="" draggable={false} />
)
