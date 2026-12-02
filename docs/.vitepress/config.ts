import { defineConfig } from 'vitepress';

// The manual is published by GitHub Pages at https://mrsoubi.github.io/flowcraft/
// (see .github/workflows/docs.yml). `base` must match the repository name.
export default defineConfig({
  title: 'Flowcraft',
  description: 'User manual for Flowcraft, a game economy diagram editor and simulator',
  base: '/flowcraft/',
  cleanUrls: true,
  lastUpdated: true,
  themeConfig: {
    nav: [
      { text: 'Manual', link: '/guide/getting-started' },
      { text: 'Reference', link: '/REFERENCE' },
    ],
    sidebar: [
      {
        text: 'Start here',
        items: [
          { text: 'Install and launch', link: '/guide/getting-started' },
          { text: 'Your first diagram', link: '/guide/first-diagram' },
          { text: 'The window', link: '/guide/interface' },
        ],
      },
      {
        text: 'Building diagrams',
        items: [
          { text: 'Nodes', link: '/guide/nodes' },
          { text: 'Connections', link: '/guide/connections' },
          { text: 'Amounts and formulas', link: '/guide/formulas' },
          { text: 'Patterns', link: '/guide/patterns' },
        ],
      },
      {
        text: 'Running and balancing',
        items: [
          { text: 'Running a simulation', link: '/guide/simulation' },
          { text: 'Charts and batch runs', link: '/guide/analysis' },
        ],
      },
      {
        text: 'More',
        items: [
          { text: 'Files, export and templates', link: '/guide/files' },
          { text: 'Working with AI agents', link: '/guide/agents' },
          { text: 'Keyboard shortcuts', link: '/guide/shortcuts' },
          { text: 'Troubleshooting', link: '/guide/troubleshooting' },
          { text: 'Feature and rule reference', link: '/REFERENCE' },
        ],
      },
    ],
    search: { provider: 'local' },
    outline: [2, 3],
    socialLinks: [{ icon: 'github', link: 'https://github.com/MrSoubi/flowcraft' }],
    editLink: {
      pattern: 'https://github.com/MrSoubi/flowcraft/edit/main/docs/:path',
      text: 'Suggest a change to this page',
    },
    footer: { message: 'Released under the MIT License.' },
  },
});
