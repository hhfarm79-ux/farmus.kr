import { renderPostPage } from "../../../server/post-page.mjs";

export async function onRequest(context) {
  return renderPostPage(context, "notice");
}
