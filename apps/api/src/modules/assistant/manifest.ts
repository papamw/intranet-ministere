import { defineModule } from '../../core/modules/manifest.js';

export default defineModule({
  id: 'assistant',
  name: 'Assistant documentaire',
  description:
    'Assistant conversationnel (IA) qui répond à partir des documents officiels du ministère.',
  version: '0.1.0',
  minCoreVersion: '1.0.0',
  route: '/assistant',
  row: 'complementary',
  order: 50,
  comingSoon: true,
  defaultEnabled: false,
});
