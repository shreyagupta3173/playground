// Every experience: its card text, icon and page. Pages and the home screen both read this.
export const ICONS = {
  cloud: '<path d="M6.5 18a4 4 0 0 1-.5-8 6 6 0 0 1 11.5-1A4.5 4.5 0 0 1 17.5 18z"/>',
  note: '<path d="M9 17V5l11-2v12"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="15.5" r="2.5"/>',
  glass: '<path d="M5 3h14M5 21h14M7 3c0 6 5 6 5 9s-5 3-5 9M17 3c0 6-5 6-5 9s5 3 5 9"/>',
  lemon: '<path d="M18 4c2 2 3 3 1 5 1 5-3 11-9 10-2 2-3 1-5-1s-3-3-1-5C3 8 8 3 14 5c1-2 2-2 4-1zM8 13c0-3 2-5 5-5"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c3 0 1-3 2-4s7 1 7-5c0-5-4-9-9-9z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10.5" cy="7" r="1.2"/><circle cx="15.5" cy="7.5" r="1.2"/>',
};

export const FEATURES = [
  { id: 'fog', title: 'Fog Mirror', icon: 'cloud', href: 'features/fog-mirror/index-15.html',
    description: 'Breathe on the screen, write with a pinch, and wipe it away with your fist.' },
  { id: 'strings', title: 'Musical Strings', icon: 'note', href: 'features/musical-strings/index-15.html',
    description: 'Pinch and stretch glowing strings to create soothing music.' },
  { id: 'sand', title: 'Sand Shower', icon: 'glass', href: 'features/sand-shower/index-15.html',
    description: 'Raise your hand to let soft sand fall, then snap to vanish.' },
  { id: 'lemonade', title: 'Lemonade Lab', icon: 'lemon', href: 'features/lemonade-lab/index-15.html',
    description: 'A game: squeeze lemons into your glass, but dodge the bombs and melons!' },
  { id: 'face', title: 'Face Painting', icon: 'palette', href: 'features/face-painting/index-15.html', soon: true,
    description: 'Paint, doodle, and get creative on your face in real time.' },
];
