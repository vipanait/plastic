// Того, чем пользуется Vuetify, в jsdom нет.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.visualViewport ??= Object.assign(new EventTarget(), {
  width: 1280, height: 800, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0, scale: 1, onresize: null, onscroll: null, onscrollend: null,
}) as unknown as VisualViewport

// jsdom всегда отвечает как широкий экран. Здесь понимаем min-width и max-width: по ним Vuetify отличает телефон.
globalThis.matchMedia = (query) => {
  const min = Number(/min-width:\s*([\d.]+)px/.exec(query)?.[1] ?? 0)
  const max = Number(/max-width:\s*([\d.]+)px/.exec(query)?.[1] ?? Number.POSITIVE_INFINITY)
  const known = /(min|max)-width/.test(query)
  return Object.assign(new EventTarget(), {
    matches: known && window.innerWidth >= min && window.innerWidth <= max,
    media: query, onchange: null, addListener: () => {}, removeListener: () => {},
  }) as MediaQueryList
}

// Рисовать jsdom не умеет. Без canvas графики показывают те же числа таблицей.
HTMLCanvasElement.prototype.getContext = () => null

if (!('inert' in HTMLElement.prototype)) {
  Object.defineProperty(HTMLElement.prototype, 'inert', {
    get(this: HTMLElement) { return this.hasAttribute('inert') },
    set(this: HTMLElement, value: boolean) { this.toggleAttribute('inert', Boolean(value)) },
  })
}

// Прокрутки и анимаций в jsdom нет: место сразу готово.
Element.prototype.scrollIntoView ??= () => {}
Element.prototype.getAnimations ??= () => []
window.scrollTo = () => {}
