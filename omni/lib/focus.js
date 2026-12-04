/* The Omni-Map answers prp:focus (design/prp-focus.js, stage S5c): a page or the Documentary narrator names countries
   by ISO3 (or Q-ids, points, a box), and the map fits them; { reset: true } fits the view's own box again. A country is
   fitted to its shape on Natural Earth's countries of today (omni/data/base/countries.topo.json, loaded the first time a
   focus asks for it), its main parts only; a Q-id to its border of the frame's year (VM's crosswalk of Cliopatria),
   else to its point in the lake. The page has no Documentary button of its own; it only answers.

   const f = listenFocus({ getFile, data, map: () => S.map, home: () => S.box, qid: q => <GeoJSON | [lon, lat] | null>,
     prepare: async qids => {} })   prepare reads what qid() needs first (a Q-id's lake record not yet loaded)
   f.state()   { focused: box | null, countries, at }  for window.omniState
   f.cancel()  a newer address (or "Fit to the view") has fitted the map: a focus still reading changes nothing (C7 (d)),
               and no earlier focus is given as the map's
   f.fits()    how many focuses have fitted the map (an address that finishes after a newer focus leaves its fit alone) */
export function listenFocus({ getFile, data, map, home, qid = () => null, prepare = async () => {} }) {
  const F = window.PRPFocus, M = window.PRPMap;
  let fc = null, focused = null, countries = [], at = null;
  // Each focus and each reset takes the next number; a focus whose reads (the shapes, a Q-id's record) finish after a
  // newer focus or a reset changes nothing (third reading, 20 November 2026).
  let ask = 0, fitted = 0;
  if (!F) return { state: () => ({ focused: null, countries: [], at: null }), cancel: () => {}, fits: () => 0 };
  const shapes = async () => {
    if (fc) return fc;
    const t = await getFile(new URL('base/countries.topo.json', data).href);
    fc = M.decode(t.json, 'countries');
    return fc;
  };
  const country = id => {
    const fs = (fc?.features || []).filter(f => f.geometry && f.properties?.iso3 === id);
    return fs.length ? { type: 'FeatureCollection', features: fs } : null;
  };
  F.listen({
    async focus(t) {
      const mine = ++ask;
      if (t.countries.length) await shapes().catch(() => null);
      // A Q-id whose record the view has not read is placed from its lake shard, as the view's own places are (second
      // review X7, 20 November 2026).
      if (t.qids?.length) await Promise.resolve(prepare(t.qids)).catch(() => null);
      if (mine !== ask) return;
      const r = F.resolve(t, { country, qid });
      if (!r.box || !map()) return;
      focused = r.box; countries = t.countries; at = new Date().toISOString(); fitted++;
      map().fit(r.box, { padding: r.padding });
    },
    reset() {
      ask++;
      focused = null; countries = []; at = new Date().toISOString();
      map()?.fit(home(), { padding: 40 });
    },
  });
  // A newer address draws its own view and fits the map to it: a focus whose reads finish after it changes nothing,
  // as after a reset, and the map is not sent home (the newer view's own fit stands). From Codex's read of 85e50cf.
  // As after a reset, the focus it stands over is no longer given as the map's (a reader of 4 December 2026: focused
  // still named an earlier focus's box after a newer address).
  // fits(): how many focuses have fitted the map; an address whose reads finish after a newer focus has fitted it
  // leaves that fit alone (omni/app.js, the reverse of C7 (d), from the same reader).
  return { state: () => ({ focused, countries: [...countries], at }), cancel() { ask++; focused = null; countries = []; }, fits: () => fitted };
}
