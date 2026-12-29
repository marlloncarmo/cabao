// Só para a prévia: GPS e bússola de mentira. ?g=lat,lon,margem&b=graus
{ const q = new URLSearchParams(location.search), g = (q.get('g') || '').split(',').map(Number), b = q.get('b');
  if (g.length === 3) { const p = () => ({ coords: { latitude: g[0], longitude: g[1], accuracy: g[2], heading: null, speed: null } }); let n = 0; const t = {};
    Object.defineProperty(navigator, 'geolocation', { value: { watchPosition: (s) => { t[++n] = setInterval(() => s(p()), 1000); return n; }, clearWatch: (i) => clearInterval(t[i]), getCurrentPosition: (s) => setTimeout(() => s(p()), 50) } }); }
  if (b) setInterval(() => dispatchEvent(Object.assign(new Event('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation'), { absolute: true, alpha: 360 - b })), 100); }
