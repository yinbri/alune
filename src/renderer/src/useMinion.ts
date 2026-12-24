import { gsap } from 'gsap'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { choreography, type Mood, type Pose } from './choreography'

/** The timeline owns the jumps. The drawings change instantly on each beat. */
export function useMinion(mood: Mood, paused: boolean, preview: boolean) {
  const root = useRef<SVGSVGElement>(null)
  const flight = useRef<SVGGElement>(null)
  const pause = useRef(paused)
  const refresh = useRef<() => void>(() => {})
  const [pose, setPose] = useState<Pose>({})
  const [enabled, setEnabled] = useState(false)

  useLayoutEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let timeline: gsap.core.Timeline
    const sync = () => {
      const active = preview || !reduced.matches

      const stop = !active || pause.current || document.hidden || document.documentElement.classList.contains('away')
      timeline.paused(stop)
      setEnabled(!stop)
      if (!active) {
        timeline.pause(0)
        target.removeAttribute('transform')
        setPose({ closed: mood === 'asleep' })
      }
    }
    const target = flight.current!
    function play() {
      const tl = gsap.timeline({ paused: true, repeat: mood === 'idle' ? 0 : -1,
        onComplete: mood === 'idle' ? play : undefined })
      timeline = tl
      let time = 0
      const frames = choreography(mood)
      setPose(frames[0]![1])
      for (const [ms, frame] of frames) {
        tl.call(() => setPose(frame), [], time)
        if (frame.jump) jump(time, frame.jump.height, frame.jump.duration / 1000)
        time += ms / 1000
      }
      tl.to({}, { duration: time }, 0)
      function jump(start: number, height: number, duration: number) {
        const arc = { y: 0 }
        const draw = () => target.setAttribute('transform', 'translate(0 ' + Math.round(arc.y) + ')')
        tl.to(arc, { y: -height, duration: duration * .54, ease: 'power1.out', onUpdate: draw }, start)
          .to(arc, { y: 0, duration: duration * .46, ease: 'power1.in', onUpdate: draw }, start + duration * .54)
      }
      sync()
    }
    refresh.current = sync
    play()
    const focus = new MutationObserver(sync)
    focus.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    reduced.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      timeline.kill()
      target.removeAttribute('transform')
      focus.disconnect()
      reduced.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [mood, preview])

  useLayoutEffect(() => {
    pause.current = paused
    refresh.current()
  }, [paused])

  const look = useGaze(root, mood, enabled)
  return { root, flight, pose: look ?? pose }
}

function useGaze(root: RefObject<SVGSVGElement | null>, mood: Mood, enabled: boolean) {
  const [look, setLook] = useState<Pose>()
  useLayoutEffect(() => {
    if (mood !== 'curious' && mood !== 'idle') { setLook(undefined); return }
    if (!enabled) return
    setLook(undefined)
    let last = ''
    function clear() { last = ''; setLook(undefined) }
    function track(e: PointerEvent) {
      const box = root.current!.getBoundingClientRect()
      const dx = e.clientX - box.left - box.width / 2
      const dy = e.clientY - box.top - box.height / 2
      if (mood === 'idle' && Math.hypot(dx, dy) > box.width * 1.5) {
        if (last) clear()
        return
      }
      const x = Math.abs(dx) < box.width / 10 ? 0 : Math.sign(dx)
      const y = Math.abs(dy) < box.height / 6 ? 0 : Math.sign(dy)
      const key = x + ',' + y
      if (last === key) return
      last = key
      setLook({ lean: x, head: [0, y], eyes: [x, 0], shield: [0, 1] })
    }
    window.addEventListener('pointermove', track)
    document.documentElement.addEventListener('pointerleave', clear)
    return () => {
      window.removeEventListener('pointermove', track)
      document.documentElement.removeEventListener('pointerleave', clear)
    }
  }, [enabled, mood, root])
  return look
}
