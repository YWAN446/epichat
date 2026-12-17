// The left column: the person's conversations by day, and the account menu at its foot.
export const sidebar = {
  newConversation: "New conversation",
  empty: "A conversation appears here after your first message.",
  today: "Today",
  yesterday: "Yesterday",
  delete: "Delete",
  /** The same button after one press: a second press deletes. */
  confirmDelete: "Delete?",
  /** Not shown: the delete button's name, read by a screen reader; `title` is the conversation's. */
  deleteLabel: (title: string) => `Delete the conversation "${title}"`,
  confirmDeleteLabel: (title: string) => `Confirm deleting the conversation "${title}"`,
  deleteFailed: "That conversation could not be deleted. Please try again.",
  account: {
    /** Not shown: the menu's name, read by a screen reader. */
    label: "Account",
    profile: "Profile",
    password: "Password",
    tutorial: "Tutorial",
    contactSupport: "Contact support",
    usabilityStudy: "Usability study",
    homepage: "Homepage",
    researcherView: "Researcher view",
  },
};
