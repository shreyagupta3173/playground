// Feature registry. To add a feature: create features/<id>/ and give its entry an href and status 'ready'.
export const FEATURES = [
  {
    id: 'fog', title: 'Fog Mirror', status: 'ready', href: 'features/fog-mirror/index-10.html',
    description: 'Breathe fog on the screen, pinch to write, and wipe it with a fist.',
  },
  {
    id: 'strings', title: 'Musical Strings', status: 'ready', href: 'features/musical-strings/index-10.html',
    description: 'Pinch with both hands to stretch glowing strings and make music.',
  },
  {
    id: 'sand', title: 'Sand Shower', status: 'ready', href: 'features/sand-shower/index-10.html',
    description: 'Pour sand over your head, then snap your fingers to vanish into dust.',
  },
  {
    id: 'lemonade', title: 'Lemonade Lab', status: 'soon', href: 'features/lemonade-lab/index-10.html',
    description: 'Mix, squeeze, and stir your own virtual lemonade.',
  },
  {
    id: 'face', title: 'Face Painting', status: 'soon', href: 'features/face-painting/index-10.html',
    description: 'Get creative and paint fun designs on your face.',
  },
];
