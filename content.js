/*
 * MAZLOMA CONTENT / CONFIG
 * Edit this file to update copy, colours, page timing, images, music and links.
 * Keep asset paths relative to the project root.
 */
window.MAZLOMA_CONFIG = {
  site: {
    name: 'Mazloma',
    subtitle: 'ONLY FANS — For fans only',
    loopToFirst: false,
    designWidth: 420,
    designHeight: 812
  },
  pages: [
    {
      id: 'intro',
      label: 'Intro',
      number: '01',
      accent: '#519ABB',
      background: 'Assets/Optimized/Backgrounds/bg-01-intro.webp',
      duration: 15
    },
    {
      id: 'music',
      label: 'Music',
      number: '02',
      accent: '#F05A38',
      background: 'Assets/Optimized/Backgrounds/bg-02-music.webp',
      duration: 224.993,
      durationFromAudio: true
    },
    {
      id: 'youtube',
      label: 'YouTube',
      number: '03',
      accent: '#ba323b',
      background: 'Assets/Optimized/Backgrounds/bg-03-youtube.webp',
      duration: 15
    },
    {
      id: 'telegram',
      label: 'Telegram',
      number: '04',
      accent: '#36A9E8',
      background: 'Assets/Optimized/Backgrounds/bg-04-telegram.webp',
      duration: 15
    },
    {
      id: 'contact',
      label: 'Contact',
      number: '05',
      accent: '#E94C9C',
      background: 'Assets/Optimized/Backgrounds/bg-05-contact.webp',
      duration: 15
    }
  ],
  intro: {
    title: 'MAZLOMA',
    eyebrow: 'CREATIVE EDITOR / VISUAL ARTIST',
    bio: 'Creativity, taste, and perfectionism are my core strengths.',
    experience: {
      years: '08',
      yearsLabel: 'YEARS EDITING',
      professional: '04',
      professionalLabel: 'YEARS PROFESSIONAL'
    },
    profileImage: 'Assets/Optimized/Profiles/profile-01-intro.webp',
    software: [
      'After Effects', 'Premiere Pro', 'CapCut',
      'Alight Motion', 'Node Video', 'DaVinci Resolve'
    ],
    otherWork: [
      'Instagram Reels', 'Promotional teasers', 'Photoshop',
      'Logo design', 'Music editing', 'Poster design', 'Brochure design'
    ],
    styles: ['AMV edits', 'WIS edits', 'Anime PFP edits'],
    philosophy: 'To Mazloma, art is a medium to evoke emotions and share them with one another — organized, patient in the creative process, detail-oriented and perfectionistic, and eager to create lasting, impactful work.'
  },
  music: {
    eyebrow: 'ON REPEAT / SELECTED TRACK',
    tracks: [
      {
        id: 'flower-in-a-hurricane',
        title: 'Flower In A Hurricane',
        artists: 'Justice, Tame Impala, SZA & King Gizzard & The Lizard Wizard',
        cover: 'Assets/Optimized/Music/flower-in-a-hurricane-cover.webp',
        audio: 'Assets/Music/flower-in-a-hurricane.mp3',
        duration: 224.993,
        durationLabel: '03:44.993'
      }
    ],
    note: 'The Music page stays active for the full track. The player is independent from the page navigation controls.'
  },
  youtube: {
    eyebrow: 'VIDEO CHANNEL / FEATURED EDIT',
    title: 'MAZLOMA',
    handle: '@MazlomaEdit',
    description: 'Uploading edits just for fun',
    styles: ['AMV edits', 'WIS edits'],
    channelUrl: 'https://www.youtube.com/@MazlomaEdit',
    videoUrl: 'https://youtu.be/NvnHPFWxVzI?si=fY_UcVMCWfFVKA5Q',
    videoId: 'NvnHPFWxVzI',
    profileImage: 'Assets/Optimized/Profiles/profile-02-youtube.webp',
    thumbnail: 'Assets/Optimized/YouTube/youtube-featured-thumbnail.webp'
  },
  telegram: {
    eyebrow: 'DAILY CHANNEL / PRESETS & UPDATES',
    title: 'MAZLOMA',
    handle: '@MazlomaEdit',
    contentType: 'DAILY',
    description: 'My daily editing channel — updates on upcoming projects, a place to get to know me better, and where I share my editing presets.',
    url: 'https://t.me/MazlomaEdit',
    profileImage: 'Assets/Optimized/Profiles/profile-03-telegram.webp'
  },
  contact: {
    eyebrow: 'ELSEWHERE / SOCIAL LINKS',
    title: 'LET’S CONNECT',
    description: 'Find Mazloma across these platforms.',
    socials: [
      {
        id: 'discord', name: 'Discord', detail: 'Open profile',
        url: 'https://discord.com/users/1113525669419307141', icon: 'discord'
      },
      {
        id: 'youtube', name: 'YouTube', detail: '@MazlomaEdit',
        url: 'https://www.youtube.com/@MazlomaEdit', icon: 'youtube'
      },
      {
        id: 'telegram', name: 'Telegram', detail: '@MazlomaEdit',
        url: 'https://t.me/MazlomaEdit', icon: 'telegram'
      },
      {
        id: 'instagram', name: 'Instagram', detail: '@mazlomaedit',
        url: 'https://www.instagram.com/mazlomaedit?hvrq=YWliaDAyYTY1cW5p', icon: 'instagram'
      }
    ]
  }
};
