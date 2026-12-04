require('@babel/register')({
  presets: [
    ['@babel/preset-env', { targets: { node: 'current' } }],
    ['@babel/preset-react', { runtime: 'automatic' }]
  ],
  extensions: ['.js', '.jsx'],
  plugins: [
    ['module-resolver', {
      root: ['./'],
      alias: {
        '@': './src'
      }
    }]
  ]
});

const test = require('node:test');
const assert = require('node:assert');
const React = require('react');
const { renderToString } = require('react-dom/server');
const { RoleBadge } = require('./RoleBadge.js');

test('RoleBadge', async (t) => {
    await t.test('renders user role by default', () => {
        const html = renderToString(React.createElement(RoleBadge, {}));
        assert.ok(html.includes('User'));
    });

    await t.test('renders admin role correctly', () => {
        const html = renderToString(React.createElement(RoleBadge, { role: "admin" }));
        assert.ok(html.includes('Admin'));
    });

    await t.test('renders verified badge', () => {
        const html = renderToString(React.createElement(RoleBadge, { role: "user", verified: true }));
        assert.ok(html.includes('lucide-badge-check'));
    });

    await t.test('renders suspended badge', () => {
        const html = renderToString(React.createElement(RoleBadge, { role: "user", suspended: true }));
        assert.ok(html.includes('lucide-shield-alert'));
    });

    await t.test('renders banned badge', () => {
        const html = renderToString(React.createElement(RoleBadge, { role: "user", banned: true }));
        assert.ok(html.includes('lucide-ban'));
    });

    await t.test('handles unknown roles falling back to user', () => {
        const html = renderToString(React.createElement(RoleBadge, { role: "unknown_role_123" }));
        assert.ok(html.includes('User'));
    });
});
