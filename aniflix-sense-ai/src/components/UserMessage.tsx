import React from 'react';

interface UserMessageProps {
  content: string;
}

const UserMessage: React.FC<UserMessageProps> = ({ content }) => (
  <div className="flex justify-end fade-in">
    <div className="user-bubble px-4 py-2.5 max-w-[62%]">
      <p className="text-sm text-foreground font-body">{content}</p>
    </div>
  </div>
);

export default UserMessage;
