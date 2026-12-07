import { authenticated } from "../http.js";
import { getUserProfile, updateUserProfile } from "../profiles.js";

export default authenticated(["GET", "POST"], async (db, user, body, query, req) => {
  if (req.method === "GET") {
    return { profile: await getUserProfile(db, user.email) };
  }
  return updateUserProfile(db, user, body);
});
