import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { CommentsSection } from '../CommentsSection';

// Mock dependencies
jest.mock('@/components/providers/AuthContext', () => ({
  useAuth: () => ({ user: { uid: '123' }, userProfile: { username: 'testuser', avatarURL: '/avatar.png' } })
}));

jest.mock('@/lib/firestoreService', () => ({
  firestoreService: {
    subscribeToComments: jest.fn((animeId, callback) => {
      callback([
        { id: '1', uid: '123', text: 'This is a test comment', likes: [], dislikes: [], replies: {} }
      ]);
      return () => {};
    }),
    getUserProfile: jest.fn().mockResolvedValue({ username: 'testuser', avatarURL: '/avatar.png' }),
    addComment: jest.fn()
  }
}));

jest.mock('next/image', () => {
  return function MockImage(props) {
    return <img {...props} />;
  };
});

jest.mock('sonner', () => ({
  toast: { success: jest.fn(), error: jest.fn() }
}));

jest.mock('@/lib/rbac', () => ({
  getRolePermissions: jest.fn(() => ({ canEdit: true, canDelete: true })),
  normalizeRole: jest.fn(() => 'user')
}));

describe('CommentsSection component', () => {
  it('renders loading state initially then shows comments', async () => {
    render(<CommentsSection animeId="test-anime" enabled={true} />);

    // Check if the mock comment appears
    await waitFor(() => {
      const commentElement = screen.getByText('This is a test comment');
      expect(commentElement).toBeInTheDocument();
    });
  });

  it('shows generic count text correctly', async () => {
    render(<CommentsSection animeId="test-anime" enabled={true} />);
    await waitFor(() => {
        expect(screen.getByText(/1 Comment/)).toBeInTheDocument();
    });
  });
});
