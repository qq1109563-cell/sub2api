// one-theme liquid: puts the liquid-glass kit (vendor/liquid-glass, copied verbatim, MIT) on the
// controls sub2api already renders. sub2api is Vue; the kit is React. Nothing of sub2api changes:
// nginx injects this file, and one React root renders the kit's own components through portals:
//
//   layer     GlassLayer as the first child of an existing control (button, select, dialog pane,
//             pagination group). The control is the glass host, exactly as GlassButton does it.
//   field     GlassLayer in a span laid right under an <input> (an input cannot hold children).
//   lens      GlassLens on an existing tab list (the GlassTabs lens).
//   switch    the kit's Switch in place of sub2api's Toggle; it clicks the hidden Vue button.
//   checkbox  the kit's Checkbox in place of a native checkbox; it clicks the hidden input.
//   action    GlassActionButton in place of the sign-in button: one per screen.
//
// Without WebGL2 or with reduced motion, the CSS controls stay. Every glass control is
// drawn by the kit's one engine, whose frame loop stops when nothing moves.

import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'

import { getGlassEngine, LIGHT, PULL } from '../vendor/liquid-glass/engine'
import { GlassActionButton } from '../vendor/liquid-glass/glass-action-button'
import { GlassLayer, GlassStyles, type GlassMaterial, type GlassOptics } from '../vendor/liquid-glass/glass-layer'
import { GlassLens } from '../vendor/liquid-glass/glass-lens'
import { Checkbox } from '../vendor/liquid-glass/controls/Checkbox'
import { Switch } from '../vendor/liquid-glass/controls/Switch'

// ---------------------------------------------------------------- the kit's own numbers
// GlassDialog's pane (glass-dialog.tsx, TINT / BLUR / PANE / PANE_DARK): not exported there, so
// the same values are written out here. Used for the dialog pane and for dropdown lists.
const PANE_TINT = 0.6
const PANE_BLUR = 10.25
const PANE: GlassOptics = {
  borderColor: '#000000', borderAlpha: 0.08, borderWidth: 0.3, frostMix: 0.89, frostEdge: 1.15, bendDepth: 0.7, bendCurve: 12,
  cursorLight: false,
  dark: { tintColor: '#000000', borderColor: '#ffffff', borderAlpha: 0.79 },
}
// GlassInput's field (glass-input.tsx, OPTICS and its defaults tint 0.74, blur 3.5).
const FIELD_TINT = 0.74
const FIELD_BLUR = 3.5
const FIELD: GlassOptics = {
  outlineColor: '#000000', outlineAlpha: 0.13, outlineWidth: 0.85, inner: 0.25, reflection: 0.25, caustic: 0.25, rim: 0.75,
  mirror: 0.25, saturation: 2, shadow: 1.74, shadowSoftness: 4.17, shadowOffset: 1.82, shadowFlush: true, cursorLight: false,
}
const STATIC_LIGHT: GlassOptics = { cursorLight: false }

/** The brand purple (palette --ot-p600 / --ot-p400). The kit's Switch and Checkbox take a plain colour, not a CSS variable. */
const BRAND = { light: '#5a36f0', dark: '#8d73ff' }

// ---------------------------------------------------------------- the store
type Base = { id: number; key: Element }
type LayerMount = Base & { kind: 'layer'; host: HTMLElement; material: GlassMaterial; tint?: number; blur?: number; swell: boolean; optics?: GlassOptics; canvas?: HTMLCanvasElement }
type FieldMount = Base & { kind: 'field'; host: HTMLElement; input: HTMLInputElement | HTMLSelectElement; material: GlassMaterial; canvas?: HTMLCanvasElement }
type LensMount = Base & { kind: 'lens'; root: HTMLElement; value: string | null; highlight: HTMLElement; canvas?: HTMLCanvasElement }
type SwitchMount = Base & { kind: 'switch'; slot: HTMLElement; vue: HTMLButtonElement; checked: boolean; label: string; disabled: boolean }
type CheckMount = Base & { kind: 'checkbox'; slot: HTMLElement; input: HTMLInputElement; checked: boolean; label: string; disabled: boolean }
type ActionMount = Base & { kind: 'action'; slot: HTMLElement; vue: HTMLButtonElement; label: string; disabled: boolean }
type Mount = LayerMount | FieldMount | LensMount | SwitchMount | CheckMount | ActionMount

const mounts = new Map<Element, Mount>()
let version = 0
let snapshot: Mount[] = []
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn))
const publish = () => {
  version++
  snapshot = [...mounts.values()]
  listeners.forEach((fn) => fn())
}
let nextId = 1

// ---------------------------------------------------------------- helpers
const isDark = () => document.documentElement.classList.contains('dark')
/** A public page (sign-in, home): no sidebar. Its background is the colour gradient. */
const isPublic = () => !document.querySelector('aside.sidebar, .sidebar')
const shown = (el: Element) => el.getClientRects().length > 0
const textOf = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

/** The words that name a control: its aria-label, its <label>, or the text in the row it stands in. */
function nameOf(el: HTMLElement): string {
  const own = el.getAttribute('aria-label') || el.getAttribute('title')
  if (own) return own
  const id = el.id
  if (id) {
    const label = document.querySelector(`label[for="${CSS.escape(id)}"]`)
    if (label) return textOf(label)
  }
  const wrap = el.closest('label')
  if (wrap) return textOf(wrap)
  // A row: the nearest ancestor with some text of its own, at most four levels up.
  let p: HTMLElement | null = el.parentElement
  for (let i = 0; p && i < 4; i++, p = p.parentElement) {
    const t = textOf(p)
    if (t) return t.slice(0, 80)
  }
  return ''
}

// ---------------------------------------------------------------- React parts
/** After the kit's canvas is in the host, put it first: GlassLayer wants to be the host's first child. */
function First({ host, mount, children }: { host: HTMLElement; mount: { canvas?: HTMLCanvasElement }; children: ReactNode }) {
  useLayoutEffect(() => {
    const canvas = [...host.children].reverse().find((c) => c.tagName === 'CANVAS' && c.getAttribute('aria-hidden') === 'true') as HTMLCanvasElement | undefined
    if (canvas) {
      mount.canvas = canvas
      if (host.firstChild !== canvas) host.insertBefore(canvas, host.firstChild)
    }
  }, [host, mount])
  return <>{children}</>
}

function ActionIsland({ m }: { m: ActionMount }) {
  const run = () =>
    new Promise<void>((resolve, reject) => {
      const vue = m.vue
      const form = vue.form
      if (form && !form.checkValidity()) {
        form.reportValidity()
        return reject(new Error('invalid'))
      }
      const from = location.pathname
      let started = false
      const done = (ok: boolean) => {
        watch.disconnect()
        clearInterval(timer)
        clearTimeout(timeout)
        ok ? resolve() : reject(new Error('failed'))
      }
      // The Vue button goes disabled while sub2api signs in, and comes back when it is done.
      const watch = new MutationObserver(() => {
        if (location.pathname !== from) return done(true)
        if (vue.disabled) started = true
        else if (started) done(false)
      })
      watch.observe(vue, { attributes: true, attributeFilter: ['disabled'], childList: true, subtree: true, characterData: true })
      const timer = window.setInterval(() => {
        if (location.pathname !== from || !vue.isConnected) done(true)
      }, 250)
      const timeout = window.setTimeout(() => done(false), 30_000)
      vue.click()
      if (vue.disabled) started = true
      queueMicrotask(() => {
        if (vue.disabled) started = true
        if (!started) done(false)
      })
    })
  return (
    <GlassActionButton
      type="button"
      material="tinted"
      size="lg"
      disabled={m.disabled}
      className="lg-action w-full justify-center"
      onAction={run}
      onActionError={() => {}}
    >
      {m.label}
    </GlassActionButton>
  )
}

function Island({ m }: { m: Mount }) {
  switch (m.kind) {
    case 'layer':
      return createPortal(
        <First host={m.host} mount={m}>
          <GlassLayer material={m.material} tint={m.tint} blur={m.blur} swell={m.swell} pull={false} optics={m.optics ?? STATIC_LIGHT} />
        </First>,
        m.host,
        `l${m.id}`,
      )
    case 'field':
      return createPortal(
        <First host={m.host} mount={m}>
          <GlassLayer
            material={m.material}
            swell={false}
            pull={false}
            except="[data-lg-on-glass], :has(> [data-lg-field]) > .absolute"
            optics={m.material === 'clear' ? FIELD : STATIC_LIGHT}
            {...(m.material === 'clear' ? { tint: FIELD_TINT, blur: FIELD_BLUR } : {})}
          />
        </First>,
        m.host,
        `f${m.id}`,
      )
    case 'lens':
      return createPortal(
        <First host={m.root} mount={m}>
          <GlassLens value={m.value} />
        </First>,
        m.root,
        `n${m.id}`,
      )
    case 'switch':
      return createPortal(
        <Switch
          checked={m.checked}
          label={m.label || 'Switch'}
          size="md"
          theme={isDark() ? 'dark' : 'light'}
          disabled={m.disabled}
          color={isDark() ? BRAND.dark : BRAND.light}
          onChange={(next) => {
            if (next !== (m.vue.getAttribute('aria-checked') === 'true')) m.vue.click()
          }}
        />,
        m.slot,
        `s${m.id}`,
      )
    case 'checkbox':
      return createPortal(
        <Checkbox
          checked={m.checked}
          label={m.label}
          size="sm"
          theme={isDark() ? 'dark' : 'light'}
          disabled={m.disabled}
          color={isDark() ? BRAND.dark : BRAND.light}
          onChange={(next) => {
            if (next !== m.input.checked) m.input.click()
          }}
        />,
        m.slot,
        `c${m.id}`,
      )
    case 'action':
      return createPortal(<ActionIsland m={m} />, m.slot, `a${m.id}`)
  }
}

function App() {
  useSyncExternalStore(subscribe, () => version)
  const dark = useSyncExternalStore(onTheme, isDark)
  return (
    <>
      <GlassStyles />
      {snapshot.map((m) => (
        <Island key={`${m.id}-${dark ? 'd' : 'l'}`} m={m} />
      ))}
    </>
  )
}

function onTheme(fn: () => void) {
  const mo = new MutationObserver(fn)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => mo.disconnect()
}

// ---------------------------------------------------------------- scanning sub2api's DOM
function slotAfter(el: Element, kind: string) {
  const slot = document.createElement('span')
  slot.setAttribute('data-lg-island', kind)
  el.after(slot)
  return slot
}

function setReplaced(el: Element, on: boolean) {
  if (on) el.setAttribute('data-lg-replaced', '')
  else el.removeAttribute('data-lg-replaced')
}

/** Inputs hand their value in as a property: Vue's v-model writes `checked` without an event. Hear it. */
const heard = new WeakMap<HTMLInputElement, PropertyDescriptor | undefined>()
function hearChecked(input: HTMLInputElement) {
  if (heard.has(input)) return
  const own = Object.getOwnPropertyDescriptor(input, 'checked')
  if (own && (!own.configurable || !own.get || !own.set)) return
  heard.set(input, own)
  const d = own ?? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')!
  Object.defineProperty(input, 'checked', {
    configurable: true,
    get() {
      return d.get!.call(this)
    },
    set(v) {
      d.set!.call(this, v)
      queue()
    },
  })
  input.addEventListener('change', queue)
}

function want(el: HTMLElement, make: () => Mount | null, update?: (m: Mount) => boolean) {
  const had = mounts.get(el)
  if (had) {
    if (update?.(had)) changed = true
    return
  }
  const m = make()
  if (!m) return
  mounts.set(el, m)
  changed = true
}

let changed = false
const primarySelector = '.btn-primary, a[class~="bg-primary-500"], a[class~="bg-primary-600"], a[class*="from-primary-"], button[class~="bg-primary-500"]:not([role="switch"]), button[class~="bg-primary-600"]:not([role="switch"])'

function buttonLook(el: HTMLElement): { material: GlassMaterial; tint?: number } | null {
  const pub = isPublic()
  const cls = el.classList
  if (el.closest('[data-lg-island]')) return null
  const primary = el.matches(primarySelector)
  if (primary) return { material: 'tinted' }
  if (cls.contains('btn-secondary')) return pub ? { material: 'clear' } : { material: 'tinted' }
  return null
}

function scan() {
  changed = false
  const seen = new Set<Element>()
  const pub = isPublic()
  const scene = pub ? 'public' : 'app'
  if (document.documentElement.dataset.lgScene !== scene) document.documentElement.dataset.lgScene = scene
  if (!reactRoot) return

  // The sign-in button: GlassActionButton, the one per screen.
  if (pub) {
    const submit = document.querySelector<HTMLButtonElement>('form button[type="submit"].btn-primary')
    if (submit && /\/(login|register)\b/.test(location.pathname)) {
      seen.add(submit)
      want(
        submit,
        () => {
          setReplaced(submit, true)
          return { id: nextId++, key: submit, kind: 'action', vue: submit, slot: slotAfter(submit, 'action'), label: textOf(submit), disabled: submit.disabled }
        },
        (m) => {
          const a = m as ActionMount
          const label = submit.disabled ? a.label : textOf(submit) || a.label
          if (a.disabled === submit.disabled && a.label === label) return false
          a.disabled = submit.disabled
          a.label = label
          return true
        },
      )
    }
  }

  // Buttons: tinted brand for the main action, tinted neutral (app) or clear (public pages) for the rest.
  for (const el of document.querySelectorAll<HTMLElement>('.btn-secondary, ' + primarySelector)) {
    if (seen.has(el) || el.hasAttribute('data-lg-replaced')) continue
    const look = buttonLook(el)
    if (!look) continue
    if (!shown(el) || el.offsetHeight < 24) continue
    seen.add(el)
    want(el, () => {
      el.setAttribute('data-glass-host', '')
      el.setAttribute('data-lg-button', look.material)
      if (el.matches(primarySelector)) el.setAttribute('data-lg-primary', '')
      return { id: nextId++, key: el, kind: 'layer', host: el, material: look.material, tint: look.tint, swell: true }
    })
  }

  // A row of related buttons (pagination): one body of glass, as GlassButtonGroup is.
  for (const el of document.querySelectorAll<HTMLElement>('nav.inline-flex.-space-x-px')) {
    seen.add(el)
    want(el, () => {
      el.setAttribute('data-glass-host', '')
      el.setAttribute('data-lg-group', '')
      return { id: nextId++, key: el, kind: 'layer', host: el, material: 'tinted', swell: true }
    })
  }

  // Select triggers and their open lists.
  for (const el of document.querySelectorAll<HTMLElement>('.select-trigger')) {
    if (!shown(el) || el.offsetHeight < 24) continue
    seen.add(el)
    want(el, () => {
      el.setAttribute('data-glass-host', '')
      el.setAttribute('data-lg-select', '')
      return pub
        ? { id: nextId++, key: el, kind: 'layer', host: el, material: 'clear', tint: FIELD_TINT, blur: FIELD_BLUR, swell: false, optics: FIELD }
        : { id: nextId++, key: el, kind: 'layer', host: el, material: 'tinted', swell: false }
    })
  }
  for (const el of document.querySelectorAll<HTMLElement>('.select-dropdown-portal, .modal-content')) {
    seen.add(el)
    want(el, () => {
      el.setAttribute('data-glass-host', '')
      el.setAttribute('data-lg-pane', '')
      return pub
        ? { id: nextId++, key: el, kind: 'layer', host: el, material: 'clear', tint: PANE_TINT, blur: PANE_BLUR, swell: false, optics: PANE }
        : { id: nextId++, key: el, kind: 'layer', host: el, material: 'tinted', swell: false }
    })
  }

  // Text fields: a glass span laid under the input.
  for (const input of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input.input, select.input')) {
    if (input instanceof HTMLInputElement && /^(checkbox|radio|hidden|file|range|color)$/.test(input.type)) continue
    if (input.closest('[data-lg-island], .select-trigger, .select-dropdown-portal')) continue
    if (!shown(input)) continue
    seen.add(input)
    const place = (host: HTMLElement) => {
      const s = host.style
      const r = getComputedStyle(input)
      const next = `${input.offsetLeft}|${input.offsetTop}|${input.offsetWidth}|${input.offsetHeight}|${r.borderTopLeftRadius}`
      if (host.dataset.lgAt === next) return
      host.dataset.lgAt = next
      s.left = `${input.offsetLeft}px`
      s.top = `${input.offsetTop}px`
      s.width = `${input.offsetWidth}px`
      s.height = `${input.offsetHeight}px`
      s.borderRadius = r.borderTopLeftRadius
      host.dispatchEvent(new Event('glass-measure'))
    }
    want(
      input,
      () => {
        const host = document.createElement('span')
        host.setAttribute('data-glass-host', '')
        host.setAttribute('data-lg-field', pub ? 'clear' : 'tinted')
        host.setAttribute('aria-hidden', 'true')
        input.before(host)
        input.setAttribute('data-lg-on-glass', '')
        place(host)
        const ro = new ResizeObserver(() => place(host))
        ro.observe(input)
        fieldWatch.set(input, ro)
        return { id: nextId++, key: input, kind: 'field', host, input, material: pub ? 'clear' : 'tinted' }
      },
      (m) => {
        const f = m as FieldMount
        if (f.host.nextElementSibling !== f.input && f.input.isConnected) f.input.before(f.host)
        place(f.host)
        return false
      },
    )
  }

  // The kit's travelling lens follows the actual tab selection.
  for (const root of document.querySelectorAll<HTMLElement>('[role="tablist"]')) {
    if (!shown(root) || !root.querySelector('[role="tab"]')) continue
    const sel = root.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    const value = sel ? (sel.getAttribute('href') ?? sel.id ?? textOf(sel)) || textOf(sel) : null
    seen.add(root)
    want(
      root,
      () => {
        root.setAttribute('data-glass-host', '')
        root.setAttribute('data-lg-lens', 'tabs')
        const highlight = document.createElement('span')
        highlight.setAttribute('data-glass-highlight', '')
        highlight.setAttribute('aria-hidden', 'true')
        if (sel) sel.prepend(highlight)
        return { id: nextId++, key: root, kind: 'lens', root, value, highlight }
      },
      (m) => {
        const l = m as LensMount
        if (sel && l.highlight.parentElement !== sel) sel.prepend(l.highlight)
        if (!sel && l.highlight.isConnected) l.highlight.remove()
        if (l.value !== value) {
          l.value = value
          return true
        }
        return false
      },
    )
  }

  // Switches: sub2api's Toggle is a <button role="switch">.
  for (const vue of document.querySelectorAll<HTMLButtonElement>('button[role="switch"]')) {
    if (vue.closest('[data-lg-island]')) continue
    const existing = mounts.get(vue) as SwitchMount | undefined
    if (!shown(existing?.slot ?? vue)) continue
    seen.add(vue)
    const checked = vue.getAttribute('aria-checked') === 'true'
    want(
      vue,
      () => {
        setReplaced(vue, true)
        return { id: nextId++, key: vue, kind: 'switch', vue, slot: slotAfter(vue, 'switch'), checked, label: nameOf(vue), disabled: vue.disabled }
      },
      (m) => {
        const s = m as SwitchMount
        if (s.checked === checked && s.disabled === vue.disabled) return false
        s.checked = checked
        s.disabled = vue.disabled
        return true
      },
    )
  }

  // Checkboxes.
  for (const input of document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
    if (input.closest('[data-lg-island]')) continue
    const existing = mounts.get(input) as CheckMount | undefined
    if (!shown(existing?.slot ?? input)) continue
    seen.add(input)
    hearChecked(input)
    want(
      input,
      () => {
        setReplaced(input, true)
        return { id: nextId++, key: input, kind: 'checkbox', input, slot: slotAfter(input, 'checkbox'), checked: input.checked, label: nameOf(input), disabled: input.disabled }
      },
      (m) => {
        const c = m as CheckMount
        if (c.checked === input.checked && c.disabled === input.disabled) return false
        c.checked = input.checked
        c.disabled = input.disabled
        return true
      },
    )
  }

  // Keep what the kit put in: Vue may have written a host's text over our canvas.
  for (const m of mounts.values()) {
    const host = m.kind === 'layer' || m.kind === 'field' ? m.host : m.kind === 'lens' ? m.root : null
    const canvas = (m as { canvas?: HTMLCanvasElement }).canvas
    if (host && canvas && canvas.parentNode !== host && host.isConnected) host.insertBefore(canvas, host.firstChild)
  }

  // Gone from the page, or no longer wanted: unmount.
  for (const [el, m] of mounts) {
    if (seen.has(el) && el.isConnected) continue
    mounts.delete(el)
    changed = true
    const canvas = (m as { canvas?: HTMLCanvasElement }).canvas
    const host = m.kind === 'layer' || m.kind === 'field' ? m.host : m.kind === 'lens' ? m.root : null
    // React removes the canvas from where it put it: put it back if Vue took it away.
    if (host && canvas && canvas.parentNode !== host) host.appendChild(canvas)
    pendingCleanup.push(m)
  }
  if (pendingCleanup.length) {
    flushSync(publish)
    cleanup()
  } else if (changed) publish()
}

const fieldWatch = new WeakMap<Element, ResizeObserver>()
const pendingCleanup: Mount[] = []
function cleanup() {
  for (const m of pendingCleanup.splice(0)) {
    if (m.kind === 'field') {
      fieldWatch.get(m.input)?.disconnect()
      m.host.remove()
      m.input.removeAttribute('data-lg-on-glass')
    }
    if (m.kind === 'switch' || m.kind === 'checkbox' || m.kind === 'action') {
      m.slot.remove()
      setReplaced(m.kind === 'checkbox' ? m.input : m.vue, false)
    }
    if (m.kind === 'checkbox' && heard.has(m.input)) {
      m.input.removeEventListener('change', queue)
      const original = heard.get(m.input)
      if (original) Object.defineProperty(m.input, 'checked', original)
      else Reflect.deleteProperty(m.input, 'checked')
      heard.delete(m.input)
    }
    if (m.kind === 'lens') {
      m.highlight.remove()
      m.root.removeAttribute('data-lg-lens')
      m.root.removeAttribute('data-glass-host')
    }
    if (m.kind === 'layer') {
      for (const name of ['data-glass-host', 'data-lg-primary', 'data-lg-button', 'data-lg-group', 'data-lg-pane', 'data-lg-select']) {
        m.host.removeAttribute(name)
      }
    }
  }
}

let queued = 0
function queue() {
  if (!queued) queued = requestAnimationFrame(() => {
    queued = 0
    scan()
  })
}

/** Mutations the glass makes itself (its canvas, its style on a host) do not call for a scan. */
function ours(records: MutationRecord[]) {
  for (const r of records) {
    const t = r.target as Element
    if (r.type === 'attributes') {
      if (r.attributeName === 'style' && t.nodeType === 1 && (t.hasAttribute('data-glass-host') || t.closest?.('[data-lg-island]'))) continue
      if (r.attributeName === 'class' && t.closest?.('[data-lg-island]')) continue
      return false
    }
    if (r.type === 'childList') {
      if (t.nodeType === 1 && t.closest?.('[data-lg-island]')) continue
      const nodes = [...r.addedNodes, ...r.removedNodes]
      if (nodes.length && nodes.every((n) => n.nodeName === 'CANVAS' || (n as Element).hasAttribute?.('data-glass-highlight') || (n as Element).hasAttribute?.('data-lg-island') || (n as Element).hasAttribute?.('data-lg-field') || n.nodeName === 'STYLE')) continue
      return false
    }
    return false
  }
  return true
}

let reactRoot: ReturnType<typeof createRoot> | undefined
function start() {
  const root = document.documentElement
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  LIGHT.on = false
  PULL.on = false
  let shell: HTMLDivElement | undefined
  const sync = () => {
    const enabled = !reducedMotion.matches && !!getGlassEngine()
    root.dataset.lg = enabled ? 'on' : 'off'
    if (enabled && !reactRoot) {
      shell = document.createElement('div')
      shell.id = 'lg-root'
      shell.setAttribute('data-lg-island', 'root')
      document.body.appendChild(shell)
      reactRoot = createRoot(shell)
      reactRoot.render(<App />)
    }
    if (!enabled && reactRoot) {
      for (const m of mounts.values()) {
        const host = m.kind === 'layer' || m.kind === 'field' ? m.host : m.kind === 'lens' ? m.root : null
        if (host && m.canvas && m.canvas.parentNode !== host) host.appendChild(m.canvas)
        pendingCleanup.push(m)
      }
      reactRoot.unmount()
      reactRoot = undefined
      mounts.clear()
      publish()
      cleanup()
      shell?.remove()
    }
    queue()
  }
  new MutationObserver((records) => {
    if (!ours(records)) queue()
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'aria-checked', 'aria-selected', 'disabled', 'href'] })
  window.addEventListener('popstate', queue)
  window.addEventListener('resize', queue)
  reducedMotion.addEventListener('change', sync)
  sync()
}

// ---------------------------------------------------------------- theme bootstrap (light by default, browser chrome colour)
;(function boot() {
  const root = document.documentElement
  try {
    if (!localStorage.getItem('theme')) localStorage.setItem('theme', 'light')
    root.classList.toggle('dark', localStorage.getItem('theme') === 'dark')
  } catch {
    /* storage blocked: keep the page's own choice */
  }
  root.classList.add('one-theme')
  const meta = (name: string, content: string) => {
    let m = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)
    if (!m) {
      m = document.createElement('meta')
      m.name = name
      document.head.appendChild(m)
    }
    m.content = content
  }
  const sync = () => meta('theme-color', root.classList.contains('dark') ? '#0b0b0d' : '#f4f4f1')
  sync()
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['class'] })
})()

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true })
else start()
