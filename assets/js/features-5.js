// Feature registry. To add a feature: create features/<id>/ and give its entry an href and status 'ready'.
export const FEATURES = [
  {
    id: 'fog', title: 'Fog Mirror', status: 'ready', href: 'features/fog-mirror/index-5.html',
    description: 'Breathe fog on the screen, pinch to write, and wipe it with a fist.',
  },
  {
    id: 'strings', title: 'Musical Strings', status: 'ready', href: 'features/musical-strings/index-5.html',
    description: 'Pinch with both hands to stretch glowing strings and make music.',
  },
  {
    id: 'sand', title: 'Sand Shower', status: 'soon',
    description: 'Let sand fall around you, then snap your fingers to make it disappear.',
  },
  {
    id: 'lemonade', title: 'Lemonade Lab', status: 'soon',
    description: 'Mix, squeeze, and stir your own virtual lemonade.',
  },
  {
    id: 'face', title: 'Face Painting', status: 'soon',
    description: 'Get creative and paint fun designs on your face.',
  },
];
