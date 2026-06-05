export let currentUser = null;
export function setMockUser(user) { currentUser = user; }
export function useAuth() { return { user: currentUser }; }
