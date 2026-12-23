export const assetPath = file => {
  const base = globalThis.__DIANA_ASSET_BASE__;
  const version = globalThis.__DIANA_ASSET_VERSION__;
  return base ? `${String(base).replace(/\/$/, '')}/${file}${version ? `?v=${version}` : ''}` : file;
};

export const productSlides = [
  {
    title: 'Your Day Starts Here',
    description: 'Open your lobby and see where to start first.',
    detail: 'Optional check-ins for energy, sleep, and movement help your tutor understand how your day is going before you begin.',
    image: assetPath('tutoring-academy-lobby.webp'), mobile: assetPath('tutoring-academy-lobby-mobile.webp'), scale: .9,
    detailImage: assetPath('tutoring-academy-check-in.webp'), detailMobile: assetPath('tutoring-academy-check-in-mobile.webp'),
    alt: 'Tutoring Academy Lobby with the next assignment and separate optional Check-in tab',
  },
  {
    title: 'Homework Organized',
    description: 'Assignments, deadlines, saved progress, and review status stay in one place, so your next step is easier to find.',
    detail: '',
    image: assetPath('control-work.webp'), mobile: assetPath('control-work-mobile.webp'),
    alt: 'Tutoring Academy Work with a weekly assignment list and saved progress',
  },
  {
    title: 'Work Through It',
    description: 'Ask your tutor for help and work the problem together, one question and one step at a time.',
    detail: 'Talk to your tutor live, type a question or use voice to text to work through a confusing part.',
    image: assetPath('work-through-it.webp'), mobile: assetPath('work-through-it-mobile.webp'),
    alt: 'Tutoring Academy linear equations workspace with message, voice-to-text, and live voice support',
  },
  {
    title: 'Prepare For The Test',
    description: 'Turn what you are learning into practice. Review the parts that need another look.',
    detail: '',
    image: assetPath('practice-desktop.webp'), mobile: assetPath('practice-mobile.webp'),
    alt: 'Tutor practice questions with readable answer choices',
  },
];

export const differenceCopy = "Chatbots start with a blank prompt. You have to explain your schedule. You have to explain what you’ve already tried. But now, Tutoring Academy starts with your assignments. Your tutor walks through the part that feels hard. You try the next step and get feedback.";

export const studentDaySlides = [
  {
    title: 'See Your Whole Day',
    description: '',
    detail: 'Your tutor helps you see where schoolwork fits around real life, then choose a realistic starting point for the time you have.',
    image: assetPath('calendar.webp'), mobile: assetPath('calendar-mobile.webp'), alt: 'Tutoring Academy Calendar with basketball practice, robotics club, and a study block', action: 'See Your Calendar',
  },
  {
    title: 'Bring It All Together',
    description: 'Put homework, notes, syllabi, screenshots, and class files in one place instead of searching through apps when you sit down.',
    detail: '',
    image: assetPath('bring-it-all-together-poster.webp'), video: assetPath('bring-it-all-together.mp4'),
    alt: 'Student taking notes during a classroom lesson', action: 'Watch Class Context',
  },
  {
    title: 'Beyond Homework',
    description: 'Make a plan with room for the things you care about, and a clear place to pick up when you come back.',
    detail: '',
    image: assetPath('beyond-homework-poster.webp'), video: assetPath('beyond-homework.mp4'),
    alt: 'Students walking together after school, representing life beyond homework', action: 'See The Film',
  },
];

export const questions = [
  ['When does Tutoring Academy launch?', 'Tutoring Academy is in early access. Join the waitlist for access updates and an invitation.'],
  ['How much will Tutoring Academy cost?', 'Your account’s Access page shows available plans and options. Review the details before choosing a plan.'],
  ['Is using Tutoring Academy cheating?', 'Tutoring Academy is designed to help you learn, work through problems, and prepare for tests. You do the thinking and the work. Always follow your teacher\'s AI rules for each assignment and ask when you are unsure what help is allowed.'],
  ['What classes can Tutor help with?', 'Bring math, science, writing, history, and other assignments. Add your class materials and teacher instructions to give Tutoring Academy context.'],
  ['Do I have to connect my school account?', 'No. Add assignments and materials manually, or use the connections available in Settings. Availability depends on your school and the enabled services.'],
];
