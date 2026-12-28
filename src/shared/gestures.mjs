// Starting gestures of each emotion. They are used to create the first diagram of
// the Alive mode (alive.mjs), which takes up the choices made in the settings before
// 2.2. Identifiers: "builtin:<id>" (built-in) or "lib:<id>" (library).

// Only animations written for the app. Without a suitable gesture (surprise,
// sadness, annoyance), the face reacts alone.
export const DEFAULT_GESTURES = {
  joy: ['happyBounce', 'headTilt'], laugh: ['happyBounce'], excited: ['happyBounce'],
  shy: ['headTilt'], proud: ['handsBehindBack'], think: ['lookAround'],
  nervous: ['lookAround', 'weightShift'], tired: ['yawn', 'stretch'],
};

// Gestures of an emotion: the user's (empty list = none), otherwise the default ones.
export function gesturesFor(emotion, rule) {
  const defaults = (DEFAULT_GESTURES[emotion] ?? []).map(id => ({ id: `builtin:${id}`, weight: 1 }));
  if (!Array.isArray(rule?.anims)) return defaults;
  // Before 2.1.3, the app saved "react:" gestures from a pack that was never shipped.
  const own = rule.anims.filter(a => typeof a?.id === 'string' && !a.id.startsWith('react:'));
  return own.length || !rule.anims.length ? own : defaults;
}

// Built-in movements (defined in renderer/motion.mjs), for the lists.
export const VARIANT_LABELS = {
  lookAround: 'Regarder autour', headTilt: 'Pencher la tête', stretch: 'S’étirer', handsBehindBack: 'Mains dans le dos',
  weightShift: 'Changer d’appui', wave: 'Faire coucou', yawn: 'Bâiller', doze: 'Somnoler', happyBounce: 'Petit sourire',
};

// Animations shipped with the app, created in the studio (data: renderer/included.mjs).
export const INCLUDED_LABELS = { kneelDown: 'Se mettre à genoux', standUp: 'Se relever' };

export const animationId = id => String(id).replace(/^(builtin|lib):/, '');
