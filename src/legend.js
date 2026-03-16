/**
 * Build the operator legend from the loaded collectors.
 */

export function buildLegend(collectors) {
  const seen = new Map()

  for (const col of collectors) {
    if (!seen.has(col.operator)) {
      seen.set(col.operator, { color: col.color, type: col.type, count: 0 })
    }
    seen.get(col.operator).count++
  }

  const container = document.getElementById('legend-items')
  container.innerHTML = ''

  for (const [operator, info] of seen.entries()) {
    const item = document.createElement('div')
    item.className = 'legend-item'
    item.innerHTML = `
      <div class="legend-swatch" style="background:${info.color}"></div>
      <span>${operator} <span style="opacity:0.5">(${info.count})</span></span>
    `
    container.appendChild(item)
  }
}
