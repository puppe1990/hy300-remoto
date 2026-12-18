/** Injeta `window.__TAURI__.core.invoke` via HTTP quando a página vem do servidor web. */

export const TAURI_HTTP_SHIM = `(() => {
  const invoke = async (command, args = {}) => {
    const response = await fetch('/invoke/' + encodeURIComponent(command), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(args ?? {}),
    })
    const text = await response.text()
    if (!response.ok) throw text || response.statusText
    return text ? JSON.parse(text) : null
  }
  const existing = window.__TAURI__ || {}
  window.__TAURI__ = { ...existing, core: { ...(existing.core || {}), invoke } }
})()`

/**
 * Coloca o shim no `<head>` antes dos módulos do app.
 * @param {string} html
 * @returns {string}
 * @example
 * injectTauriShim('<html><head></head></html>').includes('window.__TAURI__')
 */
export function injectTauriShim(html) {
  const script = `<script>${TAURI_HTTP_SHIM}</script>`
  if (html.includes('</head>')) return html.replace('</head>', `${script}\n  </head>`)
  return `${script}\n${html}`
}
