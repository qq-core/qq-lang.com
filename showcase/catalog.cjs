const demos = {
  galaxy: {
    title: 'Galaxy collision',
    action: 'Pull stars out of two passing galaxies.',
    about: 'qq tracks the two cores under gravity. The GPU follows up to 1,048,576 individual stars, writing their next positions as it draws them.',
  },
  inks: {
    title: 'Ink tank',
    action: 'Stir liquid ink with your fingertips.',
    about: 'Drag to push the fluid and hold to pour. qq solves for pressure and velocity on the GPU, then carries pigment along the currents.',
  },
  ridge: {
    title: 'High country',
    action: 'Plot a route and fly over the ridge.',
    about: 'Pick a point on land. qq finds the cheapest path from camp, accounting for slope and water. Drag along the elevation profile to follow it.',
  },
  studio: {
    title: 'Beat studio',
    action: 'Make a beat and save it as a WAV.',
    about: 'Each of the seven instruments is synthesised in qq. The same engine drives the audio worklet and renders your stereo loop for export.',
  },
  rings: {
    title: 'Ring flight',
    action: 'Dive between the rings of a gas giant.',
    about: 'qq builds a planet from bands of swirling gas. As you approach the rings, the smooth bands of ice resolve into individual fragments.',
  }
}
module.exports = demos
