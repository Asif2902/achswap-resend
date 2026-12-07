import { authenticated } from "../http.js";
import { changeUserPassword } from "../profiles.js";

export default authenticated("POST", async (db, user, body) =>
  changeUserPassword(db, user, body),
);
