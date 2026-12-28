function scaleGeometry(layer, xScale, yScale, detailScale) {
  return {
    ...layer,
    x: layer.x * xScale,
    y: layer.y * yScale,
    w: layer.w * xScale,
    h: layer.h * yScale,
    fontSize: layer.fontSize * detailScale,
    strokeWidth: layer.strokeWidth * detailScale,
    ...(layer.placement && { placement: {
      ...layer.placement,
      x: layer.placement.x * xScale,
      y: layer.placement.y * yScale,
      w: layer.placement.w * xScale,
      h: layer.placement.h * yScale
    } })
  }
}

export function projectStudioLayers(layers, width, height) {
  const dimension = Math.min(width, height)
  return layers.map(layer => scaleGeometry(layer, width, height, dimension))
}

export function storeStudioLayer(layer, width, height) {
  return scaleGeometry(layer, 1 / width, 1 / height, 1 / Math.min(width, height))
}

export function reorderStudioLayers(layers, ids, action) {
  const selected = new Set(ids)
  let next
  if (action === 'front' || action === 'back') {
    const moving = layers.filter(layer => selected.has(layer.id))
    const remaining = layers.filter(layer => !selected.has(layer.id))
    next = action === 'front' ? [...remaining, ...moving] : [...moving, ...remaining]
  } else if (action === 'forward') {
    next = [...layers]
    for (let index = next.length - 2; index >= 0; index--) {
      if (selected.has(next[index].id) && !selected.has(next[index + 1].id)) {
        [next[index], next[index + 1]] = [next[index + 1], next[index]]
      }
    }
  } else if (action === 'backward') {
    next = [...layers]
    for (let index = 1; index < next.length; index++) {
      if (selected.has(next[index].id) && !selected.has(next[index - 1].id)) {
        [next[index], next[index - 1]] = [next[index - 1], next[index]]
      }
    }
  } else return layers
  return next.every((layer, index) => layer === layers[index]) ? layers : next
}
