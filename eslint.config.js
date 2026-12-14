import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'server.js', 'sw.js'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
