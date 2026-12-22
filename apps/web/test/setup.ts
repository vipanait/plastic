// Того, чем пользуется Vuetify, в jsdom нет.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.visualViewport ??= Object.assign(new EventTarget(), {
  width: 1280, height: 800, offsetLeft: 0, offsetTop: 0, pageLeft: 0, pageTop: 0, scale: 1, onresize: null, onscroll: null, onscrollend: null,
}) as unknown as VisualViewport
