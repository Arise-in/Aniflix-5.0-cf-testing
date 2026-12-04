import test from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';

test('useAuth hook', () => {
  const filePath = path.resolve('src/components/providers/AuthContext.js');
  const content = fs.readFileSync(filePath, 'utf8');

  // Extract useAuth function
  const match = content.match(/export function useAuth\(\) {([\s\S]*?)}/);

  assert.ok(match, 'useAuth function should exist and be exported');
  assert.ok(
    match[1].includes('useContext(AuthContext)'),
    'useAuth should return useContext(AuthContext)'
  );
});
