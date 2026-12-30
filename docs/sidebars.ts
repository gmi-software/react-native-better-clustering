import type { SidebarsConfig } from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
  docsSidebar: [
    'intro',
    'quick-start',
    'setup/installation',
    'migration',
    'migration-clusterer',
    'migration-supercluster',
    {
      type: 'category',
      label: 'API Reference',
      link: { type: 'doc', id: 'api/mapview' },
      items: [
        'api/mapview',
        'api/hooks',
        'api/clusterer',
        'api/types',
        'api/engine',
      ],
    },
    'performance',
    'testing',
    'troubleshooting',
    'compatibility',
  ],
};

export default sidebars;
