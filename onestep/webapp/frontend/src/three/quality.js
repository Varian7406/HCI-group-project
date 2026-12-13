// ============================================================
// RENDERING QUALITY
// ============================================================
//   /training                smooth on ordinary laptops (default)
//   /training?quality=high   adds ambient occlusion, glow, full resolution
//   /training?quality=low    for very slow computers: no shadows
//
// Use the same setting for every participant.

const requested = new URLSearchParams(location.search).get('quality');

export const quality = ['low', 'high'].includes(requested) ? requested : 'fast';

export const maxPixelRatio = { low: 0.75, fast: 1, high: 2 }[quality];
