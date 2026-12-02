/** Main-window presentation controller. Does not touch overlay settings or clock. */
export class ImmersiveController {
  active = false
  private busy = false
  private pending: boolean | undefined
  private timer = 0
  readonly controls: HTMLDivElement
  constructor(private host: HTMLElement, private configure: (enabled: boolean) => Promise<boolean>,
    private resized: () => void) {
    this.controls = document.createElement('div')
    this.controls.className = 'immersive-controls'
    this.controls.hidden = true
    this.controls.innerHTML = '<span>Immersive · F11 / Escape</span><button type="button" aria-label="Exit fullscreen">Exit fullscreen</button>'
    host.append(this.controls)
    this.controls.querySelector('button')!.onclick = () => { void this.set(false) }
    document.addEventListener('keydown', this.key, true)
    host.addEventListener('pointermove', this.wake)
    host.addEventListener('focusin', this.wake)
    this.controls.addEventListener('pointerenter', this.wake)
  }
  private key = (event: KeyboardEvent) => {
    if (event.key !== 'F11' && !(event.key === 'Escape' && (this.active || this.busy))) return
    event.preventDefault(); event.stopImmediatePropagation()
    void this.set(event.key === 'F11' ? !this.active : false)
  }
  private wake = () => {
    if (!this.active) return
    clearTimeout(this.timer)
    this.controls.hidden = false
    this.timer = window.setTimeout(() => {
      if (this.controls.contains(document.activeElement) || this.controls.matches(':hover')) return
      this.controls.hidden = true
    }, 2500)
  }
  sync(enabled: boolean) {
    this.active = enabled
    document.documentElement.classList.toggle('immersive', enabled)
    // display:none removes hidden chrome from the tab order, not opacity-only.
    for (const el of this.host.querySelectorAll<HTMLElement>('.top,.hero-footer,.pages,.arrow,.gallery,#panel')) el.inert=enabled
    this.controls.hidden=!enabled
    if(enabled) {
      if(document.activeElement instanceof HTMLElement)document.activeElement.blur()
      this.wake()
    } else clearTimeout(this.timer)
    this.resized()
  }
  async set(enabled: boolean) {
    if(this.busy) { this.pending=enabled; return }
    if(enabled===this.active)return
    this.busy=true
    try { this.sync(await this.configure(enabled)) }
    catch(error) {
      this.controls.hidden=false
      this.controls.querySelector('span')!.textContent=`Fullscreen unavailable: ${String(error)}`
      // Entry errors must never leave the chrome or exit route hidden.
      if(!this.active)document.documentElement.classList.remove('immersive')
    } finally {
      this.busy=false
      const pending=this.pending
      this.pending=undefined
      if(pending!==undefined && pending!==this.active)void this.set(pending)
    }
  }
  dispose() {
    clearTimeout(this.timer)
    document.removeEventListener('keydown',this.key,true)
    this.host.removeEventListener('pointermove',this.wake)
    this.host.removeEventListener('focusin',this.wake)
    this.controls.remove()
  }
}
