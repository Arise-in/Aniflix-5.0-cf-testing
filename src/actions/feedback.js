// Feedback is now handled via Formspree (https://formspree.io/f/mdoqwvbv)
// These functions are kept as no-ops for backwards compatibility

export const getFeedbacks = async () => [];

export const createFeedback = async () => ({ message: "Use Formspree", status: 200 });

export const deletFeedback = async () => ({ message: "Use Formspree dashboard" });
