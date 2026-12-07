import { authenticated } from "../http.js";
import {
  markConversationReadState,
  markRead,
  markUnread,
} from "../mailbox.js";

export default authenticated("POST", async (db, user, body) => {
  if (body.conversationId) {
    await markConversationReadState(
      db,
      user,
      String(body.conversationId),
      Boolean(body.unread),
    );
    return {};
  }
  if (body.unread) {
    await markUnread(db, user, body.messageIds);
    return {};
  }
  await markRead(db, user, body.messageIds);
  return {};
});
