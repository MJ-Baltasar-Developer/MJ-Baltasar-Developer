// All approved profile wording and links, as data. Copied from the spec
// (docs/superpowers/specs/2026-12-11-github-profile-readme-design.md). Do not paraphrase.

export const content = {
  name: 'MJ BALTASAR',
  kicker: 'NOW PRESENTING',
  title: 'Software Developer / Programmer',

  pitch:
    'I build side projects that solve everyday problems for small communities. Whatever I build or join, I care most about choosing the right architecture and frameworks.',

  aiLine:
    'I use AI coding agents as tools, and partners in crime for every system I make. I design, review and can explain every change.',

  links: {
    email: 'mailto:mjbaltasar0428@gmail.com',
    linkedin: 'https://www.linkedin.com/in/manuel-james-baltasar-8b3575352/',
    portfolio: 'https://mj-baltasar-developer.github.io/',
  },

  slots: [
    {
      time: '8:00',
      name: 'DAGUI',
      slug: 'dagui',
      repo: 'https://github.com/MJ-Baltasar-Developer/DAGUI',
      desc: 'A 3D dependency auditor for Computer Science students working on their thesis. It lets them see the health and security risks of every package their project uses.',
      extras: [
        {
          label: 'Why this stack',
          text: 'Tauri keeps the installer small and runs the heavy scanning in native code · WebGPU keeps 10,000+ packages smooth · SQLite inside the app means it works offline, with no accounts.',
        },
        {
          label: 'Next',
          text: 'turning it into a skill AI coding agents can use.',
        },
      ],
      chips: ['TAURI', 'REACT', 'THREE.JS WEBGPU', 'SQLITE'],
    },
    {
      time: '8:30',
      name: 'AgentCompGUI',
      slug: 'agentcompgui',
      repo: 'https://github.com/MJ-Baltasar-Developer/agentcompgui',
      desc: 'Compares two AI coding agents I use, side by side, from their own logs on your computer. It doesn\'t pick a winner: it shows tokens, cache reuse and context growth, and you decide what matters to you. Works best when both agents start from zero.',
      extras: [
        {
          label: 'Under the hood',
          text: 'decoded one agent\'s undocumented usage data (protobuf inside SQLite) · 143 tests on the core · nothing leaves your computer.',
        },
      ],
      chips: ['EGUI', 'LOG PARSING', 'DATA VIZ'],
    },
    {
      time: '9:00',
      name: 'Moss-Run',
      slug: 'moss-run',
      repo: 'https://github.com/MJ-Baltasar-Developer/moss-runner',
      desc: 'Moss started as a pet living inside my Claude Code. I turned him into a desktop pet to keep me going while I work. Then I wanted to see how far he could go, so I made “Moss-Run”.',
      extras: [
        {
          label: 'Under the hood',
          text: 'game engine in Rust, compiled to WebAssembly · installs like an app and works offline · type a description and it draws your own runner.',
        },
      ],
      play: 'https://mj-baltasar-developer.github.io/moss-runner/',
      chips: ['WASM', 'PWA', 'GAME LOOP'],
    },
    {
      time: '9:30',
      name: 'Kaioken-AG',
      slug: 'kaioken-ag',
      repo: 'https://github.com/MJ-Baltasar-Developer/Kaioken-AG',
      desc: 'A prompt engineer app that powers up your prompts, Kaioken-style. It rewrites whatever you type into the best prompt you can give the Antigravity coding agent.',
      extras: [
        {
          label: 'Next',
          text: 'turning it into a skill that does this automatically.',
        },
      ],
      chips: ['AI AGENTS', 'PROMPT ENGINEERING', 'TOOLING'],
    },
    {
      time: '10:00',
      name: 'Pondo',
      slug: 'pondo',
      repo: 'https://github.com/MJ-Baltasar-Developer/pondo',
      desc: 'An offline-first personal and household budgeting app built for everyday users. It tracks monthly cashflow with visual money diagrams, a bill calendar, custom buckets, and a guided tour.',
      extras: [
        {
          label: 'Why this stack',
          text: 'exact integer centavo math with zero float drift · local IndexedDB with no accounts or cloud · ships as Windows desktop app, Android APK, and iOS/Web PWA on Cloudflare Workers.',
        },
      ],
      chips: ['REACT', 'ELECTRON', 'CAPACITOR', 'PWA'],
    },
    {
      time: '10:30',
      name: 'BrannyGoose',
      slug: 'brannygoose',
      repo: 'https://github.com/MJ-Baltasar-Developer/brannygoose-downloads',
      desc: 'A private, 100% offline AI IT companion built for my dad\'s daily workflow across FortiGate, 3CX, Microsoft 365, and PowerShell. Runs locally on Windows, Linux, or Android with zero cloud telemetry.',
      extras: [
        {
          label: 'Under the hood',
          text: 'bundled llama.cpp and llama.rn running Qwen3-VL and Gemma 4 on-device · reads error-screen photos offline · local Notes RAG and runbook checklists · Eco Mode keeps work laptops cool.',
        },
      ],
      chips: ['ELECTRON', 'LLAMA.CPP', 'LLAMA.RN', 'LOCAL RAG'],
    },
  ],

  toolbox: [
    { group: 'Languages', items: ['Rust', 'TypeScript', 'JavaScript', 'Python', 'C++', 'SQL'] },
    { group: 'Front end', items: ['React', 'Vite', 'Material UI', 'Three.js', 'WebAssembly'] },
    {
      group: 'Back end and real-time',
      items: ['Node.js', 'Express', 'PostgreSQL', 'SQLite', 'WebRTC', 'Yjs (real-time collaboration)'],
    },
    { group: 'Desktop', items: ['Tauri', 'Electron', 'egui'] },
    { group: 'Testing and ops', items: ['Jest', 'Playwright', 'Docker', 'Linux'] },
  ],

  signoff: '◆ STAY TUNED · MORE BROADCASTS COMING ◆',
};
