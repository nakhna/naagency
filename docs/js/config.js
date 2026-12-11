/* N.A. Agency cinematic film — settings.
   Change values here only; film.js / sound.js / cta.js read them. */
window.NAA = {
  version: 3,

  // Length of the encoded film in seconds (build/encode.sh prints it).
  duration: 49.5,
  fps: 24,

  // How much scrolling one second of film takes, in screen heights.
  // 0.22 means 49.5 s of film = about 11 screens of scrolling.
  screensPerSecond: 0.22,

  // Scene 06 (brand reveal + CTA) after the film ends, in screen heights.
  revealScreens: 2.6,

  // Scene start times in the film (seconds). Scene 06 is the reveal after the film.
  scenes: [
    { n: '01', start: 0 },
    { n: '02', start: 11.25 },
    { n: '03', start: 20.75 },
    { n: '04', start: 29.75 },
    { n: '05', start: 37.75 }
  ],

  video: {
    desktop: { mp4: 'assets/video/film-desktop.mp4', webm: 'assets/video/film-desktop.webm', poster: 'assets/img/poster-desktop.jpg' },
    mobile:  { mp4: 'assets/video/film-mobile.mp4',  webm: 'assets/video/film-mobile.webm',  poster: 'assets/img/poster-mobile.jpg' }
  },

  audio: {
    score: 'assets/audio/score.mp3',
    ambience: 'assets/audio/ambience.mp3',
    whoosh: 'assets/audio/whoosh.mp3',
    scoreVolume: 0.55,
    ambienceVolume: 0.22,
    whooshVolume: 0.35
  },

  // Consultation requests open WhatsApp with the filled-in details
  // (same way as the current N.A. Agency site). Country code + number, digits only.
  whatsapp: '917860199955'
};
